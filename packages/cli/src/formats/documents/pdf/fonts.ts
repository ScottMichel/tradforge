import { type CMap, parseCMap, splitCodes } from "./cmap.js";
import type { PdfDocument } from "./document.js";
import { glyphUnicode } from "./glyph-names.js";
import { type PdfDict, PdfName, type PdfObject, PdfRef, PdfStream } from "./objects.js";

/**
 * The fonts of a page, as far as reading text needs them: how a string splits into character codes, the text of
 * each code and its width. Simple fonts (Type1, TrueType, Type3) take one byte per code; composite fonts (Type0)
 * follow their encoding CMap, usually Identity-H (two bytes).
 */

export interface Glyph {
  readonly code: number;
  /** Byte offset and length of the code inside the string. */
  readonly start: number;
  readonly length: number;
  /** The text of the glyph ("fi" for a ligature), U+FFFD when the font does not say. */
  readonly unicode: string;
  /** Horizontal displacement in text space units for a font size of 1. */
  readonly width: number;
  /** A single-byte code 32: word spacing (Tw) applies to it. */
  readonly wordSpace: boolean;
}

export interface FontInfo {
  /** BaseFont without the subset tag: "SegoeUI-Bold" for "BCDFEE+SegoeUI-Bold". */
  readonly name: string;
  /** The family, without style: "SegoeUI". */
  readonly family: string;
  readonly bold: boolean;
  readonly italic: boolean;
  /** Ascent and descent for a font size of 1 (descent is negative). */
  readonly ascent: number;
  readonly descent: number;
  /** Written vertically (Identity-V): tradforge leaves its text alone. */
  readonly vertical: boolean;
}

export interface PdfFont extends FontInfo {
  readonly decode: (bytes: Uint8Array) => Glyph[];
}

const UNKNOWN = "\u{fffd}";

const STANDARD_HIGH: Record<number, string> = {
  161: "exclamdown",
  162: "cent",
  163: "sterling",
  164: "fraction",
  165: "yen",
  166: "florin",
  167: "section",
  168: "currency",
  169: "quotesingle",
  170: "quotedblleft",
  171: "guillemotleft",
  172: "guilsinglleft",
  173: "guilsinglright",
  174: "fi",
  175: "fl",
  177: "endash",
  178: "dagger",
  179: "daggerdbl",
  180: "periodcentered",
  182: "paragraph",
  183: "bullet",
  184: "quotesinglbase",
  185: "quotedblbase",
  186: "quotedblright",
  187: "guillemotright",
  188: "ellipsis",
  189: "perthousand",
  191: "questiondown",
  193: "grave",
  194: "acute",
  195: "circumflex",
  196: "tilde",
  197: "macron",
  198: "breve",
  199: "dotaccent",
  200: "dieresis",
  202: "ring",
  203: "cedilla",
  205: "hungarumlaut",
  206: "ogonek",
  207: "caron",
  208: "emdash",
  225: "AE",
  227: "ordfeminine",
  232: "Lslash",
  233: "Oslash",
  234: "OE",
  235: "ordmasculine",
  241: "ae",
  245: "dotlessi",
  248: "lslash",
  249: "oslash",
  250: "oe",
  251: "germandbls",
};

let tables: Record<string, string[]> | undefined;

/** The 256 characters of the base encodings PDF defines. */
function baseEncoding(name: string): string[] {
  tables ??= (() => {
    const decode = (label: string) => {
      const decoder = new TextDecoder(label);
      return Array.from({ length: 256 }, (_, code) => (code < 32 ? "" : decoder.decode(Uint8Array.of(code))));
    };
    const winAnsi = decode("windows-1252");
    // WinAnsiEncoding draws a bullet for the codes Windows leaves undefined
    for (const code of [0x81, 0x8d, 0x8f, 0x90, 0x9d]) winAnsi[code] = "•";
    const standard = Array.from({ length: 256 }, (_, code) => {
      if (code >= 32 && code < 127) return code === 0x27 ? "’" : code === 0x60 ? "‘" : String.fromCharCode(code);
      const glyph = STANDARD_HIGH[code];
      return glyph === undefined ? "" : (glyphUnicode(glyph) ?? "");
    });
    return { WinAnsiEncoding: winAnsi, MacRomanEncoding: decode("macintosh"), StandardEncoding: standard };
  })();
  return [...(tables[name] ?? tables.StandardEncoding ?? [])];
}

