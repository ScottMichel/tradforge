import { deflateSync } from "node:zlib";
import {
  type PictureLine,
  type PictureSegment,
  type PictureTexts,
  type PixelBox,
  pictureSegments,
  type Raster,
} from "../../../core/pictures.js";
import {
  backgroundOf,
  type Color,
  clampBox,
  colorDistance,
  median,
  medianColor,
  pixelAt,
} from "../../../core/raster.js";
import type { TextStyle } from "./blocks.js";
import { drawPart } from "./compose.js";
import type { PdfDocument, PdfPage } from "./document.js";
import type { FontSet } from "./embed.js";
import type { PdfFont } from "./fonts.js";
import { IDENTITY } from "./geometry.js";
import { type DecodedImage, decodedImages } from "./images.js";
import { type Frame, layOut } from "./layout.js";
import { type PdfDict, PdfName, type PdfObject, type PdfRef, PdfStream } from "./objects.js";

/**
 * The text of the pictures of a PDF. Reading: the paragraphs a recognizer found in each picture, by the fingerprint
 * of its pixels. Writing: the words are erased with the colour around them, and the picture is replaced, under the
 * same object number, by a form XObject that draws the cleaned picture and the translation over it as real text.
 * A picture drawn on many pages (a "WARNING" banner) is translated once for all of them.
 */

export interface PictureWithText {
  readonly image: DecodedImage;
  readonly segments: readonly PictureSegment[];
}

/** The pictures of a document that hold text to translate. */
export function picturesWithText(
  document: PdfDocument,
  pages: readonly PdfPage[],
  texts: PictureTexts,
): PictureWithText[] {
  return decodedImages(document, pages).flatMap((image) => {
    const text = texts(image.hash);
    if (text === undefined || text.width !== image.raster.width || text.height !== image.raster.height) return [];
    const segments = pictureSegments(text, image.raster);
    return segments.length > 0 ? [{ image, segments }] : [];
  });
}

/** Pixels kept free along the edges of a picture. */
const EDGE = 1;
/**
 * A picture cannot grow: its translations may get smaller than those of the page ("AVERTISSEMENT" in the place of
 * "WARNING", between an icon and the edge of a banner).
 */
const SMALLEST_SCALE = 0.45;

/** The colour of the letters, and how much of their boxes they cover (heavy strokes: bold). */
function inkOf(raster: Raster, boxes: readonly PixelBox[], background: Color): { color: Color; coverage: number } {
  const ink: Color[] = [];
  let total = 0;
  for (const box of boxes) {
    const area = clampBox(box, raster, 0);
    for (let y = area.y0; y < area.y1; y++) {
      for (let x = area.x0; x < area.x1; x++) {
        total++;
        const color = pixelAt(raster, x, y);
        if (colorDistance(color, background) > 60) ink.push(color);
      }
    }
  }
  if (ink.length === 0) return { color: background.map((value) => 255 - value), coverage: 0 };
  // the edges of smoothed letters mix the ink with the background, and their colour fringes (ClearType) are not
  // the ink: the colour is the one of the quarter of pixels farthest from the background
  const far = ink
    .map((color) => ({ color, away: colorDistance(color, background) }))
    .sort((a, b) => b.away - a.away)
    .slice(0, Math.max(1, Math.ceil(ink.length / 4)));
  const color = medianColor(
    far.map((item) => item.color),
    raster.channels,
  );
  // heavy strokes (bold) cover much of the boxes with full ink, not only with their smoothed edges
  const contrast = colorDistance(color, background);
  const solid = ink.filter((pixel) => colorDistance(pixel, background) > 0.6 * contrast).length;
  return { color, coverage: solid / Math.max(1, total) };
}

/** Paints boxes with a colour. */
function erase(pixels: Uint8Array, raster: Raster, box: PixelBox, color: Color): void {
  const area = clampBox(box, raster, 2);
  for (let y = area.y0; y < area.y1; y++) {
    for (let x = area.x0; x < area.x1; x++) {
      const at = (y * raster.width + x) * raster.channels;
      for (let channel = 0; channel < raster.channels; channel++) pixels[at + channel] = color[channel] ?? 0;
    }
  }
}

function lineText(line: PictureLine): string {
  return line.words.map((word) => word.text).join(" ");
}

/**
 * The font size of a line from the height of its box: capitals only, the box is the cap height; with descenders
 * (g, p, y), it goes from the ascenders down to them.
 */
function lineMetrics(line: PictureLine): { size: number; baseline: number } {
  const text = lineText(line);
  const height = line.box.y1 - line.box.y0;
  const descenders = /[gjpqy,;]/.test(text);
  const lower = /\p{Ll}/u.test(text);
  const size = height / (descenders ? 0.93 : lower ? 0.75 : 0.72);
  return { size, baseline: descenders ? line.box.y1 - 0.21 * size : line.box.y1 };
}

function rgb(color: Color): string {
  const channels = color.length === 1 ? [color[0], color[0], color[0]] : color;
  return `${channels.map((value) => Number(((value ?? 0) / 255).toFixed(3))).join(" ")} rg`;
}

export interface RewrittenPicture {
  readonly image: DecodedImage;
  readonly raster: Raster;
  /** The operations that draw the translations, in pixel space with y going up. */
  readonly drawing: string;
  readonly translated: number;
  readonly untranslated: number;
}

