import { Lexer, PdfString } from "./objects.js";

/**
 * A CMap as PDF embeds them: a ToUnicode CMap (character codes to text) or the encoding of a composite font
 * (character codes to CIDs). Only what PDF files use is read: code space ranges, bfchar/bfrange, cidchar/cidrange.
 */
export interface CMap {
  /** Code space ranges: how many bytes a code takes, from its first byte. */
  readonly ranges: readonly { readonly low: number; readonly high: number; readonly bytes: number }[];
  readonly unicode: ReadonlyMap<number, string>;
  readonly cids: ReadonlyMap<number, number>;
}

function codeOf(bytes: Uint8Array): number {
  let value = 0;
  for (const byte of bytes) value = value * 256 + byte;
  return value;
}

function utf16(bytes: Uint8Array): string {
  let out = "";
  for (let index = 0; index + 1 < bytes.length; index += 2) {
    out += String.fromCharCode(((bytes[index] as number) << 8) | (bytes[index + 1] as number));
  }
  if (bytes.length % 2 === 1) out += String.fromCharCode(bytes[bytes.length - 1] as number);
  return out;
}

/** The text one more than a text: for bfrange "<0041> <0043> <0061>", the last unit is incremented. */
function shifted(bytes: Uint8Array, offset: number): string {
  const copy = Uint8Array.from(bytes);
  let carry = offset;
  for (let index = copy.length - 1; index >= 0 && carry > 0; index--) {
    const sum = (copy[index] as number) + carry;
    copy[index] = sum & 0xff;
    carry = sum >> 8;
  }
  return utf16(copy);
}

export function parseCMap(data: Uint8Array): CMap {
  const ranges: { low: number; high: number; bytes: number }[] = [];
  const unicode = new Map<number, string>();
  const cids = new Map<number, number>();
  const lexer = new Lexer(data);
  const strings: PdfString[] = [];
  const values: (PdfString | number | PdfString[])[] = [];
  let section = "";
  for (let token = lexer.next(); token.kind !== "eof"; token = lexer.next()) {
    if (token.kind === "keyword") {
      if (token.value.startsWith("begin")) {
        section = token.value;
        values.length = 0;
      } else if (token.value.startsWith("end")) {
        section = "";
      }
      continue;
    }
    if (section === "") continue;
    if (token.kind === "[") {
      strings.length = 0;
      for (let next = lexer.next(); next.kind !== "]" && next.kind !== "eof"; next = lexer.next()) {
        if (next.kind === "string") strings.push(next.value);
      }
      values.push([...strings]);
    } else if (token.kind === "string") {
      values.push(token.value);
    } else if (token.kind === "number") {
      values.push(token.value);
    } else {
      continue;
    }

    if (section === "begincodespacerange" && values.length === 2) {
      const [low, high] = values as [PdfString, PdfString];
      if (low instanceof PdfString && high instanceof PdfString) {
        ranges.push({ low: codeOf(low.bytes), high: codeOf(high.bytes), bytes: low.bytes.length });
      }
      values.length = 0;
    } else if ((section === "beginbfchar" || section === "begincidchar") && values.length === 2) {
      const [source, target] = values;
      if (source instanceof PdfString) {
        if (target instanceof PdfString) unicode.set(codeOf(source.bytes), utf16(target.bytes));
        else if (typeof target === "number") cids.set(codeOf(source.bytes), target);
      }
      values.length = 0;
    } else if ((section === "beginbfrange" || section === "begincidrange") && values.length === 3) {
      const [low, high, target] = values;
      if (low instanceof PdfString && high instanceof PdfString) {
        const first = codeOf(low.bytes);
        const last = Math.min(codeOf(high.bytes), first + 0xffff);
        for (let code = first; code <= last; code++) {
          if (typeof target === "number") cids.set(code, target + code - first);
          else if (target instanceof PdfString) unicode.set(code, shifted(target.bytes, code - first));
          else if (Array.isArray(target) && target[code - first] !== undefined) {
            unicode.set(code, utf16((target[code - first] as PdfString).bytes));
          }
        }
      }
      values.length = 0;
    }
  }
  return { ranges, unicode, cids };
}

/** Splits a string into codes, following the code space ranges (two bytes when there are none). */
export function splitCodes(
  bytes: Uint8Array,
  ranges: CMap["ranges"],
  fallbackBytes: number,
): { readonly code: number; readonly start: number; readonly length: number }[] {
  const codes: { code: number; start: number; length: number }[] = [];
  let index = 0;
  while (index < bytes.length) {
    let length = 0;
    for (let size = 1; size <= 4 && length === 0; size++) {
      if (index + size > bytes.length) break;
      const code = codeOf(bytes.subarray(index, index + size));
      if (ranges.some((range) => range.bytes === size && code >= range.low && code <= range.high)) length = size;
    }
    if (length === 0) length = Math.min(fallbackBytes, bytes.length - index);
    codes.push({ code: codeOf(bytes.subarray(index, index + length)), start: index, length });
    index += length;
  }
  return codes;
}
