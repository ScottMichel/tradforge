import { createRequire } from "node:module";
import path from "node:path";
import { deflateSync } from "node:zlib";
import type { PictureParagraph, PictureWord, PixelBox, Raster, TextRecognizer } from "../core/pictures.js";
import { median, withoutText } from "../core/raster.js";

/**
 * Text recognition with tesseract.js (Apache 2.0, WebAssembly: no native binary). It is an optional dependency of
 * tradforge, loaded only when a source asks for the text of its pictures, with the trained data of the source
 * language from the @tesseract.js-data packages: nothing is downloaded while translating.
 */

export class RecognizerUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RecognizerUnavailableError";
  }
}

/** Tesseract names languages with three letters. */
const LANGUAGES: Record<string, string> = {
  en: "eng",
  fr: "fra",
  de: "deu",
  es: "spa",
  it: "ita",
  pt: "por",
  nl: "nld",
  pl: "pol",
  ru: "rus",
  uk: "ukr",
  cs: "ces",
  sv: "swe",
  da: "dan",
  nb: "nor",
  no: "nor",
  fi: "fin",
  tr: "tur",
  el: "ell",
  hu: "hun",
  ro: "ron",
  ja: "jpn",
  ko: "kor",
  zh: "chi_sim",
  "zh-tw": "chi_tra",
  "zh-hant": "chi_tra",
  ar: "ara",
  he: "heb",
  hi: "hin",
};

export function tesseractLanguage(language: string): string {
  const lower = language.toLowerCase();
  return LANGUAGES[lower] ?? LANGUAGES[lower.split("-")[0] ?? ""] ?? lower;
}

/** Tesseract's page segmentation mode 11: find as much text as possible, in no particular order. */
const SPARSE_TEXT = "11";
/**
 * Mode 6: one block of text. Second reading, once the words found and the lines of the drawing are erased: it finds
 * the small labels of a diagram that the first one misses ("CLICKS" over an arrow, "TURNS" in serif letters).
 */
const SINGLE_BLOCK = "6";
/** Words the first reading found are erased before the second one from this confidence. */
const ERASED_CONFIDENCE = 60;
/**
 * The second reading reads what is left of a drawing too, and the remains of erased words ("GNITION", "SKIN" from a
 * wiring diagram come at 87 to 90): only its most confident words are kept.
 */
const SECOND_CONFIDENCE = 93;

/**
 * A word of the second reading beside a word of the first one, on the same row, is a piece of a line already read
 * ("ext" of "See Text", "when the" in a sentence): kept, it would be translated apart from its line. The labels the
 * first reading misses stand alone ("CLICKS" over an arrow, "TURNS" under "STARTER MOTOR").
 */
export function besideRead(word: PictureWord, read: readonly PictureWord[]): boolean {
  const height = word.box.y1 - word.box.y0;
  return read.some((other) => {
    const shared = Math.min(word.box.y1, other.box.y1) - Math.max(word.box.y0, other.box.y0);
    const gap = Math.max(word.box.x0, other.box.x0) - Math.min(word.box.x1, other.box.x1);
    const smaller = Math.min(height, other.box.y1 - other.box.y0);
    return shared >= 0.5 * smaller && gap <= 2 * Math.max(height, other.box.y1 - other.box.y0);
  });
}

/** How long a stroke must be to be a line of the drawing, not a letter: three times the height of the words. */
export function ruleLength(words: readonly PictureWord[]): number {
  return Math.max(30, Math.round(3 * median(words.map((word) => word.box.y1 - word.box.y0))));
}

/** The paragraphs of a reading, keeping only the words that pass a test, and the lines that keep words. */
export function keepWords(
  paragraphs: readonly PictureParagraph[],
  keep: (word: PictureWord) => boolean,
): PictureParagraph[] {
  return paragraphs.flatMap((paragraph) => {
    const lines = paragraph.lines.flatMap((line) => {
      const words = line.words.filter(keep);
      return words.length > 0 ? [{ words, box: line.box }] : [];
    });
    return lines.length > 0 ? [{ lines, box: paragraph.box }] : [];
  });
}

/** Pictures are enlarged until their long side reaches this, at most 4 times: Tesseract reads letters 20 to 40 pixels high. */
const TARGET_SIDE = 3000;
const MAX_SCALE = 4;

export function recognitionScale(raster: Pick<Raster, "width" | "height">): number {
  return Math.min(MAX_SCALE, Math.max(1, TARGET_SIDE / Math.max(raster.width, raster.height)));
}

