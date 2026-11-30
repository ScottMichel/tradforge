import { createHash } from "node:crypto";
import type { Raster } from "../../../core/pictures.js";
import type { PdfDocument, PdfPage } from "./document.js";
import { PdfName, type PdfObject, PdfRef, PdfStream, PdfString } from "./objects.js";

/**
 * The pictures of a PDF, as pixels: the image XObjects the pages draw, decoded when tradforge can (8-bit gray, RGB,
 * ICC-based and indexed colours, compressed with Flate or not). JPEG and JPEG 2000 pictures are left out.
 */

export interface PdfImage {
  readonly ref: PdfRef;
  readonly stream: PdfStream;
  /** 0-based index of the first page that draws it. */
  readonly page: number;
}

export interface DecodedImage extends PdfImage {
  readonly raster: Raster;
  /** Fingerprint of the pixels: the same picture in two documents is read once. */
  readonly hash: string;
}

/** The image XObjects drawn by the pages, each once, in the order they first appear. */
export function pageImages(document: PdfDocument, pages: readonly PdfPage[]): PdfImage[] {
  const seen = new Set<number>();
  const images: PdfImage[] = [];
  const visit = (resources: PdfObject | undefined, page: number, depth: number) => {
    const xobjects = document.dict(document.dict(resources)?.get("XObject"));
    for (const value of xobjects?.values() ?? []) {
      if (!(value instanceof PdfRef) || seen.has(value.num)) continue;
      const stream = document.resolve(value);
      if (!(stream instanceof PdfStream)) continue;
      const subtype = document.name(stream.dict.get("Subtype"));
      seen.add(value.num);
      if (subtype === "Image") images.push({ ref: value, stream, page });
      else if (subtype === "Form" && depth < 8) visit(stream.dict.get("Resources"), page, depth + 1);
    }
  };
  for (const page of pages) visit(page.resources, page.index, 0);
  return images;
}

interface ColorSpace {
  readonly channels: 1 | 3;
  /** For an indexed colour space: the colour of each index. */
  readonly palette?: { readonly base: 1 | 3; readonly table: Uint8Array };
}

function colorSpace(document: PdfDocument, value: PdfObject | undefined): ColorSpace | undefined {
  const resolved = document.resolve(value);
  if (resolved instanceof PdfName) {
    if (resolved.name === "DeviceGray" || resolved.name === "G" || resolved.name === "CalGray") return { channels: 1 };
    if (resolved.name === "DeviceRGB" || resolved.name === "RGB" || resolved.name === "CalRGB") return { channels: 3 };
    return undefined;
  }
  if (!Array.isArray(resolved)) return undefined;
  const family = document.name(resolved[0]);
  if (family === "ICCBased") {
    const profile = document.resolve(resolved[1]);
    const components = profile instanceof PdfStream ? document.number(profile.dict.get("N")) : undefined;
    return components === 1 ? { channels: 1 } : components === 3 ? { channels: 3 } : undefined;
  }
  if (family === "CalRGB") return { channels: 3 };
  if (family === "CalGray") return { channels: 1 };
  if (family === "Indexed" || family === "I") {
    const base = colorSpace(document, resolved[1]);
    const lookup = document.resolve(resolved[3]);
    const table =
      lookup instanceof PdfString ? lookup.bytes : lookup instanceof PdfStream ? document.decode(lookup) : undefined;
    if (base === undefined || base.palette !== undefined || table === undefined) return undefined;
    return { channels: 1, palette: { base: base.channels, table } };
  }
  return undefined;
}

/** The pixels of a picture, or undefined when tradforge cannot decode it. */
export function decodeImage(document: PdfDocument, stream: PdfStream): Raster | undefined {
  const { dict } = stream;
  const width = document.number(dict.get("Width") ?? dict.get("W"));
  const height = document.number(dict.get("Height") ?? dict.get("H"));
  const bits = document.number(dict.get("BitsPerComponent") ?? dict.get("BPC"));
  if (width === undefined || height === undefined || width <= 0 || height <= 0 || width * height > 25_000_000)
    return undefined;
  // masks, other depths and remapped values (/Decode) are left as they are
  if (dict.get("ImageMask") === true || bits !== 8 || dict.has("Decode") || dict.has("Mask")) return undefined;
  const space = colorSpace(document, dict.get("ColorSpace") ?? dict.get("CS"));
  if (space === undefined) return undefined;
  let data: Uint8Array;
  try {
    data = document.decode(stream);
  } catch {
    return undefined; // JPEG, JPEG 2000 or a damaged stream
  }
  const count = width * height;
  if (data.length < count * space.channels) return undefined;
  if (space.palette === undefined) {
    return { width, height, channels: space.channels, pixels: data.subarray(0, count * space.channels) };
  }
  const { base, table } = space.palette;
  const pixels = new Uint8Array(count * base);
  for (let index = 0; index < count; index++) {
    const entry = (data[index] as number) * base;
    for (let channel = 0; channel < base; channel++) pixels[index * base + channel] = table[entry + channel] ?? 0;
  }
  return { width, height, channels: base, pixels };
}

export function rasterHash(raster: Raster): string {
  return createHash("sha256")
    .update(`${raster.width}x${raster.height}x${raster.channels}:`)
    .update(raster.pixels)
    .digest("hex");
}

/** The pictures of a PDF that tradforge can read, with their fingerprint. */
export function decodedImages(document: PdfDocument, pages: readonly PdfPage[]): DecodedImage[] {
  return pageImages(document, pages).flatMap((image) => {
    const raster = decodeImage(document, image.stream);
    return raster === undefined ? [] : [{ ...image, raster, hash: rasterHash(raster) }];
  });
}