const SUBSET = /^[A-Z]{6}\+/;
const BOLD = /bold|black|heavy|semibold|demi/i;
const ITALIC = /italic|oblique|slanted|kursiv/i;

/** Style words at the end of a name written with spaces ("Nimbus Sans Bold Italic"). */
const STYLE_WORDS =
  /(?:\s+(?:bold|italic|oblique|regular|light|medium|semibold|demibold|black|heavy|condensed|narrow|book|thin))+$/i;

export function fontNames(baseFont: string): { name: string; family: string } {
  const name = baseFont.replace(SUBSET, "");
  // "Arial-BoldMT", "Arial,Bold"; else "Nimbus Sans Bold", where the style follows the family after a space
  const family = /[-,]/.test(name) ? (name.split(/[-,]/)[0] ?? name) : name.replace(STYLE_WORDS, "") || name;
  return { name, family };
}

function numberArray(document: PdfDocument, value: PdfObject | undefined): number[] {
  return (document.array(value) ?? []).map((item) => document.number(item) ?? 0);
}

function toUnicodeOf(document: PdfDocument, dict: PdfDict): CMap | undefined {
  const stream = document.resolve(dict.get("ToUnicode"));
  if (!(stream instanceof PdfStream)) return undefined;
  try {
    return parseCMap(document.decode(stream));
  } catch {
    return undefined;
  }
}

interface Metrics {
  readonly ascent: number;
  readonly descent: number;
  readonly flags: number;
  readonly weight: number | undefined;
  readonly missingWidth: number;
}

function metricsOf(document: PdfDocument, descriptor: PdfDict | undefined): Metrics {
  const ascent = document.number(descriptor?.get("Ascent"));
  const descent = document.number(descriptor?.get("Descent"));
  return {
    ascent: ascent !== undefined && ascent > 0 ? ascent / 1000 : 0.9,
    descent: descent !== undefined && descent < 0 ? descent / 1000 : -0.25,
    flags: document.number(descriptor?.get("Flags")) ?? 0,
    weight: document.number(descriptor?.get("FontWeight")),
    missingWidth: (document.number(descriptor?.get("MissingWidth")) ?? 0) / 1000,
  };
}

function info(baseFont: string, metrics: Metrics, vertical: boolean): FontInfo {
  const { name, family } = fontNames(baseFont);
  const style = name.slice(family.length);
  return {
    name,
    family,
    bold: BOLD.test(style) || (metrics.weight ?? 0) >= 600 || (metrics.flags & (1 << 18)) !== 0,
    italic: ITALIC.test(style) || (metrics.flags & (1 << 6)) !== 0,
    ascent: metrics.ascent,
    descent: metrics.descent,
    vertical,
  };
}

function simpleFont(document: PdfDocument, dict: PdfDict, subtype: string): PdfFont {
  const baseFont = document.name(dict.get("BaseFont")) ?? "Unknown";
  const descriptor = document.dict(dict.get("FontDescriptor"));
  const metrics = metricsOf(document, descriptor);
  const toUnicode = toUnicodeOf(document, dict);

  // the encoding: a base encoding, then /Differences
  const encodingValue = document.resolve(dict.get("Encoding"));
  const symbolic = (metrics.flags & 4) !== 0 && (metrics.flags & 32) === 0;
  let base: string;
  if (encodingValue instanceof PdfName) base = encodingValue.name;
  else if (encodingValue instanceof Map) base = document.name(encodingValue.get("BaseEncoding")) ?? "";
  else base = "";
  if (base === "") base = subtype === "TrueType" ? "WinAnsiEncoding" : "StandardEncoding";
  const encoding = baseEncoding(base);
  if (symbolic && !(encodingValue instanceof PdfName) && subtype === "TrueType") {
    // a symbolic TrueType font draws its codes as they are (Wingdings, Symbol)
    for (let code = 0; code < 256; code++) encoding[code] = String.fromCharCode(0xf000 + code);
  }
  if (encodingValue instanceof Map) {
    let code = 0;
    for (const item of document.array(encodingValue.get("Differences")) ?? []) {
      const value = document.resolve(item);
      if (typeof value === "number") code = value;
      else if (value instanceof PdfName) encoding[code++] = glyphUnicode(value.name) ?? UNKNOWN;
    }
  }

  // widths: /Widths from FirstChar, a Type3 font scaled by its FontMatrix
  const first = document.number(dict.get("FirstChar")) ?? 0;
  const widths = numberArray(document, dict.get("Widths"));
  const matrix = numberArray(document, dict.get("FontMatrix"));
  const scale = subtype === "Type3" ? (matrix[0] ?? 0.001) : 0.001;
  const fallback = metrics.missingWidth > 0 ? metrics.missingWidth : widths.length > 0 ? 0 : 0.5;

  return {
    ...info(baseFont, metrics, false),
    decode(bytes) {
      const glyphs: Glyph[] = [];
      for (let index = 0; index < bytes.length; index++) {
        const code = bytes[index] as number;
        const width = widths[code - first];
        glyphs.push({
          code,
          start: index,
          length: 1,
          unicode: toUnicode?.unicode.get(code) ?? (encoding[code] || UNKNOWN),
          width: width !== undefined ? width * scale : fallback,
          wordSpace: code === 32,
        });
      }
      return glyphs;
    },
  };
}

