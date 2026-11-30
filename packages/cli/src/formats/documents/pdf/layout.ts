import type { TextStyle } from "./blocks.js";
import { type DrawFont, glyphFor, glyphWidth } from "./embed.js";

/**
 * Lays a translation out in the place of the original text. A translation is often longer than its source: the
 * lines first use the free space below the block (down to the next text, picture or border), then the text gets
 * smaller, step by step, down to 60 % of its size. Alignment (left, centred, right, justified) follows the source.
 */

export type Alignment = "left" | "center" | "right" | "justify";

/** The space of one part of a block (one page), in page space. */
export interface Frame {
  /** Baselines of the original lines. */
  readonly baselines: readonly number[];
  /** Left edge of the first line, of the others. */
  readonly firstLeft: number;
  readonly left: number;
  readonly right: number;
  readonly align: Alignment;
  /** Baseline to baseline, at full size. */
  readonly leading: number;
  /** Ascent and descent of the main style at full size (descent negative). */
  readonly ascent: number;
  readonly descent: number;
  /** Lowest y the text may reach (the bottom of its descenders). */
  readonly limit: number;
  /** Dots fill the last line up to this x (table of contents entries). */
  readonly leader?: number;
}

export interface DrawnPiece {
  readonly style: number;
  readonly font: DrawFont;
  /** Font size in page space. */
  readonly size: number;
  readonly glyphs: readonly { readonly glyph: number; readonly text: string }[];
  /** Space glyphs of the piece, by index: justification widens them. */
  readonly spaces: readonly number[];
}

export interface DrawnLine {
  readonly part: number;
  readonly x: number;
  readonly y: number;
  readonly pieces: readonly DrawnPiece[];
  /** Extra width after each space, for justified lines. */
  readonly spaceExtra: number;
}

export interface Layout {
  readonly lines: readonly DrawnLine[];
  /** Share of the original size (1 = unchanged). */
  readonly scale: number;
  /** The text did not fit even at the smallest size: it runs past its space. */
  readonly overflow: boolean;
}

const SCALES = [1, 0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.6];

/** The sizes tried, from the original one down to the smallest allowed (60 % unless told otherwise). */
function scalesDownTo(smallest: number): number[] {
  const scales = SCALES.filter((scale) => scale >= smallest - 1e-9);
  for (let scale = 0.55; scale >= smallest - 1e-9; scale -= 0.05) scales.push(Math.round(scale * 100) / 100);
  return scales;
}

interface Letter {
  readonly char: string;
  readonly style: number;
}

/** Splits a translation into letters and their style, reading the <gN> tags. Undefined when the tags are wrong. */
export function styledLetters(translation: string, styles: number): Letter[] | undefined {
  const letters: Letter[] = [];
  const open: number[] = [];
  const tag = /<(\/?)g(\d+)>/g;
  let at = 0;
  const push = (text: string) => {
    for (const char of text) letters.push({ char, style: open[open.length - 1] ?? 0 });
  };
  for (let match = tag.exec(translation); match !== null; match = tag.exec(translation)) {
    push(translation.slice(at, match.index));
    at = match.index + match[0].length;
    const number = Number(match[2]);
    if (number < 1 || number >= styles) return undefined;
    if (match[1] === "/") {
      if (open.pop() !== number) return undefined;
    } else {
      open.push(number);
    }
  }
  push(translation.slice(at));
  return open.length === 0 ? letters : undefined;
}

interface Word {
  readonly letters: readonly Letter[];
}

function words(letters: readonly Letter[]): Word[] {
  const out: Word[] = [];
  let current: Letter[] = [];
  for (const letter of letters) {
    if (letter.char === " " || letter.char === "\n" || letter.char === "\t") {
      if (current.length > 0) out.push({ letters: current });
      current = [];
    } else {
      current.push(letter);
    }
  }
  if (current.length > 0) out.push({ letters: current });
  return out;
}