/** Erases the translated paragraphs of a picture and lays their translations out in their place. */
export function rewritePicture(
  picture: PictureWithText,
  translate: (source: string) => string | undefined,
  fonts: FontSet,
  family: string,
): RewrittenPicture | undefined {
  const { raster } = picture.image;
  const pixels = Uint8Array.from(raster.pixels);
  const drawings: string[] = [];
  let translated = 0;
  let untranslated = 0;
  for (const segment of picture.segments) {
    const translation = translate(segment.source);
    if (translation === undefined) {
      untranslated++;
      continue;
    }
    const background = backgroundOf(raster, segment.box);
    const { lines } = segment;
    const ink = inkOf(
      raster,
      lines.flatMap((line) => line.words.map((word) => word.box)),
      background,
    );
    const metrics = lines.map(lineMetrics);
    const size = median(metrics.map((metric) => metric.size));
    const bold = ink.coverage > 0.22;
    const font: PdfFont = {
      name: bold ? `${family}-Bold` : family,
      family,
      bold,
      italic: false,
      ascent: 0.72,
      descent: -0.21,
      vertical: false,
      decode: () => [],
    };
    const styles: TextStyle[] = [{ font, size, fill: { ops: rgb(ink.color) } }];
    const chain = fonts.chain(font);
    if (chain.length === 0) return undefined;

    // pixel space with y going up, as PDF draws
    const up = (y: number) => raster.height - y;
    const baselines = metrics.map((metric) => up(metric.baseline));
    const steps = baselines.slice(1).map((y, index) => (baselines[index] as number) - y);
    const center = (segment.box.x0 + segment.box.x1) / 2;
    // a banner (a strip of picture around one line of text, centred) may use its width; otherwise the translation
    // stays over its source text, which may be a box of a diagram with others beside it
    const banner =
      raster.height < 3 * (segment.box.y1 - segment.box.y0) &&
      Math.abs(center - raster.width / 2) < 0.06 * raster.width &&
      segment.box.x0 > 0.1 * raster.width;
    const lefts = lines.map((line) => line.box.x0);
    const centered = banner || (lines.length > 1 && Math.max(...lefts) - Math.min(...lefts) > 0.5 * size);
    // the picture is the frame's limit: what is drawn past its edges is cut off
    const half = Math.min(
      banner ? raster.width : (segment.box.x1 - segment.box.x0) / 2 + 0.5 * size,
      center - EDGE,
      raster.width - EDGE - center,
    );
    const frame: Frame = {
      baselines,
      firstLeft: centered ? center - half : segment.box.x0,
      left: centered ? center - half : segment.box.x0,
      right: centered ? center + half : Math.min(segment.box.x1 + size, raster.width - EDGE),
      align: centered ? "center" : "left",
      leading: steps.length > 0 ? median([...steps]) : size * 1.2,
      ascent: 0.72 * size,
      descent: -0.21 * size,
      // a picture does not grow: the translation stays in the box of the source text
      limit: (baselines[baselines.length - 1] ?? 0) - 0.21 * size,
    };
    const layout = layOut(translation, styles, [chain], [frame], { smallest: SMALLEST_SCALE });
    // a translation cut off at the edge of the picture reads worse than the original words
    const drawing = layout === undefined || layout.overflow ? undefined : drawPart(layout.lines, styles, IDENTITY);
    if (drawing === undefined) {
      untranslated++;
      continue;
    }
    for (const line of lines) erase(pixels, raster, line.box, background);
    drawings.push(drawing);
    translated++;
  }
  if (translated === 0) return undefined;
  return {
    image: picture.image,
    raster: { ...raster, pixels },
    drawing: drawings.join("\n"),
    translated,
    untranslated,
  };
}

/**
 * The objects that replace a picture: the cleaned picture as a new image, and a form XObject, under the number of
 * the original image, that draws it in the unit square and the translations over it.
 */
export function pictureObjects(
  rewritten: RewrittenPicture,
  form: PdfRef,
  image: PdfRef,
  fonts: ReadonlyMap<string, PdfRef>,
): Map<PdfRef, PdfObject> {
  const { raster } = rewritten;
  const original = rewritten.image.stream.dict;
  const imageDict: PdfDict = new Map<string, PdfObject>([
    ["Type", new PdfName("XObject")],
    ["Subtype", new PdfName("Image")],
    ["Width", raster.width],
    ["Height", raster.height],
    ["ColorSpace", new PdfName(raster.channels === 1 ? "DeviceGray" : "DeviceRGB")],
    ["BitsPerComponent", 8],
    ["Filter", new PdfName("FlateDecode")],
  ]);
  for (const key of ["SMask", "Interpolate", "Intent"]) {
    const value = original.get(key);
    if (value !== undefined) imageDict.set(key, value);
  }
  const content = `q /TrPicture Do Q\nq ${(1 / raster.width).toFixed(12)} 0 0 ${(1 / raster.height).toFixed(12)} 0 0 cm\n${rewritten.drawing}\nQ`;
  const formDict: PdfDict = new Map<string, PdfObject>([
    ["Type", new PdfName("XObject")],
    ["Subtype", new PdfName("Form")],
    ["BBox", [0, 0, 1, 1]],
    [
      "Resources",
      new Map<string, PdfObject>([
        ["XObject", new Map<string, PdfObject>([["TrPicture", image]])],
        ["Font", new Map<string, PdfObject>(fonts)],
      ]),
    ],
    ["Filter", new PdfName("FlateDecode")],
  ]);
  return new Map<PdfRef, PdfObject>([
    [image, new PdfStream(imageDict, deflateSync(raster.pixels))],
    [form, new PdfStream(formDict, deflateSync(Buffer.from(content, "latin1")))],
  ]);
}
