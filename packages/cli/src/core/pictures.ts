import { tighten } from "./raster.js";

/**
 * Text drawn inside pictures (a "WARNING" banner, the labels of a diagram): read by a text recognizer (OCR), kept in
 * the work directory, translated like any text, then erased from the picture and drawn again. This module holds the
 * port and the pure rules that decide which recognized words are text worth translating.
 */

/** Pixels of a picture: 8 bits per channel, gray or RGB, rows from the top. */
export interface Raster {
  readonly width: number;
  readonly height: number;
  readonly channels: 1 | 3;
  readonly pixels: Uint8Array;
}

/** A rectangle in pixels, from the top-left corner; x1 and y1 excluded. */
export interface PixelBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

export interface PictureWord {
  readonly text: string;
  /** 0 to 100. */
  readonly confidence: number;
  readonly box: PixelBox;
}

export interface PictureLine {
  readonly words: readonly PictureWord[];
  readonly box: PixelBox;
}

export interface PictureParagraph {
  readonly lines: readonly PictureLine[];
  readonly box: PixelBox;
}

/** What a recognizer found in a picture. */
export interface PictureText {
  readonly width: number;
  readonly height: number;
  readonly paragraphs: readonly PictureParagraph[];
}

/** Port: reads the text of a picture, in a language ("en"). */
export interface TextRecognizer {
  readonly recognize: (picture: Raster, language: string) => Promise<PictureParagraph[]>;
  readonly close: () => Promise<void>;
}

/** A picture of a file, with the fingerprint of its pixels. */
export interface PictureFile {
  readonly hash: string;
  readonly raster: Raster;
}

/** The text found in pictures, by the fingerprint of their pixels. */
export type PictureTexts = (hash: string) => PictureText | undefined;

/** A paragraph of a picture worth translating: its text and the lines (and words) it is drawn with. */
export interface PictureSegment {
  readonly source: string;
  readonly lines: readonly PictureLine[];
  readonly box: PixelBox;
}

/** Words read with less confidence are noise: a diagram's lines and shadows read as letters. */
const MIN_CONFIDENCE = 85;
/**
 * A plain word read with less confidence ("RUN" in small serif letters) is kept when it sits with confident words:
 * left out, it would stay in English under the translation of its sentence. Alone, it is not text.
 */
const WEAK_CONFIDENCE = 40;
const PLAIN_WORD = /^[\p{P}]?\p{L}{2,}[\p{P}]{0,2}$/u;
/** Measures stay in the picture as they are: "35Nm", "77.9 mm", "20°C". */
const MEASURE = /^[-+]?\d*[.,]?\d*\s*(?:nm|mm|cm|m|kg|g|°c|°f|°|v|a|w|kw|hz|bar|psi|kpa|rpm|%|ml|l)$/iu;
const LETTER = /\p{L}/gu;
const PUNCTUATION = /^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu;

function height(box: PixelBox): number {
  return box.y1 - box.y0;
}

function union(boxes: readonly PixelBox[]): PixelBox {
  return {
    x0: Math.min(...boxes.map((box) => box.x0)),
    y0: Math.min(...boxes.map((box) => box.y0)),
    x1: Math.max(...boxes.map((box) => box.x1)),
    y1: Math.max(...boxes.map((box) => box.y1)),
  };
}

function letters(text: string): number {
  return text.match(LETTER)?.length ?? 0;
}

/** A word: at least two letters, mostly letters, read with confidence, and not a measure. */
function isWord(word: PictureWord): boolean {
  const core = word.text.replace(PUNCTUATION, "");
  return (
    word.confidence >= MIN_CONFIDENCE &&
    letters(core) >= 2 &&
    letters(core) >= 0.6 * [...core].length &&
    !MEASURE.test(core)
  );
}

function isWeakWord(word: PictureWord): boolean {
  return word.confidence >= WEAK_CONFIDENCE && PLAIN_WORD.test(word.text.trim()) && !MEASURE.test(word.text.trim());
}

function middle(values: readonly number[]): number {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;
}

/**
 * The box of words in a line. Its top and bottom are the median ones of the words: a recognizer sometimes gives a
 * word a box twice as high as its letters, which would make the text twice as large.
 */
function wordsBox(words: readonly PictureWord[]): PixelBox {
  return {
    x0: Math.min(...words.map((word) => word.box.x0)),
    y0: middle(words.map((word) => word.box.y0)),
    x1: Math.max(...words.map((word) => word.box.x1)),
    y1: middle(words.map((word) => word.box.y1)),
  };
}

/** What may sit between two words of a sentence: "a", "I", a number, "100%". */
function isJoiner(word: PictureWord): boolean {
  const core = word.text.replace(PUNCTUATION, "");
  return word.confidence >= MIN_CONFIDENCE && core !== "" && (letters(core) === 1 || /^\d+[.,]?\d*%?$/.test(core));
}

