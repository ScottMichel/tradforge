/**
 * The objects of the PDF syntax (ISO 32000-1, section 7.3) and a lexer shared by the file parser and the content
 * stream interpreter. Strings and names are kept as bytes (Latin-1 strings for names): a PDF string has no encoding
 * of its own, the font or the context gives it one.
 */

export class PdfName {
  constructor(readonly name: string) {}
}

/** An indirect reference: "12 0 R". */
export class PdfRef {
  constructor(
    readonly num: number,
    readonly gen: number,
  ) {}
}

export class PdfString {
  constructor(
    readonly bytes: Uint8Array,
    /** Written as <hex> in the source: written back the same way. */
    readonly hex = false,
  ) {}
}

export class PdfStream {
  constructor(
    readonly dict: PdfDict,
    /** The data as stored in the file, still encoded by its filters. */
    readonly raw: Uint8Array,
  ) {}
}

/** Keys without their slash. A Map keeps the order of the source, so that a rewritten object stays recognisable. */
export type PdfDict = Map<string, PdfObject>;

export type PdfObject = null | boolean | number | PdfName | PdfString | PdfRef | PdfDict | PdfStream | PdfObject[];

export type Token =
  | { readonly kind: "number"; readonly value: number }
  | { readonly kind: "name"; readonly value: string }
  | { readonly kind: "string"; readonly value: PdfString }
  /** Anything else made of regular characters: true, obj, R, the operators of a content stream (Tj, BT...). */
  | { readonly kind: "keyword"; readonly value: string }
  | { readonly kind: "[" | "]" | "<<" | ">>" | "{" | "}" | "eof" };

export class PdfSyntaxError extends Error {
  constructor(message: string, offset: number) {
    super(`${message} (at byte ${offset})`);
    this.name = "PdfSyntaxError";
  }
}

enum Char {
  Tab = 9,
  LineFeed = 10,
  FormFeed = 12,
  Return = 13,
  Space = 32,
  Percent = 37,
  OpenParen = 40,
  CloseParen = 41,
  Plus = 43,
  Minus = 45,
  Dot = 46,
  Slash = 47,
  Zero = 48,
  Nine = 57,
  Less = 60,
  Greater = 62,
  OpenBracket = 91,
  Backslash = 92,
  CloseBracket = 93,
  OpenBrace = 123,
  CloseBrace = 125,
  Hash = 35,
}

export function isWhite(code: number | undefined): boolean {
  return (
    code === Char.Space ||
    code === Char.LineFeed ||
    code === Char.Return ||
    code === Char.Tab ||
    code === Char.FormFeed ||
    code === 0
  );
}

function isDelimiter(code: number | undefined): boolean {
  return (
    code === Char.OpenParen ||
    code === Char.CloseParen ||
    code === Char.Less ||
    code === Char.Greater ||
    code === Char.OpenBracket ||
    code === Char.CloseBracket ||
    code === Char.OpenBrace ||
    code === Char.CloseBrace ||
    code === Char.Slash ||
    code === Char.Percent
  );
}

function isRegular(code: number | undefined): code is number {
  return code !== undefined && !isWhite(code) && !isDelimiter(code);
}

function hexValue(code: number): number {
  if (code >= 48 && code <= 57) return code - 48;
  if (code >= 65 && code <= 70) return code - 55;
  if (code >= 97 && code <= 102) return code - 87;
  return -1;
}

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

/** Reads the tokens of PDF bytes, from a position the caller may move (the file parser jumps to offsets). */
export class Lexer {
  pos: number;

  constructor(
    readonly bytes: Uint8Array,
    start = 0,
    readonly end = bytes.length,
  ) {
    this.pos = start;
  }

  skipWhite(): void {
    const { bytes } = this;
    while (this.pos < this.end) {
      const code = bytes[this.pos];
      if (isWhite(code)) {
        this.pos++;
      } else if (code === Char.Percent) {
        while (this.pos < this.end && bytes[this.pos] !== Char.LineFeed && bytes[this.pos] !== Char.Return) this.pos++;
      } else {
        return;
      }
    }
  }