interface Slot {
  readonly part: number;
  readonly x0: number;
  readonly x1: number;
  readonly y: number;
  readonly frame: Frame;
  /** Inside the space of the block (the smallest size adds slots past it, so that nothing is lost). */
  readonly fits: boolean;
}

function slots(frames: readonly Frame[], scale: number, unlimited: boolean): Slot[] {
  const out: Slot[] = [];
  frames.forEach((frame, part) => {
    const first = frame.baselines[0] ?? 0;
    const top = first + frame.ascent;
    const firstY = scale === 1 ? first : top - frame.ascent * scale;
    const step = frame.leading * scale;
    const last = unlimited && part === frames.length - 1;
    for (let line = 0; ; line++) {
      const original = scale === 1 ? frame.baselines[line] : undefined;
      const y = original ?? firstY - line * step;
      const fits = y + frame.descent * scale >= frame.limit - 0.01;
      if (!fits && line >= frame.baselines.length && !last) break;
      if (line >= 200) break;
      out.push({
        part,
        x0: line === 0 ? frame.firstLeft : frame.left,
        x1: frame.right,
        y,
        frame,
        fits: fits || line < frame.baselines.length,
      });
    }
  });
  return out;
}

interface Measured {
  readonly letter: Letter;
  readonly font: DrawFont;
  readonly glyph: number;
  readonly width: number;
  readonly size: number;
}

