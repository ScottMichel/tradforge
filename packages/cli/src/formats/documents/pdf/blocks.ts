import type { PdfDocument } from "./document.js";
import { FontCache, type PdfFont } from "./fonts.js";
import type { Box } from "./geometry.js";
import {
  type FillColor,
  interpretPage,
  type Obstacle,
  type PageContent,
  type PlacedGlyph,
  type TextRun,
} from "./interpreter.js";
import { blockOf, type StructElement, StructureTree } from "./structure.js";

/**
 * Turns the text runs of a document into blocks: the paragraphs, headings, list items and table cells a translator
 * works on. A tagged PDF says which run belongs to which element; otherwise the runs are grouped by their position
 * (a line, then the lines that follow it closely with the same size and margin). A paragraph split by a page break
 * stays one block, in several parts.
 *
 * The text of a block: list labels ("1.", "•") are left out and kept on the page; a format other than the main one
 * of the block becomes a tag, <g1>bold</g1>, so that the writer can draw it again.
 */

export interface TextStyle {
  readonly font: PdfFont;
  readonly size: number;
  readonly fill: FillColor;
  /** Underlined: the line's distance below the baseline and its thickness, in page space. */
  readonly underline?: { readonly offset: number; readonly thickness: number };
}

export interface BlockLine {
  /** Baseline and horizontal extent of the text (label excluded), in page space. */
  readonly y: number;
  readonly x0: number;
  readonly x1: number;
  readonly size: number;
  /** The spaces of the line are drawn wider than they are: the line is justified. */
  readonly stretched: boolean;
}

export interface RunCut {
  readonly run: TextRun;
  /**
   * The glyphs of the run that are the block's, from `from` to `to` (excluded). Those before stay on the page (a list
   * label), and those after too (the page number of a table of contents entry).
   */
  readonly from: number;
  readonly to: number;
}

export interface BlockPart {
  /** 0-based page index. */
  readonly page: number;
  readonly cuts: readonly RunCut[];
  readonly lines: readonly BlockLine[];
  readonly clip: Box;
  /** Painting operations of the underlines of the text: taken out with it. */
  readonly decorations: readonly number[];
  /** A dot leader ends the last line (a table of contents): dots are drawn up to this x, where the page number stays. */
  readonly leader?: number;
}

export interface Block {
  /** Unique in the document: "p12#3", the third block that starts on page 12. */
  readonly key: string;
  /** Element type ("P", "H2", "LBody", "TD"...), "Artifact" for headers and footers, "Text" when untagged. */
  readonly type: string;
  /** The text to translate, with its tags. Empty when the block has nothing to translate. */
  readonly source: string;
  /** Style of the plain text, then of each tag: styles[n] for <gn>. */
  readonly styles: readonly TextStyle[];
  readonly parts: readonly BlockPart[];
}

export interface DocumentText {
  readonly pages: readonly PageContent[];
  readonly blocks: readonly Block[];
}

const LABEL =
  /^(?:\(?\d{1,3}[.)]|\(?[a-zA-Z][.)]|\(?[ivxIVX]{1,5}[.)]|[•◦▪▫●○■□►▶➢✓✔*·\-–—\u{f0b7}\u{f0a7}\u{f076}\u{f0d8}\u{f0fc}\u{f06e}\u{f0a8}])$/u;
const SPACE = /^\s+$/u;
const LETTER = /\p{L}/u;
/** Containers whose text is grouped by position, as if untagged (a figure holds the callouts of a diagram). */
const GROUPING = new Set([
  "Document",
  "Part",
  "Art",
  "Sect",
  "Div",
  "NonStruct",
  "Private",
  "Table",
  "TR",
  "THead",
  "TBody",
  "TFoot",
  "L",
  "TOC",
  "Index",
  "Figure",
  "Form",
]);

interface Pending {
  readonly key: string;
  readonly type: string;
  readonly pieces: { page: number; runs: TextRun[] }[];
}

function styleKey(run: TextRun): string {
  return `${run.font.name}|${run.size.toFixed(1)}|${run.fill.ops}|${run.renderMode}`;
}