  next(): Token {
    this.skipWhite();
    const { bytes } = this;
    if (this.pos >= this.end) return { kind: "eof" };
    const code = bytes[this.pos] as number;
    switch (code) {
      case Char.OpenBracket:
        this.pos++;
        return { kind: "[" };
      case Char.CloseBracket:
        this.pos++;
        return { kind: "]" };
      case Char.OpenBrace:
        this.pos++;
        return { kind: "{" };
      case Char.CloseBrace:
        this.pos++;
        return { kind: "}" };
      case Char.Less:
        if (bytes[this.pos + 1] === Char.Less) {
          this.pos += 2;
          return { kind: "<<" };
        }
        return { kind: "string", value: this.hexString() };
      case Char.Greater:
        if (bytes[this.pos + 1] === Char.Greater) {
          this.pos += 2;
          return { kind: ">>" };
        }
        throw new PdfSyntaxError("unexpected '>'", this.pos);
      case Char.OpenParen:
        return { kind: "string", value: this.literalString() };
      case Char.Slash:
        return { kind: "name", value: this.name() };
      case Char.CloseParen:
        throw new PdfSyntaxError("unexpected ')'", this.pos);
    }
    const start = this.pos;
    while (this.pos < this.end && isRegular(bytes[this.pos])) this.pos++;
    if (this.pos === start) {
      this.pos++; // a stray byte: skip it rather than loop forever
      return this.next();
    }
    let word = "";
    for (let index = start; index < this.pos; index++) word += String.fromCharCode(bytes[index] as number);
    const first = code;
    if (
      (first >= Char.Zero && first <= Char.Nine) ||
      first === Char.Plus ||
      first === Char.Minus ||
      first === Char.Dot
    ) {
      if (NUMBER.test(word)) return { kind: "number", value: Number(word) };
      // "--1" or "1.2.3", written by some broken producers: read the leading number
      const leading = /^[+-]*(\d*\.?\d*)/.exec(word)?.[1] ?? "";
      const value = Number(leading);
      if (leading !== "" && leading !== "." && Number.isFinite(value)) {
        return { kind: "number", value: word.replace(/^\++/, "").startsWith("-") ? -value : value };
      }
    }
    return { kind: "keyword", value: word };
  }

  private name(): string {
    const { bytes } = this;
    this.pos++; // the slash
    let name = "";
    while (this.pos < this.end && isRegular(bytes[this.pos])) {
      const code = bytes[this.pos] as number;
      if (code === Char.Hash && this.pos + 2 < this.end) {
        const high = hexValue(bytes[this.pos + 1] as number);
        const low = hexValue(bytes[this.pos + 2] as number);
        if (high >= 0 && low >= 0) {
          name += String.fromCharCode(high * 16 + low);
          this.pos += 3;
          continue;
        }
      }
      name += String.fromCharCode(code);
      this.pos++;
    }
    return name;
  }

  private hexString(): PdfString {
    const { bytes } = this;
    this.pos++; // <
    const digits: number[] = [];
    while (this.pos < this.end && bytes[this.pos] !== Char.Greater) {
      const value = hexValue(bytes[this.pos] as number);
      if (value >= 0) digits.push(value);
      this.pos++;
    }
    this.pos++; // >
    if (digits.length % 2 === 1) digits.push(0);
    const out = new Uint8Array(digits.length / 2);
    for (let index = 0; index < out.length; index++) {
      out[index] = (digits[index * 2] as number) * 16 + (digits[index * 2 + 1] as number);
    }
    return new PdfString(out, true);
  }

