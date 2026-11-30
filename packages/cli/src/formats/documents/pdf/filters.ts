import { constants, inflateSync } from "node:zlib";
import { PdfName, type PdfObject } from "./objects.js";

/**
 * The stream filters tradforge decodes: those of text, fonts and the file structure. Pictures (DCT, JPX, CCITT,
 * JBIG2) are never decoded: their bytes are copied as they are.
 */

export class PdfFilterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfFilterError";
  }
}

type Params = ReadonlyMap<string, PdfObject> | undefined;

function numberParam(params: Params, key: string, fallback: number): number {
  const value = params?.get(key);
  return typeof value === "number" ? value : fallback;
}

function inflate(data: Uint8Array): Uint8Array {
  try {
    return inflateSync(data);
  } catch {
    // a truncated or slightly damaged stream: keep what can be read, as PDF viewers do
    try {
      return inflateSync(data, { finishFlush: constants.Z_SYNC_FLUSH });
    } catch {
      throw new PdfFilterError("a compressed stream cannot be read");
    }
  }
}

/** PNG and TIFF predictors (used by cross-reference streams and some images). */
function unpredict(data: Uint8Array, params: Params): Uint8Array {
  const predictor = numberParam(params, "Predictor", 1);
  if (predictor < 2) return data;
  const colors = numberParam(params, "Colors", 1);
  const bits = numberParam(params, "BitsPerComponent", 8);
  const columns = numberParam(params, "Columns", 1);
  const pixelBytes = Math.max(1, Math.ceil((colors * bits) / 8));
  const rowBytes = Math.ceil((colors * bits * columns) / 8);

  if (predictor === 2) {
    if (bits !== 8) return data;
    const out = Uint8Array.from(data);
    for (let row = 0; row + rowBytes <= out.length; row += rowBytes) {
      for (let index = pixelBytes; index < rowBytes; index++) {
        out[row + index] = ((out[row + index] as number) + (out[row + index - pixelBytes] as number)) & 0xff;
      }
    }
    return out;
  }

  const rows = Math.floor(data.length / (rowBytes + 1));
  const out = new Uint8Array(rows * rowBytes);
  let previous = new Uint8Array(rowBytes);
  for (let row = 0; row < rows; row++) {
    const type = data[row * (rowBytes + 1)];
    const line = data.subarray(row * (rowBytes + 1) + 1, (row + 1) * (rowBytes + 1));
    const current = new Uint8Array(rowBytes);
    for (let index = 0; index < rowBytes; index++) {
      const raw = line[index] as number;
      const left = index >= pixelBytes ? (current[index - pixelBytes] as number) : 0;
      const up = previous[index] as number;
      const upLeft = index >= pixelBytes ? (previous[index - pixelBytes] as number) : 0;
      let value: number;
      switch (type) {
        case 1:
          value = raw + left;
          break;
        case 2:
          value = raw + up;
          break;
        case 3:
          value = raw + Math.floor((left + up) / 2);
          break;
        case 4: {
          const estimate = left + up - upLeft;
          const toLeft = Math.abs(estimate - left);
          const toUp = Math.abs(estimate - up);
          const toUpLeft = Math.abs(estimate - upLeft);
          value = raw + (toLeft <= toUp && toLeft <= toUpLeft ? left : toUp <= toUpLeft ? up : upLeft);
          break;
        }
        default:
          value = raw;
      }
      current[index] = value & 0xff;
    }
    out.set(current, row * rowBytes);
    previous = current;
  }
  return out;
}

function asciiHex(data: Uint8Array): Uint8Array {
  const digits: number[] = [];
  for (const code of data) {
    if (code === 62) break; // >
    const value = Number.parseInt(String.fromCharCode(code), 16);
    if (!Number.isNaN(value)) digits.push(value);
  }
  if (digits.length % 2 === 1) digits.push(0);
  const out = new Uint8Array(digits.length / 2);
  for (let index = 0; index < out.length; index++) {
    out[index] = (digits[2 * index] as number) * 16 + (digits[2 * index + 1] as number);
  }
  return out;
}

function ascii85(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let group: number[] = [];
  const flush = (count: number) => {
    let value = 0;
    for (let index = 0; index < 5; index++) value = value * 85 + (group[index] ?? 84);
    for (let index = 0; index < count - 1; index++) out.push((value >>> (24 - 8 * index)) & 0xff);
  };
  for (let index = 0; index < data.length; index++) {
    const code = data[index] as number;
    if (code === 126) break; // ~>
    if (code === 122 && group.length === 0) {
      out.push(0, 0, 0, 0); // z
      continue;
    }
    if (code < 33 || code > 117) continue;
    group.push(code - 33);
    if (group.length === 5) {
      flush(5);
      group = [];
    }
  }
  if (group.length > 1) flush(group.length);
  return Uint8Array.from(out);
}

function lzw(data: Uint8Array, params: Params): Uint8Array {
  const early = numberParam(params, "EarlyChange", 1);
  const out: number[] = [];
  let table: number[][] = [];
  const reset = () => {
    table = [];
    for (let code = 0; code < 256; code++) table.push([code]);
    table.push([], []); // 256 clear, 257 end
  };
  reset();
  let width = 9;
  let buffer = 0;
  let bits = 0;
  let previous: number[] | undefined;
  for (const byte of data) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= width) {
      const code = (buffer >>> (bits - width)) & ((1 << width) - 1);
      bits -= width;
      if (code === 256) {
        reset();
        width = 9;
        previous = undefined;
        continue;
      }
      if (code === 257) return Uint8Array.from(out);
      let entry = table[code];
      if (entry === undefined && previous !== undefined) entry = [...previous, previous[0] as number];
      if (entry === undefined) return Uint8Array.from(out);
      out.push(...entry);
      if (previous !== undefined) table.push([...previous, entry[0] as number]);
      previous = entry;
      if (table.length + early >= 1 << width && width < 12) width++;
    }
  }
  return Uint8Array.from(out);
}

function runLength(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let index = 0; index < data.length; ) {
    const length = data[index++] as number;
    if (length === 128) break;
    if (length < 128) {
      for (let count = 0; count <= length; count++) out.push(data[index++] ?? 0);
    } else {
      const value = data[index++] ?? 0;
      for (let count = 0; count < 257 - length; count++) out.push(value);
    }
  }
  return Uint8Array.from(out);
}

const SHORT_NAMES: Record<string, string> = {
  Fl: "FlateDecode",
  AHx: "ASCIIHexDecode",
  A85: "ASCII85Decode",
  LZW: "LZWDecode",
  RL: "RunLengthDecode",
};

/** Applies the filters of a stream, in order. */
export function decodeFilters(data: Uint8Array, filter: PdfObject, parms: PdfObject): Uint8Array {
  const filters = Array.isArray(filter) ? filter : filter === null || filter === undefined ? [] : [filter];
  const params = Array.isArray(parms) ? parms : [parms];
  let out = data;
  filters.forEach((item, index) => {
    if (!(item instanceof PdfName)) return;
    const name = SHORT_NAMES[item.name] ?? item.name;
    const param = params[index];
    const map = param instanceof Map ? param : undefined;
    switch (name) {
      case "FlateDecode":
        out = unpredict(inflate(out), map);
        break;
      case "LZWDecode":
        out = unpredict(lzw(out, map), map);
        break;
      case "ASCIIHexDecode":
        out = asciiHex(out);
        break;
      case "ASCII85Decode":
        out = ascii85(out);
        break;
      case "RunLengthDecode":
        out = runLength(out);
        break;
      default:
        throw new PdfFilterError(`the ${name} filter is not supported`);
    }
  });
  return out;
}
