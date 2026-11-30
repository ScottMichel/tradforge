import type { BlockPart, TextStyle } from "./blocks.js";
import type { Operation } from "./content.js";
import { glyphWidth } from "./embed.js";
import { isUpright, type Matrix } from "./geometry.js";
import type { PageContent, TextRun } from "./interpreter.js";
import type { DrawnLine } from "./layout.js";
import { formatNumber, latin1Bytes, type PdfObject, PdfString, serializeText } from "./objects.js";

/**
 * Rewrites the content stream of a page: the text of each translated block is taken out, and its translation drawn
 * right after the text object where the block started, in the same graphics state (transformation, clipping, marked
 * content). Glyphs a block does not own (a list label, a page number) stay. Removed glyphs are deleted; when
 * something after them depends on where they ended, a TJ adjustment of their exact width takes their place, so
 * that every position stays the same and no source text is left hidden in the page.
 */

/** Operators that set the text position from scratch or from the line start: what follows no longer depends on it. */
const POSITIONING = new Set(["Td", "TD", "Tm", "T*", "'", '"', "ET", "BT"]);
const SHOWING = new Set(["Tj", "TJ", "'", '"']);

/** The glyphs of a run that belong to a translated block: from `from` (a label stays before) to `to` (a page number stays after). */
export interface Cut {
  readonly from: number;
  readonly to: number;
}

export interface PageEdits {
  readonly cuts: Map<TextRun, Cut>;
  /** Drawing operations inserted after an operation (the ET of a text object). */
  readonly inserts: Map<number, string[]>;
  /** Painting operations taken out (the underlines of translated text): the path is ended without painting. */
  readonly unpainted: Set<number>;
}

export function newEdits(): PageEdits {
  return { cuts: new Map(), inserts: new Map(), unpainted: new Set() };
}

/** The operands of a run that draw its glyphs from `from` to `to`, with the adjustments between them. */
function sliceOperands(run: TextRun, operation: Operation, from: number, to: number): PdfObject[] {
  const items: PdfObject[] =
    operation.operator === "TJ" && Array.isArray(operation.operands[0])
      ? operation.operands[0]
      : [operation.operands[operation.operator === '"' ? 2 : 0] ?? null];
  if (from >= to) return [];
  const first = run.glyphs[from];
  const last = run.glyphs[to];
  // the adjustments before the first glyph go with it, those after the last glyph too
  const startItem = from === 0 || first === undefined ? -1 : first.item;
  const startByte = from === 0 || first === undefined ? 0 : first.start;
  const endItem = last === undefined ? Number.POSITIVE_INFINITY : last.item;
  const endByte = last === undefined ? Number.POSITIVE_INFINITY : last.start;
  const out: PdfObject[] = [];
  items.forEach((item, index) => {
    if (index < startItem || index > endItem) return;
    if (item instanceof PdfString) {
      const begin = index === startItem ? startByte : 0;
      const end = index === endItem ? endByte : item.bytes.length;
      if (end > begin) out.push(new PdfString(item.bytes.subarray(begin, end), true));
    } else if (typeof item === "number" && index !== startItem && index !== endItem) {
      out.push(item);
    }
  });
  return out;
}

function showText(items: readonly PdfObject[]): string {
  return items.some((item) => item instanceof PdfString) ? `${serializeText(items as PdfObject[])} TJ` : "";
}

/** Whether a kept text-showing operation follows, in the same text object, before the position is set again. */
function laterDepends(operations: readonly Operation[], index: number, removed: (index: number) => boolean): boolean {
  for (let at = index + 1; at < operations.length; at++) {
    const operator = (operations[at] as Operation).operator;
    if (operator === "Tj" || operator === "TJ") {
      if (!removed(at)) return true;
      continue;
    }
    // ' and " start a new line first: like Td, they no longer depend on where the text ended
    if (POSITIONING.has(operator)) return false;
  }
  return false;
}

/** The new content of a page, with its edits. */
export function rewriteContent(content: PageContent, edits: PageEdits, language: string): Uint8Array {
  const { operations } = content;
  const runByOperation = new Map<number, TextRun>();
  for (const run of content.runs) runByOperation.set(run.operation, run);
  const removedWhole = (index: number) => {
    const run = runByOperation.get(index);
    const cut = run !== undefined ? edits.cuts.get(run) : undefined;
    return run !== undefined && cut !== undefined && cut.from === 0 && cut.to >= run.glyphs.length;
  };

  const chunks: string[] = [];
  const text = (start: number, end: number) => {
    let out = "";
    for (let at = start; at < end; at++) out += String.fromCharCode(content.content[at] as number);
    return out;
  };
  let copied = 0;
  operations.forEach((operation, index) => {
    const run = runByOperation.get(index);
    const cut = run !== undefined ? edits.cuts.get(run) : undefined;
    if (run !== undefined && cut !== undefined && SHOWING.has(operation.operator)) {
      chunks.push(text(copied, operation.start));
      copied = operation.end;
      const mode = run.renderMode;
      const prefix =
        operation.operator === '"'
          ? `${formatNumber(Number(operation.operands[0]) || 0)} Tw ${formatNumber(Number(operation.operands[1]) || 0)} Tc T* `
          : operation.operator === "'"
            ? "T* "
            : "";
      const before = showText(sliceOperands(run, operation, 0, cut.from));
      const after = showText(sliceOperands(run, operation, cut.to, run.glyphs.length));
      // the removed glyphs are deleted, or drawn invisible when something after them depends on where they end
      const dependent = after !== "" || laterDepends(operations, index, removedWhole);
      const origin = cut.from === 0 ? run.startX : (run.glyphs[cut.from]?.x0 ?? run.startX);
      const target = cut.to < run.glyphs.length ? (run.glyphs[cut.to]?.x0 ?? run.endX) : run.endX;
      let hidden = "";
      if (dependent && Math.abs(run.horizontal) > 1e-9) {
        hidden = `[${formatNumber((-1000 * (target - origin)) / run.horizontal)}] TJ`;
      } else if (dependent) {
        hidden = `3 Tr ${showText(sliceOperands(run, operation, cut.from, cut.to))} ${mode} Tr`;
      }
      chunks.push(`${prefix}${[before, hidden, after].filter((part) => part !== "").join(" ")}`);
    }
    if (edits.unpainted.has(index)) {
      chunks.push(text(copied, operation.start), "n");
      copied = operation.end;
    }
    const inserted = edits.inserts.get(index);
    if (inserted !== undefined) {
      chunks.push(text(copied, operation.end), `\n${inserted.join("\n")}\n`);
      copied = operation.end;
    }
  });
  chunks.push(text(copied, content.content.length));
  // the marked content of the page now speaks the target language
  const rewritten = chunks
    .join("")
    .replace(/\/Lang\s*\((?:\\.|[^\\)])*\)/g, `/Lang (${language.replace(/[()\\]/g, "")})`);
  return latin1Bytes(rewritten);
}