  private literalString(): PdfString {
    const { bytes } = this;
    this.pos++; // (
    const out: number[] = [];
    let depth = 1;
    while (this.pos < this.end) {
      const code = bytes[this.pos++] as number;
      if (code === Char.OpenParen) {
        depth++;
      } else if (code === Char.CloseParen) {
        if (--depth === 0) break;
      } else if (code === Char.Return) {
        // a raw end of line, whatever its form, is a line feed
        if (bytes[this.pos] === Char.LineFeed) this.pos++;
        out.push(Char.LineFeed);
        continue;
      } else if (code === Char.Backslash) {
        const escaped = bytes[this.pos++];
        switch (escaped) {
          case 110: // n
            out.push(10);
            break;
          case 114: // r
            out.push(13);
            break;
          case 116: // t
            out.push(9);
            break;
          case 98: // b
            out.push(8);
            break;
          case 102: // f
            out.push(12);
            break;
          case Char.Return: // a line continuation
            if (bytes[this.pos] === Char.LineFeed) this.pos++;
            break;
          case Char.LineFeed:
            break;
          case undefined:
            break;
          default:
            if (escaped >= 48 && escaped <= 55) {
              let value = escaped - 48;
              for (let digits = 1; digits < 3; digits++) {
                const next = bytes[this.pos];
                if (next === undefined || next < 48 || next > 55) break;
                value = value * 8 + next - 48;
                this.pos++;
              }
              out.push(value & 0xff);
            } else {
              out.push(escaped); // \( \) \\ and any other character stand for themselves
            }
        }
        continue;
      }
      out.push(code);
    }
    return new PdfString(Uint8Array.from(out));
  }
}

export interface ParseOptions {
  /** Read "stream ... endstream" after a dictionary (indirect objects of a file; never in a content stream). */
  readonly streams?: boolean;
  /** The value of an indirect /Length. */
  readonly length?: (ref: PdfRef) => number | undefined;
}

/** Reads one object at the position of the lexer. "1 0 R" becomes a reference. */
export function parseObject(lexer: Lexer, options: ParseOptions = {}): PdfObject {
  return parseToken(lexer, lexer.next(), options);
}

/** Reads the object that starts with a token already read (the content stream interpreter reads operators). */
export function parseToken(lexer: Lexer, token: Token, options: ParseOptions = {}): PdfObject {
  switch (token.kind) {
    case "number": {
      // "12 0 R": look ahead two tokens, and step back if it is not a reference
      const saved = lexer.pos;
      const second = lexer.next();
      if (second.kind === "number" && Number.isInteger(token.value) && Number.isInteger(second.value)) {
        const third = lexer.next();
        if (third.kind === "keyword" && third.value === "R") return new PdfRef(token.value, second.value);
      }
      lexer.pos = saved;
      return token.value;
    }
    case "name":
      return new PdfName(token.value);
    case "string":
      return token.value;
    case "keyword":
      if (token.value === "true") return true;
      if (token.value === "false") return false;
      return null; // null, and any stray keyword read where a value was expected
    case "[": {
      const items: PdfObject[] = [];
      for (let next = lexer.next(); next.kind !== "]" && next.kind !== "eof"; next = lexer.next()) {
        items.push(parseToken(lexer, next, options));
      }
      return items;
    }
    case "<<": {
      const dict: PdfDict = new Map();
      for (let next = lexer.next(); next.kind !== ">>" && next.kind !== "eof"; next = lexer.next()) {
        if (next.kind !== "name") continue; // a broken key: skip it
        const value = lexer.next();
        if (value.kind === ">>") {
          dict.set(next.value, null);
          break;
        }
        dict.set(next.value, parseToken(lexer, value, options));
      }
      return options.streams === true ? streamAfter(lexer, dict, options) : dict;
    }
    default:
      return null;
  }
}

const ENDSTREAM = [101, 110, 100, 115, 116, 114, 101, 97, 109]; // "endstream"

function matchesAt(bytes: Uint8Array, offset: number, word: readonly number[]): boolean {
  for (let index = 0; index < word.length; index++) {
    if (bytes[offset + index] !== word[index]) return false;
  }
  return true;
}

function streamAfter(lexer: Lexer, dict: PdfDict, options: ParseOptions): PdfDict | PdfStream {
  const saved = lexer.pos;
  const next = lexer.next();
  if (next.kind !== "keyword" || next.value !== "stream") {
    lexer.pos = saved;
    return dict;
  }
  const { bytes } = lexer;
  let start = lexer.pos;
  if (bytes[start] === Char.Return) start++;
  if (bytes[start] === Char.LineFeed) start++;

  const declared = dict.get("Length");
  const length =
    typeof declared === "number" ? declared : declared instanceof PdfRef ? options.length?.(declared) : undefined;
  if (length !== undefined && length >= 0 && start + length <= lexer.end) {
    let after = start + length;
    while (after < lexer.end && isWhite(bytes[after])) after++;
    if (matchesAt(bytes, after, ENDSTREAM)) {
      lexer.pos = after + ENDSTREAM.length;
      return new PdfStream(dict, bytes.subarray(start, start + length));
    }
  }
  // a wrong or unknown length: the data ends before "endstream" and its end of line
  let end = start;
  while (end < lexer.end && !matchesAt(bytes, end, ENDSTREAM)) end++;
  lexer.pos = Math.min(end + ENDSTREAM.length, lexer.end);
  if (bytes[end - 1] === Char.LineFeed) end--;
  if (bytes[end - 1] === Char.Return) end--;
  return new PdfStream(dict, bytes.subarray(start, Math.max(start, end)));
}

