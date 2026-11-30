import type { Block, BlockPart, DocumentText } from "./blocks.js";
import type { PdfPage } from "./document.js";
import type { Box } from "./geometry.js";
import type { TextRun } from "./interpreter.js";
import type { Alignment, Frame } from "./layout.js";

/**
 * Measures the space each block may use on its page: its margins (the cell of a table, or the text column of the
 * page), its alignment, and how far down it may grow before it meets other text, a picture or a border.
 */

const BLANK = /^\s*$/u;

interface Occupied {
  readonly box: Box;
  /** The run, for text: a block never collides with its own text. */
  readonly run?: TextRun;
}

interface PageSpace {
  readonly page: PdfPage;
  readonly occupied: readonly Occupied[];
  /** Left and right edges of the text of the page (headers and footers left out). */
  readonly column: { readonly x0: number; readonly x1: number };
}

function runBox(run: TextRun): Box | undefined {
  const visible = run.glyphs.filter((glyph) => !BLANK.test(glyph.unicode));
  const first = visible[0];
  const last = visible[visible.length - 1];
  if (first === undefined || last === undefined) return undefined;
  return {
    x0: Math.min(first.x0, last.x0),
    x1: Math.max(first.x1, last.x1),
    y0: first.y + run.font.descent * run.size,
    y1: first.y + run.font.ascent * run.size,
  };
}

export function pageSpaces(text: DocumentText, pages: readonly PdfPage[]): PageSpace[] {
  return pages.map((page, index) => {
    const content = text.pages[index];
    // the underlines of translated text are drawn again with it: they are not obstacles
    const decorations = new Set(
      text.blocks.flatMap((block) =>
        block.parts.filter((part) => part.page === index).flatMap((part) => part.decorations),
      ),
    );
    const occupied: Occupied[] = [];
    let x0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    for (const run of content?.runs ?? []) {
      const box = runBox(run);
      if (box === undefined) continue;
      occupied.push({ box, run });
      if (!run.marked.some((marked) => marked.tag === "Artifact")) {
        x0 = Math.min(x0, box.x0);
        x1 = Math.max(x1, box.x1);
      }
    }
    for (const obstacle of content?.obstacles ?? []) {
      if (!decorations.has(obstacle.operation)) occupied.push({ box: obstacle.box });
    }
    const [left, , right] = page.mediaBox;
    return {
      page,
      occupied,
      column: Number.isFinite(x0) ? { x0, x1 } : { x0: left + 72, x1: right - 72 },
    };
  });
}

function alignmentOf(lines: BlockPart["lines"], region: { x0: number; x1: number }): Alignment {
  if (lines.length === 0) return "left";
  const center = (region.x0 + region.x1) / 2;
  const size = lines[0]?.size ?? 10;
  const centered = lines.every((line) => Math.abs((line.x0 + line.x1) / 2 - center) < 0.2 * size);
  const indented = Math.min(...lines.map((line) => line.x0)) - region.x0 > size;
  if (centered && indented) return "center";
  if (lines.every((line) => Math.abs(line.x1 - region.x1) < 0.2 * size) && (lines[0]?.x0 ?? 0) - region.x0 > 3 * size) {
    return "right";
  }
  // justified: the lines before the last one have their spaces stretched to reach the margin
  if (lines.length >= 2 && lines.slice(0, -1).some((line) => line.stretched)) return "justify";
  return "left";
}

/** The frame of each part of a block, or undefined when the block cannot be redrawn (no line). */
export function framesOf(block: Block, spaces: readonly PageSpace[]): Frame[] | undefined {
  const own = new Set(block.parts.flatMap((part) => part.cuts.map((cut) => cut.run)));
  const frames: Frame[] = [];
  for (const part of block.parts) {
    const space = spaces[part.page];
    const first = part.lines[0];
    if (space === undefined || first === undefined) return undefined;
    const main = block.styles[0];
    const size = main?.size ?? first.size;
    const ascent = (main?.font.ascent ?? 0.9) * size;
    const descent = (main?.font.descent ?? -0.25) * size;
    const [pageX0, pageY0, pageX1] = space.page.mediaBox;
    const pageWidth = pageX1 - pageX0;
    const cell = part.clip.x1 - part.clip.x0 < 0.9 * pageWidth;

    // where the text of the part starts, label included: the inner edge of a cell
    const textStart = Math.min(
      ...part.cuts.map(
        (cut) => cut.run.glyphs.find((glyph) => !BLANK.test(glyph.unicode))?.x0 ?? Number.POSITIVE_INFINITY,
      ),
      first.x0,
    );
    const padding = cell ? Math.max(1, Math.min(10, textStart - part.clip.x0)) : 0;
    // outside a cell: the text column, its right margin as wide as its left one
    const margin = Math.max(0, space.column.x0 - pageX0);
    const region = cell
      ? { x0: part.clip.x0 + padding, x1: part.clip.x1 - padding }
      : {
          x0: Math.min(space.column.x0, textStart),
          x1: Math.max(space.column.x1, pageX1 - margin, ...part.lines.map((line) => line.x1)),
        };
    const align =
      part.leader !== undefined
        ? "left"
        : alignmentOf(
            part.lines,
            cell ? region : { x0: region.x0, x1: Math.max(space.column.x1, ...part.lines.map((line) => line.x1)) },
          );
    const ownRight = Math.max(...part.lines.map((line) => line.x1));
    let right =
      align === "justify"
        ? Math.max(ownRight, Math.min(region.x1, ownRight + 0.5 * size))
        : Math.max(region.x1, ownRight);

    const firstLeft = align === "center" ? region.x0 : first.x0;
    const left = align === "center" ? region.x0 : (part.lines[1]?.x0 ?? first.x0);
    const top = first.y + ascent;
    const last = part.lines[part.lines.length - 1] ?? first;
    const bottom = last.y + descent;

    // things beside the block (a picture right of a list) bound its right edge
    for (const { box, run } of space.occupied) {
      if (run !== undefined && own.has(run)) continue;
      const besideVertically = box.y0 < top - 0.5 && box.y1 > bottom + 0.5;
      if (besideVertically && box.x0 >= ownRight - 0.5 && box.x0 < right)
        right = Math.max(ownRight, box.x0 - 0.25 * size);
    }
    // things below the block bound how far it may grow
    let limit = cell ? part.clip.y0 + 1 : pageY0 + 28;
    const spanLeft = Math.min(firstLeft, left);
    for (const { box, run } of space.occupied) {
      if (run !== undefined && own.has(run)) continue;
      if (box.y1 > bottom + 0.5) continue; // above, beside, or around the block (a cell background)
      if (Math.min(box.x1, right) - Math.max(box.x0, spanLeft) <= 0.5) continue;
      limit = Math.max(limit, box.y1 + 0.15 * size);
    }

    const baselines = part.lines.map((line) => line.y);
    const steps = baselines.slice(1).map((y, index) => (baselines[index] as number) - y);
    const leading =
      steps.length > 0
        ? (steps.sort((a, b) => a - b)[Math.floor(steps.length / 2)] as number)
        : (ascent - descent) * 1.0;
    // a table of contents entry: the title stops before the page number, dots fill the rest
    if (part.leader !== undefined) right = part.leader - 1.5 * size;
    frames.push({
      baselines,
      firstLeft,
      left,
      right,
      align,
      leading,
      ascent,
      descent,
      limit: Math.min(limit, bottom),
      ...(part.leader !== undefined ? { leader: part.leader } : {}),
    });
  }
  return frames;
}