function sameLine(previous: TextRun, run: TextRun, obstacles: readonly Obstacle[]): boolean {
  const last = previous.glyphs[previous.glyphs.length - 1];
  const first = run.glyphs[0];
  if (last === undefined || first === undefined) return false;
  const size = Math.max(previous.size, run.size);
  return (
    Math.abs(last.y - first.y) < 0.3 * size &&
    first.x0 > last.x1 - 0.5 * size &&
    first.x0 - last.x1 < 2 * size &&
    !obstacles.some((obstacle) => separates(obstacle, last.x1, first.x0, first.y, size))
  );
}

/** A drawn shape with an edge between two pieces of text on a baseline: the border of a table cell. */
function separates(obstacle: Obstacle, from: number, to: number, baseline: number, size: number): boolean {
  if (obstacle.kind !== "path") return false;
  const { box } = obstacle;
  if (box.y0 > baseline || box.y1 < baseline + 0.5 * size) return false;
  return [box.x0, box.x1].some((edge) => edge > from && edge < to);
}

/** The first word of a line is a list label: "1.", "a)", "•". */
function startsWithLabel(line: readonly TextRun[]): boolean {
  let word = "";
  for (const run of line) {
    for (const glyph of run.glyphs) {
      if (SPACE.test(glyph.unicode)) return LABEL.test(word);
      word += glyph.unicode;
      if (word.length > 6) return false;
    }
    // a label is often drawn as a run of its own, apart from the text
    if (word !== "") return LABEL.test(word);
  }
  return LABEL.test(word);
}

/** Groups untagged runs: lines, then lines that follow each other closely. */
function groupByPosition(runs: readonly TextRun[], obstacles: readonly Obstacle[]): TextRun[][] {
  const lines: TextRun[][] = [];
  for (const run of runs) {
    const line = lines[lines.length - 1];
    const previous = line?.[line.length - 1];
    if (line !== undefined && previous !== undefined && sameLine(previous, run, obstacles)) line.push(run);
    else lines.push([run]);
  }
  const blocks: TextRun[][] = [];
  let previousLine: TextRun[] | undefined;
  for (const line of lines) {
    const block = blocks[blocks.length - 1];
    const first = line[0] as TextRun;
    const top = previousLine?.[0];
    const joins =
      block !== undefined &&
      top !== undefined &&
      // "2." or "•" at the start of a line opens the next item of a list
      !startsWithLabel(line) &&
      Math.abs(first.size - top.size) < 0.1 * top.size &&
      (() => {
        const drop = (top.glyphs[0]?.y ?? 0) - (first.glyphs[0]?.y ?? 0);
        const left = (block[0]?.glyphs[0]?.x0 ?? 0) - (first.glyphs[0]?.x0 ?? 0);
        return drop > 0.8 * top.size && drop < 1.8 * top.size && Math.abs(left) < 3 * top.size;
      })();
    if (joins && block !== undefined) block.push(...line);
    else blocks.push([...line]);
    previousLine = line;
  }
  return blocks;
}

function collect(document: PdfDocument): { pages: PageContent[]; pending: Pending[] } {
  const fonts = new FontCache(document);
  const tree = new StructureTree(document);
  const pages: PageContent[] = [];
  const byElement = new Map<number, Pending>();
  const pending: Pending[] = [];

  document.pages().forEach((page) => {
    const content = interpretPage(document, page, fonts);
    pages.push(content);
    const elements = tree.tagged ? tree.elementsOf(page) : new Map<number, StructElement>();
    let counter = 0;
    const loose: TextRun[] = [];
    const flushLoose = (type: string) => {
      for (const runs of groupByPosition(loose, content.obstacles)) {
        pending.push({ key: `p${page.index + 1}#${++counter}`, type, pieces: [{ page: page.index, runs }] });
      }
      loose.length = 0;
    };
    let looseType = "";
    for (const run of content.runs) {
      if (run.renderMode === 3 || run.renderMode === 7) continue; // invisible text (the OCR layer of a scan)
      const mcid = run.marked.findLast((marked) => marked.mcid !== undefined)?.mcid;
      const artifact = run.marked.some((marked) => marked.tag === "Artifact");
      const element = mcid !== undefined && !artifact ? elements.get(mcid) : undefined;
      const block = element !== undefined ? blockOf(element) : undefined;
      if (block === undefined || GROUPING.has(block.type)) {
        const type = artifact ? "Artifact" : (block?.type ?? "Text");
        if (type !== looseType) flushLoose(looseType);
        looseType = type;
        loose.push(run);
        continue;
      }
      flushLoose(looseType);
      let entry = byElement.get(block.id);
      if (entry === undefined) {
        entry = { key: `p${page.index + 1}#${++counter}`, type: block.type, pieces: [] };
        byElement.set(block.id, entry);
        pending.push(entry);
      }
      const last = entry.pieces[entry.pieces.length - 1];
      if (last?.page === page.index) last.runs.push(run);
      else entry.pieces.push({ page: page.index, runs: [run] });
    }
    flushLoose(looseType);
  });
  return { pages, pending };
}