/** Writes a number the way PDF reads it: no exponent, at most 5 decimals. */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  if (Number.isInteger(value)) return Math.abs(value) >= 1e21 ? BigInt(value).toString() : String(value);
  const fixed = value.toFixed(5).replace(/\.?0+$/, "");
  return fixed === "-0" ? "0" : fixed;
}

function nameText(name: string): string {
  let out = "/";
  for (const char of name) {
    const code = char.charCodeAt(0);
    out +=
      code < 0x21 || code > 0x7e || code === Char.Hash || isDelimiter(code)
        ? `#${code.toString(16).padStart(2, "0").toUpperCase()}`
        : char;
  }
  return out;
}

function stringText(value: PdfString): string {
  let out = "";
  if (value.hex) {
    for (const byte of value.bytes) out += byte.toString(16).padStart(2, "0");
    return `<${out}>`;
  }
  for (const byte of value.bytes) {
    if (byte === Char.OpenParen || byte === Char.CloseParen || byte === Char.Backslash) {
      out += `\\${String.fromCharCode(byte)}`;
    } else if (byte === Char.Return) {
      out += "\\r";
    } else if (byte === Char.LineFeed) {
      out += "\\n";
    } else {
      out += String.fromCharCode(byte);
    }
  }
  return `(${out})`;
}

/** Bytes from a Latin-1 string (PDF syntax is bytes; names and operators are ASCII). */
export function latin1Bytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index++) out[index] = text.charCodeAt(index) & 0xff;
  return out;
}

function objectText(value: PdfObject, chunks: (string | Uint8Array)[]): void {
  if (value === null) {
    chunks.push("null");
  } else if (typeof value === "boolean") {
    chunks.push(String(value));
  } else if (typeof value === "number") {
    chunks.push(formatNumber(value));
  } else if (value instanceof PdfName) {
    chunks.push(nameText(value.name));
  } else if (value instanceof PdfRef) {
    chunks.push(`${value.num} ${value.gen} R`);
  } else if (value instanceof PdfString) {
    chunks.push(stringText(value));
  } else if (Array.isArray(value)) {
    chunks.push("[");
    value.forEach((item, index) => {
      if (index > 0) chunks.push(" ");
      objectText(item, chunks);
    });
    chunks.push("]");
  } else if (value instanceof PdfStream) {
    const dict: PdfDict = new Map(value.dict);
    dict.delete("Length");
    dict.set("Length", value.raw.length);
    objectText(dict, chunks);
    chunks.push("\nstream\n", value.raw, "\nendstream");
  } else {
    chunks.push("<<");
    let first = true;
    for (const [key, item] of value) {
      if (!first) chunks.push(" ");
      first = false;
      chunks.push(`${nameText(key)} `);
      objectText(item, chunks);
    }
    chunks.push(">>");
  }
}

export function concatBytes(chunks: readonly (string | Uint8Array)[]): Uint8Array {
  const parts = chunks.map((chunk) => (typeof chunk === "string" ? latin1Bytes(chunk) : chunk));
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

/** The bytes of an object, as written in a file or a content stream. */
export function serialize(value: PdfObject): Uint8Array {
  const chunks: (string | Uint8Array)[] = [];
  objectText(value, chunks);
  return concatBytes(chunks);
}

/** The text of an object (no stream data inside): for content stream operands. */
export function serializeText(value: PdfObject): string {
  const chunks: (string | Uint8Array)[] = [];
  objectText(value, chunks);
  return chunks.map((chunk) => (typeof chunk === "string" ? chunk : String.fromCharCode(...chunk))).join("");
}
