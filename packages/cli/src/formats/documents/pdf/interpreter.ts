import { type Operation, parseContent } from "./content.js";
import type { PdfDocument, PdfPage } from "./document.js";
import type { FontCache, PdfFont } from "./fonts.js";
import {
  apply,
  type Box,
  boxOf,
  IDENTITY,
  intersect,
  isUpright,
  type Matrix,
  multiply,
  transformBox,
} from "./geometry.js";
import { PdfName, type PdfObject, PdfStream, PdfString } from "./objects.js";

/**
 * Runs the content stream of a page and records what the translation needs: each text-showing operation with the
 * position of every glyph, the marked content it belongs to (tagged PDF), its colour and its clipping box; and the
 * pictures and painted shapes, which translated text must not cover. Text inside form XObjects is not read.
 */

export interface PlacedGlyph {
  readonly unicode: string;
  /** Start and end of the glyph on the baseline, in page space. */
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
  /** Index of the string in a TJ array (0 for Tj), and the bytes of the code inside it. */
  readonly item: number;
  readonly start: number;
  readonly length: number;
}

export interface MarkedContent {
  readonly tag: string;
  readonly mcid?: number;
}

/** How a fill colour was set, to set it again before drawing the translation. */
export interface FillColor {
  /** The operator and its operands: "0 g", "0.18 0.33 0.59 rg", "/CS0 cs 0.5 scn". */
  readonly ops: string;
}

export interface TextRun {
  /** Index of the operation in the content stream. */
  readonly operation: number;
  /** Index of the BT operation that opens the text object. */
  readonly textObject: number;
  readonly glyphs: readonly PlacedGlyph[];
  readonly font: PdfFont;
  /** The name of the font in the page resources (/F1). */
  readonly fontKey: string;
  /** Font size as drawn on the page (the Tf size scaled by the matrices). */
  readonly size: number;
  readonly fill: FillColor;
  readonly renderMode: number;
  readonly marked: readonly MarkedContent[];
  readonly clip: Box;
  /** Text drawn upright, without rotation: the only text tradforge rewrites. */
  readonly upright: boolean;
  /** The current transformation matrix: the translation is drawn in the same user space. */
  readonly ctm: Matrix;
  /** Page x of the text position before and after the operation, and page units per text space unit (Trm a). */
  readonly startX: number;
  readonly endX: number;
  readonly horizontal: number;
}

/** Something drawn that translated text must not cover: a picture, a form, or a painted path. */
export interface Obstacle {
  readonly box: Box;
  /** The operation that paints it ("f", "Do"...). */
  readonly operation: number;
  readonly kind: "path" | "image" | "form";
}

/** Typographic ligatures (U+FB00 to U+FB06: "ﬁ", "ﬀ") as their letters: the text is read, searched and translated. */
const LIGATURE = /[\u{fb00}-\u{fb06}]/gu;

export function withoutLigature(text: string): string {
  return text.replace(LIGATURE, (ligature) => ligature.normalize("NFKC"));
}

export interface PageContent {
  readonly operations: readonly Operation[];
  readonly content: Uint8Array;
  readonly runs: readonly TextRun[];
  /** Pictures and painted shapes, in page space. */
  readonly obstacles: readonly Obstacle[];
}

interface GraphicsState {
  ctm: Matrix;
  clip: Box;
  fill: FillColor;
  fillSpace: string;
  charSpacing: number;
  wordSpacing: number;
  scale: number;
  leading: number;
  font: PdfFont | undefined;
  fontKey: string;
  fontSize: number;
  rise: number;
  renderMode: number;
}

const PAINT = new Set(["S", "s", "f", "F", "f*", "B", "B*", "b", "b*"]);
/** Shapes bigger than this share of the page are backgrounds, not obstacles. */
const BACKGROUND = 0.6;

function numbers(operands: readonly PdfObject[]): number[] {
  return operands.map((operand) => (typeof operand === "number" ? operand : 0));
}