/** A raster enlarged with bilinear interpolation, in RGB. */
export function enlarge(raster: Raster, scale: number): Raster {
  const width = Math.max(1, Math.round(raster.width * scale));
  const height = Math.max(1, Math.round(raster.height * scale));
  const pixels = new Uint8Array(width * height * 3);
  const { channels } = raster;
  const sample = (x: number, y: number, channel: number) =>
    raster.pixels[(y * raster.width + x) * channels + (channels === 3 ? channel : 0)] ?? 0;
  for (let y = 0; y < height; y++) {
    const sy = Math.min(raster.height - 1, Math.max(0, (y + 0.5) / scale - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(raster.height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = Math.min(raster.width - 1, Math.max(0, (x + 0.5) / scale - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(raster.width - 1, x0 + 1);
      const fx = sx - x0;
      for (let channel = 0; channel < 3; channel++) {
        const top = sample(x0, y0, channel) * (1 - fx) + sample(x1, y0, channel) * fx;
        const bottom = sample(x0, y1, channel) * (1 - fx) + sample(x1, y1, channel) * fx;
        pixels[(y * width + x) * 3 + channel] = Math.round(top * (1 - fy) + bottom * fy);
      }
    }
  }
  return { width, height, channels: 3, pixels };
}

/** The CRC of a PNG chunk. */
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  data.copy(out, 8);
  let crc = 0xffffffff;
  for (const byte of out.subarray(4, 8 + data.length)) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + data.length);
  return out;
}

/**
 * A PNG of a raster (8 bits, gray or RGB, no filter). tesseract.js reads it as it is, where it copies a BMP
 * byte by byte into an object, which fails on large pictures ("Too many properties to enumerate").
 */
export function png(raster: Raster): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(raster.width, 0);
  header.writeUInt32BE(raster.height, 4);
  header[8] = 8;
  header[9] = raster.channels === 3 ? 2 : 0;
  const row = raster.width * raster.channels;
  const scanlines = Buffer.alloc((row + 1) * raster.height);
  for (let y = 0; y < raster.height; y++) {
    // filter byte 0, then the row
    scanlines.set(raster.pixels.subarray(y * row, (y + 1) * row), y * (row + 1) + 1);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(scanlines)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

interface TesseractBox {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

interface TesseractWord {
  readonly text: string;
  readonly confidence: number;
  readonly bbox: TesseractBox;
}

interface TesseractBlock {
  readonly paragraphs: readonly {
    readonly bbox: TesseractBox;
    readonly lines: readonly { readonly bbox: TesseractBox; readonly words: readonly TesseractWord[] }[];
  }[];
}

interface TesseractWorker {
  recognize(
    image: Buffer,
    options: Record<string, unknown>,
    output: Record<string, boolean>,
  ): Promise<{ data: { blocks: readonly TesseractBlock[] | null } }>;
  setParameters(parameters: Record<string, string>): Promise<unknown>;
  terminate(): Promise<unknown>;
}

interface TesseractModule {
  createWorker(language: string, oem: number, options: Record<string, unknown>): Promise<TesseractWorker>;
}

/** A box of the enlarged picture, back in the pixels of the original. */
const scaledBox = (value: TesseractBox, scale: number): PixelBox => ({
  x0: value.x0 / scale,
  y0: value.y0 / scale,
  x1: value.x1 / scale,
  y1: value.y1 / scale,
});

/** Where the trained data of a language is, from its @tesseract.js-data package. */
function languagePath(code: string): string {
  const require = createRequire(import.meta.url);
  try {
    return path.join(path.dirname(require.resolve(`@tesseract.js-data/${code}/package.json`)), "4.0.0_best_int");
  } catch {
    throw new RecognizerUnavailableError(
      `reading the text of pictures in this language needs its data: npm install @tesseract.js-data/${code}`,
    );
  }
}

/** A recognizer backed by tesseract.js; one worker per language, started on first use. */
export function tesseractRecognizer(): TextRecognizer {
  const workers = new Map<string, Promise<TesseractWorker>>();
  const workerFor = (language: string) => {
    const code = tesseractLanguage(language);
    let worker = workers.get(code);
    if (worker === undefined) {
      worker = (async () => {
        const langPath = languagePath(code);
        let module: TesseractModule;
        try {
          // a variable name: tradforge does not depend on tesseract.js unless pictures are read
          const name = "tesseract.js";
          const loaded = (await import(name)) as { default?: TesseractModule } & Partial<TesseractModule>;
          module = (loaded.createWorker !== undefined ? loaded : loaded.default) as TesseractModule;
        } catch {
          throw new RecognizerUnavailableError(
            `reading the text of pictures needs tesseract.js: npm install tesseract.js @tesseract.js-data/${code}`,
          );
        }
        return module.createWorker(code, 1, { langPath, gzip: true, cacheMethod: "none" });
      })();
      workers.set(code, worker);
    }
    return worker;
  };
  return {
    async recognize(picture, language) {
      const worker = await workerFor(language);
      const read = async (raster: Raster, mode: string): Promise<PictureParagraph[]> => {
        const scale = recognitionScale(raster);
        const image = scale > 1 ? enlarge(raster, scale) : raster;
        await worker.setParameters({ tessedit_pageseg_mode: mode });
        const { data } = await worker.recognize(png(image), {}, { blocks: true, text: false });
        const box = (value: TesseractBox) => scaledBox(value, image.width / raster.width);
        return (data.blocks ?? []).flatMap((block) =>
          block.paragraphs.map((paragraph) => ({
            box: box(paragraph.bbox),
            lines: paragraph.lines.map((line) => ({
              box: box(line.bbox),
              words: line.words.map((word) => ({ text: word.text, confidence: word.confidence, box: box(word.bbox) })),
            })),
          })),
        );
      };
      // sparse text first: the labels of a diagram, the boxes of a flowchart, a banner (as one block, the lines of
      // boxes side by side are joined, and read worse)
      const first = await read(picture, SPARSE_TEXT);
      const found = first.flatMap((paragraph) =>
        paragraph.lines.flatMap((line) => line.words.filter((word) => word.confidence >= ERASED_CONFIDENCE)),
      );
      const rest = withoutText(
        picture,
        found.map((word) => word.box),
        ruleLength(found),
      );
      const second = keepWords(
        await read(rest, SINGLE_BLOCK),
        (word) => word.confidence >= SECOND_CONFIDENCE && !besideRead(word, found),
      );
      return [...first, ...second];
    },
    async close() {
      const started = [...workers.values()];
      workers.clear();
      await Promise.allSettled(started.map(async (worker) => (await worker).terminate()));
    },
  };
}