interface Character {
  readonly char: string;
  readonly style: number;
  /** A line starts at this character. */
  readonly newLine: boolean;
}

function labelOf(entry: Pending, runs: readonly TextRun[]): { run: number; glyphs: number } {
  const flat = runs.flatMap((run, runIndex) =>
    run.glyphs.map((glyph, glyphIndex) => ({ glyph, runIndex, glyphIndex, run })),
  );
  const firstText = flat.findIndex((item) => !SPACE.test(item.glyph.unicode));
  // the first word ends at a space, or at a gap: a label is often drawn apart from the text, without a space
  let end = firstText;
  while (end >= 0 && end < flat.length && !SPACE.test((flat[end] as (typeof flat)[number]).glyph.unicode)) {
    end++;
    const before = flat[end - 1];
    const after = flat[end];
    if (before !== undefined && after !== undefined && after.glyph.x0 - before.glyph.x1 > 0.2 * before.run.size) break;
  }
  const nextText = flat.findIndex((item, index) => index >= end && !SPACE.test(item.glyph.unicode));
  if (firstText < 0 || nextText < end) return { run: -1, glyphs: 0 };
  const word = flat
    .slice(firstText, end)
    .map((item) => item.glyph.unicode)
    .join("");
  const last = flat[end - 1] as (typeof flat)[number];
  const next = flat[nextText] as (typeof flat)[number];
  const gap = next.glyph.x0 - last.glyph.x1;
  const sameBaseline = Math.abs(next.glyph.y - last.glyph.y) < 0.3 * last.run.size;
  const listItem = entry.type === "LBody" || entry.type === "LI";
  if (LABEL.test(word) && sameBaseline && (gap >= 0.45 * last.run.size || (listItem && gap > 0.2 * last.run.size))) {
    // everything up to the next text stays: the label and the space after it
    return { run: next.runIndex, glyphs: next.glyphIndex };
  }
  return { run: -1, glyphs: 0 };
}

interface Placed {
  readonly run: number;
  readonly glyph: PlacedGlyph;
  readonly line: number;
  readonly newLine: boolean;
  /** A gap wide enough to stand for a space the PDF leaves out. */
  readonly gap: boolean;
}