function compositeFont(document: PdfDocument, dict: PdfDict): PdfFont {
  const baseFont = document.name(dict.get("BaseFont")) ?? "Unknown";
  const descendant = document.dict(document.array(dict.get("DescendantFonts"))?.[0]);
  const descriptor = document.dict(descendant?.get("FontDescriptor"));
  const metrics = metricsOf(document, descriptor);
  const toUnicode = toUnicodeOf(document, dict);

  const encodingValue = document.resolve(dict.get("Encoding"));
  const encodingName = encodingValue instanceof PdfName ? encodingValue.name : "";
  const identity = encodingName.startsWith("Identity");
  const vertical = encodingName.endsWith("-V");
  let encoding: CMap | undefined;
  if (encodingValue instanceof PdfStream) {
    try {
      encoding = parseCMap(document.decode(encodingValue));
    } catch {
      encoding = undefined;
    }
  }
  const ranges = encoding?.ranges ?? (identity ? [{ low: 0, high: 0xffff, bytes: 2 }] : (toUnicode?.ranges ?? []));

  // widths: /W [first [w1 w2 ...]] or [first last w], /DW otherwise
  const defaultWidth = (document.number(descendant?.get("DW")) ?? 1000) / 1000;
  const widths = new Map<number, number>();
  const list = (document.array(descendant?.get("W")) ?? []).map((item) => document.resolve(item));
  for (let index = 0; index < list.length; ) {
    const start = list[index];
    const next = list[index + 1];
    if (typeof start !== "number") break;
    if (Array.isArray(next)) {
      next.forEach((width, offset) => {
        const value = document.number(width);
        if (value !== undefined) widths.set(start + offset, value / 1000);
      });
      index += 2;
    } else {
      const last = next;
      const width = list[index + 2];
      if (typeof last !== "number" || typeof width !== "number") break;
      for (let cid = start; cid <= last && cid - start < 0x10000; cid++) widths.set(cid, width / 1000);
      index += 3;
    }
  }

  return {
    ...info(baseFont, metrics, vertical),
    decode(bytes) {
      return splitCodes(bytes, ranges, 2).map(({ code, start, length }) => {
        const cid = identity ? code : (encoding?.cids.get(code) ?? code);
        return {
          code,
          start,
          length,
          unicode: toUnicode?.unicode.get(code) ?? UNKNOWN,
          width: widths.get(cid) ?? defaultWidth,
          wordSpace: length === 1 && code === 32,
        };
      });
    },
  };
}

/** Reads a font dictionary. Fonts are cached by object, as many pages share them. */
export class FontCache {
  private readonly byRef = new Map<number, PdfFont>();

  constructor(private readonly document: PdfDocument) {}

  font(value: PdfObject | undefined): PdfFont | undefined {
    if (value instanceof PdfRef) {
      const cached = this.byRef.get(value.num);
      if (cached !== undefined) return cached;
    }
    const dict = this.document.dict(value);
    if (dict === undefined) return undefined;
    const subtype = this.document.name(dict.get("Subtype")) ?? "Type1";
    const font = subtype === "Type0" ? compositeFont(this.document, dict) : simpleFont(this.document, dict, subtype);
    if (value instanceof PdfRef) this.byRef.set(value.num, font);
    return font;
  }
}