export function interpretPage(document: PdfDocument, page: PdfPage, fonts: FontCache): PageContent {
  const content = document.pageContent(page);
  const operations = parseContent(content);
  const pageBox: Box = { x0: page.mediaBox[0], y0: page.mediaBox[1], x1: page.mediaBox[2], y1: page.mediaBox[3] };
  const pageArea = (pageBox.x1 - pageBox.x0) * (pageBox.y1 - pageBox.y0);
  const resources = page.resources;
  const fontResources = document.dict(resources.get("Font"));
  const xobjects = document.dict(resources.get("XObject"));
  const properties = document.dict(resources.get("Properties"));

  const runs: TextRun[] = [];
  const obstacles: Obstacle[] = [];
  const stack: GraphicsState[] = [];
  let state: GraphicsState = {
    ctm: IDENTITY,
    clip: pageBox,
    fill: { ops: "0 g" },
    fillSpace: "DeviceGray",
    charSpacing: 0,
    wordSpacing: 0,
    scale: 1,
    leading: 0,
    font: undefined,
    fontKey: "",
    fontSize: 0,
    rise: 0,
    renderMode: 0,
  };
  let marked: MarkedContent[] = [];
  let textMatrix: Matrix = IDENTITY;
  let lineMatrix: Matrix = IDENTITY;
  let textObject = -1;
  let path: [number, number][] = [];
  let pendingClip = false;

  const addObstacle = (box: Box | undefined, operation: number, kind: Obstacle["kind"]) => {
    if (box === undefined) return;
    const clipped = intersect(box, state.clip);
    if (clipped.x1 < clipped.x0 || clipped.y1 < clipped.y0) return;
    if ((clipped.x1 - clipped.x0) * (clipped.y1 - clipped.y0) > BACKGROUND * pageArea) return;
    obstacles.push({ box: clipped, operation, kind });
  };

  const moveText = (tx: number, ty: number) => {
    lineMatrix = multiply([1, 0, 0, 1, tx, ty], lineMatrix);
    textMatrix = lineMatrix;
  };

  const show = (index: number, items: readonly PdfObject[]) => {
    const font = state.font;
    if (font === undefined) return;
    const size = state.fontSize;
    const horizontal = state.scale;
    const glyphs: PlacedGlyph[] = [];
    const startX = apply(multiply(textMatrix, state.ctm), 0, 0)[0];
    const horizontalScale = multiply(
      multiply([size * horizontal, 0, 0, size, 0, state.rise], textMatrix),
      state.ctm,
    )[0];
    let upright = true;
    let drawnSize = 0;
    items.forEach((item, itemIndex) => {
      if (typeof item === "number") {
        textMatrix = multiply([1, 0, 0, 1, (-item / 1000) * size * horizontal, 0], textMatrix);
        return;
      }
      if (!(item instanceof PdfString)) return;
      for (const glyph of font.decode(item.bytes)) {
        const rendering = multiply(multiply([size * horizontal, 0, 0, size, 0, state.rise], textMatrix), state.ctm);
        if (!isUpright(rendering)) upright = false;
        drawnSize = Math.abs(rendering[3]);
        const [x0, y] = apply(rendering, 0, 0);
        const [x1] = apply(rendering, glyph.width, 0);
        glyphs.push({
          unicode: withoutLigature(glyph.unicode),
          x0,
          x1,
          y,
          item: itemIndex,
          start: glyph.start,
          length: glyph.length,
        });
        const advance =
          (glyph.width * size + state.charSpacing + (glyph.wordSpace ? state.wordSpacing : 0)) * horizontal;
        textMatrix = multiply([1, 0, 0, 1, advance, 0], textMatrix);
      }
    });
    if (glyphs.length === 0) return;
    runs.push({
      operation: index,
      textObject,
      glyphs,
      font,
      fontKey: state.fontKey,
      size: drawnSize,
      fill: state.fill,
      renderMode: state.renderMode,
      marked,
      clip: state.clip,
      upright: upright && !font.vertical,
      ctm: state.ctm,
      startX,
      endX: apply(multiply(textMatrix, state.ctm), 0, 0)[0],
      horizontal: horizontalScale,
    });
  };

  operations.forEach((operation, index) => {
    const { operator, operands } = operation;
    switch (operator) {
      case "q":
        stack.push({ ...state });
        break;
      case "Q":
        state = stack.pop() ?? state;
        break;
      case "cm":
        state.ctm = multiply(numbers(operands) as unknown as Matrix, state.ctm);
        break;
      // colours
      case "g":
      case "rg":
      case "k":
        state.fill = { ops: `${operands.map(String).join(" ")} ${operator}` };
        state.fillSpace = operator;
        break;
      case "cs": {
        const space = operands[0];
        state.fillSpace = space instanceof PdfName ? space.name : "DeviceGray";
        break;
      }
      case "sc":
      case "scn": {
        const values = operands.map((value) => (value instanceof PdfName ? `/${value.name}` : String(value))).join(" ");
        state.fill = { ops: `/${state.fillSpace} cs ${values} ${operator}` };
        break;
      }
      // marked content
      case "BMC":
      case "BDC": {
        const tag = operands[0] instanceof PdfName ? operands[0].name : "";
        let props = operands[1];
        if (props instanceof PdfName) props = properties?.get(props.name) ?? null;
        const dict = document.dict(props);
        const mcid = document.number(dict?.get("MCID"));
        marked = [...marked, { tag, ...(mcid !== undefined ? { mcid } : {}) }];
        break;
      }
      case "EMC":
        marked = marked.slice(0, -1);
        break;
      // paths
      case "m":
      case "l": {
        const [x = 0, y = 0] = numbers(operands);
        path.push(apply(state.ctm, x, y));
        break;
      }
      case "c":
      case "v":
      case "y": {
        const values = numbers(operands);
        for (let at = 0; at + 1 < values.length; at += 2)
          path.push(apply(state.ctm, values[at] as number, values[at + 1] as number));
        break;
      }
      case "re": {
        const [x = 0, y = 0, width = 0, height = 0] = numbers(operands);
        const box = transformBox(state.ctm, { x0: x, y0: y, x1: x + width, y1: y + height });
        path.push([box.x0, box.y0], [box.x1, box.y1]);
        break;
      }
      case "W":
      case "W*":
        pendingClip = true;
        break;
      // pictures and forms
      case "Do": {
        const name = operands[0];
        if (!(name instanceof PdfName)) break;
        const xobject = document.resolve(xobjects?.get(name.name));
        if (!(xobject instanceof PdfStream)) break;
        const subtype = document.name(xobject.dict.get("Subtype"));
        if (subtype === "Image") {
          addObstacle(transformBox(state.ctm, { x0: 0, y0: 0, x1: 1, y1: 1 }), index, "image");
        } else if (subtype === "Form") {
          const bbox = (document.array(xobject.dict.get("BBox")) ?? []).map((value) => document.number(value) ?? 0);
          const matrix = (document.array(xobject.dict.get("Matrix")) ?? [1, 0, 0, 1, 0, 0]).map(
            (value) => document.number(value) ?? 0,
          ) as unknown as Matrix;
          const [x0 = 0, y0 = 0, x1 = 0, y1 = 0] = bbox;
          addObstacle(transformBox(multiply(matrix, state.ctm), { x0, y0, x1, y1 }), index, "form");
        }
        break;
      }
      case "BI":
        addObstacle(transformBox(state.ctm, { x0: 0, y0: 0, x1: 1, y1: 1 }), index, "image");
        break;
      // text
      case "BT":
        textMatrix = IDENTITY;
        lineMatrix = IDENTITY;
        textObject = index;
        break;
      case "ET":
        textObject = -1;
        break;
      case "Tf": {
        const [name, size] = operands;
        if (name instanceof PdfName) {
          state.fontKey = name.name;
          state.font = fonts.font(fontResources?.get(name.name));
        }
        state.fontSize = typeof size === "number" ? size : 0;
        break;
      }
      case "Tc":
        state.charSpacing = numbers(operands)[0] ?? 0;
        break;
      case "Tw":
        state.wordSpacing = numbers(operands)[0] ?? 0;
        break;
      case "Tz":
        state.scale = (numbers(operands)[0] ?? 100) / 100;
        break;
      case "TL":
        state.leading = numbers(operands)[0] ?? 0;
        break;
      case "Ts":
        state.rise = numbers(operands)[0] ?? 0;
        break;
      case "Tr":
        state.renderMode = numbers(operands)[0] ?? 0;
        break;
      case "Td": {
        const [tx = 0, ty = 0] = numbers(operands);
        moveText(tx, ty);
        break;
      }
      case "TD": {
        const [tx = 0, ty = 0] = numbers(operands);
        state.leading = -ty;
        moveText(tx, ty);
        break;
      }
      case "Tm":
        lineMatrix = numbers(operands) as unknown as Matrix;
        textMatrix = lineMatrix;
        break;
      case "T*":
        moveText(0, -state.leading);
        break;
      case "Tj":
        show(index, operands.slice(0, 1));
        break;
      case "TJ":
        show(index, Array.isArray(operands[0]) ? operands[0] : []);
        break;
      case "'":
        moveText(0, -state.leading);
        show(index, operands.slice(0, 1));
        break;
      case '"': {
        const [wordSpacing = 0, charSpacing = 0] = numbers(operands);
        state.wordSpacing = wordSpacing;
        state.charSpacing = charSpacing;
        moveText(0, -state.leading);
        show(index, operands.slice(2, 3));
        break;
      }
      default:
        // the end of a path: painted (an obstacle), and maybe a clipping path
        if (PAINT.has(operator) || operator === "n") {
          const box = boxOf(path);
          if (PAINT.has(operator)) addObstacle(box, index, "path");
          if (pendingClip && box !== undefined) state.clip = intersect(state.clip, box);
          pendingClip = false;
          path = [];
        }
    }
  });
  return { operations, content, runs, obstacles };
}