function buildBlock(entry: Pending, pages: readonly PageContent[]): Block {
  const styles: TextStyle[] = [];
  const styleIndex = new Map<string, number>();
  const parts: BlockPart[] = [];
  const characters: Character[] = [];

  entry.pieces.forEach((piece, pieceIndex) => {
    const runs = piece.runs.filter((run) => run.glyphs.length > 0);
    const label = pieceIndex === 0 ? labelOf(entry, runs) : { run: -1, glyphs: 0 };
    const keeps = runs.map((run, index) =>
      index < label.run ? run.glyphs.length : index === label.run ? label.glyphs : 0,
    );

    // the glyphs of the block, line by line
    const lines: { y: number; x0: number; x1: number; size: number; stretch: number; spaces: number }[] = [];
    const placed: Placed[] = [];
    let previous: { x1: number; y: number } | undefined;
    let lastSpace: PlacedGlyph | undefined;
    runs.forEach((run, runIndex) => {
      for (const glyph of run.glyphs.slice(keeps[runIndex])) {
        const blank = SPACE.test(glyph.unicode);
        const newLine =
          previous === undefined ||
          Math.abs(glyph.y - previous.y) > 0.5 * run.size ||
          glyph.x0 < previous.x1 - run.size;
        if (newLine && !blank) {
          lines.push({ y: glyph.y, x0: glyph.x0, x1: glyph.x1, size: run.size, stretch: 0, spaces: 0 });
          lastSpace = undefined;
        } else if (!blank) {
          const line = lines[lines.length - 1];
          if (line !== undefined) {
            line.x1 = Math.max(line.x1, glyph.x1);
            // how much wider than its glyph a space is drawn: justified lines stretch their spaces
            if (lastSpace !== undefined && lastSpace.x1 > lastSpace.x0) {
              line.stretch += (glyph.x0 - lastSpace.x0) / (lastSpace.x1 - lastSpace.x0);
              line.spaces++;
            }
          }
          lastSpace = undefined;
        } else {
          lastSpace = glyph;
        }
        const gap = previous !== undefined && !newLine && glyph.x0 - previous.x1 > 0.2 * run.size;
        placed.push({ run: runIndex, glyph, line: Math.max(0, lines.length - 1), newLine, gap });
        if (!blank || previous === undefined) previous = { x1: glyph.x1, y: glyph.y };
        else previous = { ...previous, x1: glyph.x1 };
      }
    });

    // a table of contents entry, "Brakes ........ 67": the title is translated, the page number stays, dots fill
    let leader: number | undefined;
    const tails = runs.map((run) => run.glyphs.length);
    if (pieceIndex === entry.pieces.length - 1) {
      let at = placed.length - 1;
      while (at >= 0 && SPACE.test((placed[at] as Placed).glyph.unicode)) at--;
      const numberEnd = at;
      while (at >= 0 && /^[0-9ivxlcdmIVXLCDM]$/.test((placed[at] as Placed).glyph.unicode)) at--;
      const numberStart = at + 1;
      let dots = 0;
      while (at >= 0 && /^[.\u{2026}\s]$/u.test((placed[at] as Placed).glyph.unicode)) {
        if (!SPACE.test((placed[at] as Placed).glyph.unicode)) dots++;
        at--;
      }
      const number = placed[numberStart];
      const titleEnd = placed[at];
      if (
        number !== undefined &&
        titleEnd !== undefined &&
        numberEnd >= numberStart &&
        numberEnd - numberStart < 6 &&
        dots >= 4
      ) {
        leader = number.glyph.x0;
        const run = runs[number.run] as TextRun;
        tails[number.run] = run.glyphs.indexOf(number.glyph);
        for (let index = number.run + 1; index < runs.length; index++) tails[index] = 0;
        placed.splice(at + 1);
        const line = lines[titleEnd.line];
        if (line !== undefined) {
          line.x1 = Math.max(
            ...placed
              .filter((item) => item.line === titleEnd.line && !SPACE.test(item.glyph.unicode))
              .map((item) => item.glyph.x1),
          );
        }
      }
    }

    // underlines: thin painted rectangles just under a line of the block, drawn again with the translation
    const decorations: number[] = [];
    const underlined = new Map<number, { offset: number; thickness: number }>();
    for (const obstacle of pages[piece.page]?.obstacles ?? []) {
      if (obstacle.kind !== "path") continue;
      const { box } = obstacle;
      const thickness = box.y1 - box.y0;
      const line = lines.findIndex(
        (item) =>
          thickness < 0.12 * item.size &&
          box.y1 <= item.y + 0.05 * item.size &&
          box.y1 >= item.y - 0.25 * item.size &&
          box.x0 >= item.x0 - 1 &&
          box.x1 <= item.x1 + 0.5 * item.size &&
          box.x1 - box.x0 > 0.5 * item.size,
      );
      const lineData = lines[line];
      if (lineData === undefined) continue;
      decorations.push(obstacle.operation);
      for (const item of placed) {
        if (item.line !== line || SPACE.test(item.glyph.unicode)) continue;
        if (item.glyph.x1 > box.x0 + 0.5 && item.glyph.x0 < box.x1 - 0.5) {
          underlined.set(item.run, { offset: lineData.y - box.y1, thickness });
        }
      }
    }

    // styles and text
    const runStyles = runs.map((run, runIndex) => {
      const underline = underlined.get(runIndex);
      const key = `${styleKey(run)}|${underline !== undefined ? "u" : ""}`;
      let style = styleIndex.get(key);
      if (style === undefined) {
        style = styles.length;
        styleIndex.set(key, style);
        styles.push({
          font: run.font,
          size: run.size,
          fill: run.fill,
          ...(underline !== undefined ? { underline } : {}),
        });
      }
      return style;
    });
    for (const item of placed) {
      const style = runStyles[item.run] as number;
      if (item.gap) characters.push({ char: " ", style, newLine: false });
      characters.push({ char: item.glyph.unicode, style, newLine: item.newLine && characters.length > 0 });
    }

    const cuts: RunCut[] = runs.map((run, index) => {
      const to = tails[index] as number;
      return { run, from: Math.min(keeps[index] as number, to), to };
    });
    const clip = runs.find((_, index) => index >= Math.max(0, label.run))?.clip ?? runs[0]?.clip;
    if (clip !== undefined) {
      parts.push({
        page: piece.page,
        cuts,
        lines: lines.map(({ y, x0, x1, size, stretch, spaces }) => ({
          y,
          x0,
          x1,
          size,
          stretched: spaces > 0 && stretch / spaces > 1.12,
        })),
        clip,
        decorations,
        ...(leader !== undefined ? { leader } : {}),
      });
    }
  });

  return { key: entry.key, type: entry.type, ...textOf(characters, styles), parts };
}

