import { readFile } from "node:fs/promises";
import path from "node:path";
import type { TradforgeConfig } from "../../core/config.js";
import type { PictureFile, PictureTexts, TextRecognizer } from "../../core/pictures.js";
import { tesseractRecognizer } from "../../recognizers/tesseract.js";
import { loadPictures, type PictureStore } from "../../storage/pictures.js";
import { formatFor } from "../registry.js";
import { listProjectFiles } from "./project.js";

/**
 * Reads the text of the pictures of the sources that ask for it ("images": true), before their texts are extracted.
 * Each picture is read once and kept in the work directory: a run that is stopped resumes where it was.
 */

export interface PictureProgress {
  readonly done: number;
  readonly total: number;
}

export interface ReadPicturesOptions {
  /** tesseract.js by default. */
  readonly recognizer?: TextRecognizer;
  readonly onProgress?: (progress: PictureProgress) => void;
  readonly signal?: AbortSignal;
}

/** Saved every this many pictures. */
const SAVE_EVERY = 20;

export function readsPictures(config: Pick<TradforgeConfig, "sources">): boolean {
  return config.sources.some((source) => source.images && formatFor(source.format).pictures !== undefined);
}

/** Reads the pictures not read yet; returns how many were read now. */
export async function readProjectPictures(
  root: string,
  config: TradforgeConfig,
  options: ReadPicturesOptions = {},
): Promise<{ readonly read: number; readonly store: PictureStore }> {
  const store = await loadPictures(path.join(root, config.workDir));
  if (!readsPictures(config)) return { read: 0, store };

  const pending = new Map<string, PictureFile>();
  for (const { source, file } of await listProjectFiles(root, config)) {
    const pictures = formatFor(source.format).pictures;
    if (!source.images || pictures === undefined) continue;
    for (const picture of pictures(file, await readFile(path.join(root, file)))) {
      if (!store.has(picture.hash)) pending.set(picture.hash, picture);
    }
  }
  if (pending.size === 0) return { read: 0, store };

  const recognizer = options.recognizer ?? tesseractRecognizer();
  let read = 0;
  try {
    for (const [hash, { raster }] of pending) {
      if (options.signal?.aborted === true) break;
      const paragraphs = await recognizer.recognize(raster, config.sourceLanguage);
      store.set(hash, { width: raster.width, height: raster.height, paragraphs });
      read++;
      options.onProgress?.({ done: read, total: pending.size });
      if (read % SAVE_EVERY === 0) await store.save();
    }
  } finally {
    await store.save();
    if (options.recognizer === undefined) await recognizer.close();
  }
  return { read, store };
}

/** The text of the pictures read so far, for readers and writers; undefined when no source asks for it. */
export async function projectPictures(root: string, config: TradforgeConfig): Promise<PictureTexts | undefined> {
  if (!readsPictures(config)) return undefined;
  return (await loadPictures(path.join(root, config.workDir))).lookup;
}