function color(style: TextStyle): string {
  return style.fill.ops;
}

/**
 * The operations that draw laid-out lines, in a user space given by its matrix to page space (the CTM of the first
 * run of a block, or the pixel space of a picture): one text object, its own text state, positions with Tm.
 */
export function drawPart(lines: readonly DrawnLine[], styles: readonly TextStyle[], ctm: Matrix): string | undefined {
  const [a, b, c, d, e, f] = ctm;
  // upright, or with its y axis turned down (HTML to PDF converters draw pages that way): the text matrix turns the
  // letters back up
  const flipped = d < 0;
  if (!isUpright(flipped ? [a, b, c, -d, e, f] : ctm)) return undefined;
  const yAxis = flipped ? -1 : 1;
  const scaleY = Math.abs(d);
  const out: string[] = ["BT", "0 Tc 0 Tw 0 Ts 0 Tr"];
  const horizontal = (scaleY / a) * 100;
  if (Math.abs(horizontal - 100) > 0.01) out.push(`${formatNumber(horizontal)} Tz`);
  let font = "";
  let size = -1;
  let fill = "";
  const underlines: string[] = [];
  for (const line of lines) {
    out.push(`1 0 0 ${yAxis} ${formatNumber((line.x - e) / a)} ${formatNumber((line.y - f) / d)} Tm`);
    let x = line.x;
    for (const piece of line.pieces) {
      const width =
        piece.glyphs.reduce((total, glyph) => total + glyphWidth(piece.font, glyph.glyph) * piece.size, 0) +
        line.spaceExtra * piece.spaces.length;
      const underline = styles[piece.style]?.underline;
      if (underline !== undefined) {
        // trailing spaces of a piece are not underlined
        const trailing = piece.glyphs.length - 1 === piece.spaces[piece.spaces.length - 1];
        const last = piece.glyphs[piece.glyphs.length - 1];
        const cut =
          trailing && last !== undefined ? glyphWidth(piece.font, last.glyph) * piece.size + line.spaceExtra : 0;
        const ops = color(styles[piece.style] as TextStyle);
        const y = line.y - underline.offset - underline.thickness;
        underlines.push(
          `${ops} ${formatNumber((x - e) / a)} ${formatNumber((y - f) / d)} ${formatNumber((width - cut) / a)} ${formatNumber(underline.thickness / d)} re f`,
        );
      }
      x += width;
      const localSize = piece.size / scaleY;
      if (piece.font.resource !== font || Math.abs(localSize - size) > 1e-4) {
        out.push(`/${piece.font.resource} ${formatNumber(localSize)} Tf`);
        font = piece.font.resource;
        size = localSize;
      }
      const style = styles[piece.style] ?? styles[0];
      const ops = style === undefined ? "0 g" : color(style);
      if (ops !== fill) {
        out.push(ops);
        fill = ops;
      }
      const hex = (glyphs: readonly { glyph: number }[]) =>
        `<${glyphs.map((glyph) => glyph.glyph.toString(16).padStart(4, "0")).join("")}>`;
      if (line.spaceExtra > 0 && piece.spaces.length > 0) {
        // justification: a negative adjustment after each space moves the next glyph right
        const items: string[] = [];
        let start = 0;
        const adjustment = formatNumber((-line.spaceExtra * 1000) / piece.size);
        for (const index of piece.spaces) {
          items.push(hex(piece.glyphs.slice(start, index + 1)), adjustment);
          start = index + 1;
        }
        if (start < piece.glyphs.length) items.push(hex(piece.glyphs.slice(start)));
        out.push(`[${items.join(" ")}] TJ`);
      } else {
        out.push(`${hex(piece.glyphs)} Tj`);
      }
    }
  }
  out.push("ET", ...underlines);
  return out.join("\n");
}

/** Records the cuts of a part, and where its drawing goes: after the ET of its first text object. */
export function placePart(content: PageContent, edits: PageEdits, part: BlockPart, drawing: string): void {
  for (const cut of part.cuts) {
    if (cut.from < cut.to) edits.cuts.set(cut.run, { from: cut.from, to: cut.to });
  }
  for (const operation of part.decorations) edits.unpainted.add(operation);
  const first = part.cuts.find((cut) => cut.from < cut.to);
  if (first === undefined) return;
  let after = content.operations.length - 1;
  for (let index = first.run.operation; index < content.operations.length; index++) {
    if ((content.operations[index] as Operation).operator === "ET") {
      after = index;
      break;
    }
  }
  const list = edits.inserts.get(after) ?? [];
  list.push(drawing);
  edits.inserts.set(after, list);
}