/** The text with tags around what is not in the main style; the styles reordered as main, then tag by tag. */
function textOf(
  characters: readonly Character[],
  styles: readonly TextStyle[],
): { source: string; styles: TextStyle[] } {
  // join the lines: a space between them, none after a hyphen; then collapse white space
  const joined: Character[] = [];
  for (const character of characters) {
    if (character.newLine) {
      const last = joined[joined.length - 1];
      if (last !== undefined && !SPACE.test(last.char) && last.char !== "-" && last.char !== "\u{ad}") {
        joined.push({ char: " ", style: -1, newLine: false });
      }
    }
    if (character.char === "\u{ad}") continue; // a soft hyphen is not text
    if (SPACE.test(character.char)) {
      const last = joined[joined.length - 1];
      if (last === undefined || SPACE.test(last.char)) continue;
      joined.push({ char: character.char === "\u{a0}" ? "\u{a0}" : " ", style: -1, newLine: false });
      continue;
    }
    joined.push(character);
  }
  while (joined.length > 0 && SPACE.test((joined[joined.length - 1] as Character).char)) joined.pop();
  const visible = joined.filter((character) => character.style >= 0);
  if (visible.length === 0 || !visible.some((character) => LETTER.test(character.char)))
    return { source: "", styles: [...styles] };

  const counts = new Map<number, number>();
  for (const character of visible) counts.set(character.style, (counts.get(character.style) ?? 0) + 1);
  const main = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;

  // spaces take the style of the text around them when both sides agree, otherwise the main style
  const resolved = joined.map((character, index) => {
    if (character.style >= 0) return character.style;
    const before = joined.slice(0, index).findLast((item) => item.style >= 0)?.style;
    const after = joined.slice(index + 1).find((item) => item.style >= 0)?.style;
    return before === after && before !== undefined ? before : main;
  });

  const ordered: TextStyle[] = [styles[main] as TextStyle];
  let source = "";
  let open = -1;
  joined.forEach((character, index) => {
    const style = resolved[index] as number;
    if (style !== open && open !== -1 && open !== main) source += `</g${ordered.length - 1}>`;
    if (style !== open && style !== main) {
      ordered.push(styles[style] as TextStyle);
      source += `<g${ordered.length - 1}>`;
    }
    open = style;
    source += character.char;
  });
  if (open !== main && open !== -1) source += `</g${ordered.length - 1}>`;
  return { source, styles: ordered };
}

/** Reads every page and returns the blocks in reading order. */
export function readDocumentText(document: PdfDocument): DocumentText {
  const { pages, pending } = collect(document);
  const blocks = pending.map((entry) => buildBlock(entry, pages));
  return { pages, blocks };
}

/** Whether a block can be translated: some text, drawn upright. */
export function isTranslatable(block: Block): boolean {
  return block.source !== "" && block.parts.every((part) => part.cuts.every((cut) => cut.run.upright));
}
