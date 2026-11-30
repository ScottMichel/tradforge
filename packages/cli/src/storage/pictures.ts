import { mkdir } from "node:fs/promises";
import path from "node:path";
import { isObject } from "../core/json.js";
import type { PictureParagraph, PictureText, PictureTexts, PixelBox } from "../core/pictures.js";
import { writeFileAtomic } from "./atomic.js";
import { readFileIfExists } from "./read.js";

/**
 * What the text recognizer found in the pictures of the project, kept in the work directory: reading a picture
 * takes time, and a picture is read once, whatever the number of documents or runs. Pictures are keyed by the
 * fingerprint of their pixels; a box is written [x0, y0, x1, y1] to keep the file small.
 */

const PICTURES_FILE = "pictures.json";
/**
 * Changed when pictures are read differently (2: enlarged before recognition; 3: read as sparse text; 4: read a second
 * time without the words found and the lines of the drawing): older files are read again.
 */
const VERSION = 4;

export class PicturesFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PicturesFileError";
  }
}

export function picturesFilePath(workDir: string): string {
  return path.join(workDir, PICTURES_FILE);
}

type BoxData = [number, number, number, number];

const boxData = (box: PixelBox): BoxData => [box.x0, box.y0, box.x1, box.y1];

function boxOf(value: unknown): PixelBox | undefined {
  if (!Array.isArray(value) || value.length !== 4 || !value.every((item) => typeof item === "number")) return undefined;
  const [x0, y0, x1, y1] = value as BoxData;
  return { x0, y0, x1, y1 };
}

function parseParagraphs(value: unknown): PictureParagraph[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const paragraphs: PictureParagraph[] = [];
  for (const paragraph of value) {
    if (!isObject(paragraph) || !Array.isArray(paragraph.lines)) return undefined;
    const box = boxOf(paragraph.box);
    if (box === undefined) return undefined;
    const lines = [];
    for (const line of paragraph.lines) {
      if (!isObject(line) || !Array.isArray(line.words)) return undefined;
      const lineBox = boxOf(line.box);
      if (lineBox === undefined) return undefined;
      const words = [];
      for (const word of line.words) {
        if (!Array.isArray(word) || typeof word[0] !== "string" || typeof word[1] !== "number") return undefined;
        const wordBox = boxOf(word[2]);
        if (wordBox === undefined) return undefined;
        words.push({ text: word[0], confidence: word[1], box: wordBox });
      }
      lines.push({ words, box: lineBox });
    }
    paragraphs.push({ lines, box });
  }
  return paragraphs;
}

/** The pictures read so far, which can be added to and saved. */
export class PictureStore {
  constructor(
    private readonly file: string,
    private readonly pictures: Map<string, PictureText>,
  ) {}

  get size(): number {
    return this.pictures.size;
  }

  has(hash: string): boolean {
    return this.pictures.has(hash);
  }

  set(hash: string, text: PictureText): void {
    this.pictures.set(hash, text);
  }

  /** The lookup readers and writers receive. */
  readonly lookup: PictureTexts = (hash) => this.pictures.get(hash);

  async save(): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true });
    const pictures: Record<string, unknown> = {};
    for (const hash of [...this.pictures.keys()].sort()) {
      const text = this.pictures.get(hash) as PictureText;
      pictures[hash] = {
        width: text.width,
        height: text.height,
        paragraphs: text.paragraphs.map((paragraph) => ({
          box: boxData(paragraph.box),
          lines: paragraph.lines.map((line) => ({
            box: boxData(line.box),
            words: line.words.map((word) => [word.text, Math.round(word.confidence), boxData(word.box)]),
          })),
        })),
      };
    }
    await writeFileAtomic(this.file, `${JSON.stringify({ version: VERSION, pictures })}\n`);
  }
}

/** Loads the pictures read in a work directory (none when the file does not exist yet). */
export async function loadPictures(workDir: string): Promise<PictureStore> {
  const file = picturesFilePath(workDir);
  const content = await readFileIfExists(file);
  const pictures = new Map<string, PictureText>();
  if (content !== undefined) {
    let data: unknown;
    try {
      data = JSON.parse(content);
    } catch {
      throw new PicturesFileError(`${file}: not valid JSON; delete it to read the pictures again`);
    }
    if (!isObject(data) || !isObject(data.pictures) || typeof data.version !== "number") {
      throw new PicturesFileError(`${file}: unknown format; delete it to read the pictures again`);
    }
    // pictures read by an older version of tradforge are read again
    if (data.version !== VERSION) return new PictureStore(file, pictures);
    for (const [hash, value] of Object.entries(data.pictures)) {
      const paragraphs = isObject(value) ? parseParagraphs(value.paragraphs) : undefined;
      if (
        !isObject(value) ||
        paragraphs === undefined ||
        typeof value.width !== "number" ||
        typeof value.height !== "number"
      ) {
        throw new PicturesFileError(
          `${file}: the picture ${hash} is damaged; delete the file to read the pictures again`,
        );
      }
      pictures.set(hash, { width: value.width, height: value.height, paragraphs });
    }
  }
  return new PictureStore(file, pictures);
}