/** Lays out the translation of a block; undefined when no font can draw it or its tags are wrong. */
export function layOut(
  translation: string,
  styles: readonly TextStyle[],
  chains: readonly (readonly DrawFont[])[],
  frames: readonly Frame[],
  options: { readonly smallest?: number } = {},
): Layout | undefined {
  const scales = scalesDownTo(options.smallest ?? 0.6);
  const letters = styledLetters(translation, styles.length);
  if (letters === undefined || frames.length === 0) return undefined;
  const list = words(letters);
  const mainChain = chains[0] ?? [];
  const space = glyphFor(mainChain, 32);
  if (space === undefined) return undefined;

  const measure = (word: Word, scale: number): Measured[] | undefined => {
    const out: Measured[] = [];
    for (const letter of word.letters) {
      const chain = chains[letter.style] ?? mainChain;
      const found = glyphFor(chain, letter.char.codePointAt(0) as number);
      if (found === undefined) return undefined;
      const size = (styles[letter.style]?.size ?? styles[0]?.size ?? 10) * scale;
      out.push({
        letter,
        font: found.font,
        glyph: found.glyph,
        width: glyphWidth(found.font, found.glyph) * size,
        size,
      });
    }
    return out;
  };

  for (const scale of scales) {
    const smallest = scale === scales[scales.length - 1];
    const available = slots(frames, scale, smallest);
    const mainSize = (styles[0]?.size ?? 10) * scale;
    const spaceWidth = glyphWidth(space.font, space.glyph) * mainSize;
    const measured = list.map((word) => measure(word, scale));
    if (measured.some((word) => word === undefined)) return undefined;
    const lines: Measured[][][] = [];
    let line: Measured[][] = [];
    let width = 0;
    let slot = 0;
    let fits = true;
    for (const word of measured as Measured[][]) {
      const wordWidth = word.reduce((total, letter) => total + letter.width, 0);
      const current = available[slot];
      if (current === undefined) {
        fits = false;
        break;
      }
      const room = current.x1 - current.x0;
      const needed = line.length === 0 ? wordWidth : width + spaceWidth + wordWidth;
      if (needed <= room + 0.01 || line.length === 0) {
        line.push(word);
        width = needed;
        continue;
      }
      lines.push(line);
      slot++;
      line = [word];
      width = wordWidth;
      if (available[slot] === undefined) {
        fits = false;
        break;
      }
    }
    if (line.length > 0) lines.push(line);
    // a word wider than its line does not fit either
    const tooWide = lines.some((words, index) => {
      const current = available[index];
      if (current === undefined) return true;
      const total =
        words.reduce((sum, word) => sum + word.reduce((w, l) => w + l.width, 0), 0) + spaceWidth * (words.length - 1);
      return total > current.x1 - current.x0 + 0.5;
    });
    const outsideFrame = lines.some((_, index) => available[index]?.fits !== true);
    if ((!fits || tooWide || outsideFrame) && !smallest) continue;

    const drawn: DrawnLine[] = lines.map((words, index) => {
      const current = available[index] ?? (available[available.length - 1] as Slot);
      const textWidth =
        words.reduce((sum, word) => sum + word.reduce((w, l) => w + l.width, 0), 0) + spaceWidth * (words.length - 1);
      const room = current.x1 - current.x0;
      const lastOfBlock = index === lines.length - 1;
      const lastOfPart = lastOfBlock || (available[index + 1]?.part ?? -1) !== current.part;
      let x = current.x0;
      let spaceExtra = 0;
      if (current.frame.align === "center") x = current.x0 + (room - textWidth) / 2;
      else if (current.frame.align === "right") x = current.x1 - textWidth;
      else if (current.frame.align === "justify" && !lastOfBlock && !lastOfPart && words.length > 1) {
        spaceExtra = Math.max(0, (room - textWidth) / (words.length - 1));
      }
      // pieces: consecutive letters of the same style and font, the spaces between words in the main style
      const pieces: {
        style: number;
        font: DrawFont;
        size: number;
        glyphs: { glyph: number; text: string }[];
        spaces: number[];
      }[] = [];
      const add = (style: number, font: DrawFont, size: number, glyph: number, text: string, isSpace: boolean) => {
        let piece = pieces[pieces.length - 1];
        if (piece === undefined || piece.style !== style || piece.font !== font || piece.size !== size) {
          piece = { style, font, size, glyphs: [], spaces: [] };
          pieces.push(piece);
        }
        if (isSpace) piece.spaces.push(piece.glyphs.length);
        piece.glyphs.push({ glyph, text });
        font.used.set(glyph, font.used.get(glyph) ?? text);
      };
      words.forEach((word, wordIndex) => {
        if (wordIndex > 0) {
          const before = word[0]?.letter.style ?? 0;
          const previousWord = words[wordIndex - 1] ?? [];
          const after = previousWord[previousWord.length - 1]?.letter.style ?? 0;
          const style = before === after ? before : 0;
          const previous = pieces[pieces.length - 1];
          if (style !== 0 && previous !== undefined && previous.style === style) {
            add(style, previous.font, previous.size, previous.font.font.glyph(32), " ", true);
          } else {
            add(0, space.font, mainSize, space.glyph, " ", true);
          }
        }
        for (const letter of word)
          add(letter.letter.style, letter.font, letter.size, letter.glyph, letter.letter.char, false);
      });
      // a dot leader after the last line of a part, up to the page number
      const leaderEnd = current.frame.leader;
      if (leaderEnd !== undefined && lastOfPart) {
        const dot = glyphFor(mainChain, 46);
        if (dot !== undefined) {
          const dotWidth = glyphWidth(dot.font, dot.glyph) * mainSize;
          const start = x + textWidth + spaceWidth;
          const count = dotWidth > 0 ? Math.floor((leaderEnd - spaceWidth / 2 - start) / dotWidth) : 0;
          if (count > 0) {
            add(0, space.font, mainSize, space.glyph, " ", true);
            for (let index = 0; index < count; index++) add(0, dot.font, mainSize, dot.glyph, ".", false);
          }
        }
      }
      return { part: current.part, x, y: current.y, pieces, spaceExtra };
    });
    const outside = lines.some((_, index) => available[index]?.fits !== true);
    return { lines: drawn, scale, overflow: !fits || tooWide || outside };
  }
  return undefined;
}