/** Runs of words that read as text, in one line, split where a wide gap separates two boxes of a diagram. */
function textRuns(line: PictureLine): PictureWord[][] {
  const median = middle(line.words.filter((word) => isWord(word) || isWeakWord(word)).map((word) => height(word.box)));
  // an icon read as a letter (the warning triangle before "WARNING" reads "A") is taller than the words
  const icon = (word: PictureWord) => [...word.text.trim()].length === 1 && height(word.box) > 1.2 * median;
  const runs: PictureWord[][] = [];
  let run: PictureWord[] = [];
  const wordLike = (word: PictureWord) => isWord(word) || isWeakWord(word);
  const close = () => {
    while (run.length > 0 && !wordLike(run[run.length - 1] as PictureWord)) run.pop();
    // a one-letter word opens a sentence ("A NEW FUSE"); a number before the words is a measure or a callout
    const opening = (word: PictureWord) => wordLike(word) || letters(word.text) === 1;
    while (run.length > 0 && !opening(run[0] as PictureWord)) run.shift();
    if (run.some(wordLike)) runs.push(run);
    run = [];
  };
  for (const word of line.words) {
    const previous = run[run.length - 1];
    if (previous !== undefined && word.box.x0 - previous.box.x1 > 1.5 * Math.max(median, 1)) close();
    if (wordLike(word) || (isJoiner(word) && !icon(word))) run.push(word);
    else close();
  }
  close();
  return runs;
}

/** Enough to be text, not a wiring code ("BK", "RP") or the remains of a drawing. */
function isText(words: readonly PictureWord[]): boolean {
  const counts = words.map((word) => letters(word.text));
  return counts.some((count) => count >= 4) || counts.filter((count) => count >= 3).length >= 2;
}

/** The words of a line narrowed to the rows of their letters, when the picture is at hand. */
function tightenLine(line: PictureLine, raster: Raster): PictureLine {
  return { box: line.box, words: line.words.map((word) => ({ ...word, box: tighten(raster, word.box) })) };
}

/**
 * Two pieces of the same row with a word space between them: a recognizer sometimes cuts a line in two ("BAD CONTACT
 * AT" and "CONNECTOR."), or a second reading finds a word the first one missed beside the others.
 */
function sameRow(a: PictureLine, b: PictureLine): boolean {
  const heightA = height(a.box);
  const heightB = height(b.box);
  const shared = Math.min(a.box.y1, b.box.y1) - Math.max(a.box.y0, b.box.y0);
  const gap = Math.max(a.box.x0, b.box.x0) - Math.min(a.box.x1, b.box.x1);
  const larger = Math.max(heightA, heightB);
  return (
    shared >= 0.6 * Math.min(heightA, heightB) &&
    Math.abs(heightA - heightB) <= 0.35 * larger &&
    gap >= -0.5 * larger &&
    gap <= 1.5 * larger
  );
}

/** Pieces of one row joined, in reading order. */
function joinRows(pieces: readonly PictureLine[]): PictureLine[] {
  const rows: PictureLine[] = [];
  for (const piece of pieces) {
    const index = rows.findIndex((row) => sameRow(row, piece));
    const row = rows[index];
    if (row === undefined) {
      rows.push(piece);
      continue;
    }
    const words = [...row.words, ...piece.words].sort((a, b) => a.box.x0 - b.box.x0);
    rows[index] = { words, box: wordsBox(words) };
  }
  return rows.sort((a, b) => a.box.y0 - b.box.y0 || a.box.x0 - b.box.x0);
}

/**
 * The texts of a picture to translate. Runs of words are gathered by position, whatever the recognizer thought the
 * paragraphs were: a run joins the one just above it when they overlap horizontally and have the same height (a
 * sentence on two lines, the box of a flowchart).
 */
export function pictureSegments(text: PictureText, raster?: Raster): PictureSegment[] {
  const lines = text.paragraphs.flatMap((paragraph) => paragraph.lines);
  const pieces = joinRows(
    (raster === undefined ? lines : lines.map((line) => tightenLine(line, raster)))
      .flatMap((line) => textRuns(line).map((words) => ({ words, box: wordsBox(words) })))
      .sort((a, b) => a.box.y0 - b.box.y0 || a.box.x0 - b.box.x0),
  );
  const groups: PictureLine[][] = [];
  for (const piece of pieces) {
    const pieceHeight = height(piece.box);
    const group = groups.find((candidate) => {
      const last = candidate[candidate.length - 1] as PictureLine;
      const lastHeight = height(last.box);
      const gap = piece.box.y0 - last.box.y1;
      const overlap = Math.min(piece.box.x1, last.box.x1) - Math.max(piece.box.x0, last.box.x0);
      const narrower = Math.min(piece.box.x1 - piece.box.x0, last.box.x1 - last.box.x0);
      return (
        gap >= -0.3 * lastHeight &&
        gap <= 0.9 * lastHeight &&
        overlap >= 0.3 * narrower &&
        Math.abs(pieceHeight - lastHeight) <= 0.35 * Math.max(pieceHeight, lastHeight)
      );
    });
    if (group !== undefined) group.push(piece);
    else groups.push([piece]);
  }
  return groups.flatMap((lines) => {
    const words = lines.flatMap((line) => line.words);
    // weak words go with confident ones, never alone
    if (!isText(words.filter(isWord)) && !(words.some(isWord) && isText(words))) return [];
    const source = lines
      .map((line) => line.words.map((word) => word.text).join(" "))
      .join(" ")
      .replace(/\s+/g, " ")
      .trim();
    return [{ source, lines, box: union(lines.map((line) => line.box)) }];
  });
}
