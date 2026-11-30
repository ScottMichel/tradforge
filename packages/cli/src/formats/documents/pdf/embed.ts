import { deflateSync } from "node:zlib";
import type { FontRequest, FontSource } from "../../../core/writer.js";
import { TrueTypeFont } from "../../shared/fonts/truetype.js";
import type { FontInfo } from "./fonts.js";
import { latin1Bytes, type PdfDict, PdfName, type PdfObject, type PdfRef, PdfStream, PdfString } from "./objects.js";

/**
 * The fonts translated text is drawn with. Each style of the document asks for its own font (the same family, the
 * same weight, found among the installed fonts); a character that font lacks is drawn with the first fallback that
 * has it. Fonts are embedded as subsets (Type0, CIDFontType2, Identity-H), with a ToUnicode map so that the
 * translated text can be searched and copied.
 */

/** Tried in order when the document's font is not installed, or lacks a character. */
const FALLBACKS: readonly string[] = [
  "Arial",
  "Segoe UI",
  "Liberation Sans",
  "DejaVu Sans",
  "Noto Sans",
  "Helvetica",
  "Segoe UI Symbol",
  "Cambria Math",
  "Noto Sans Symbols",
  "Noto Sans CJK JP",
  "Microsoft YaHei",
  "MS Gothic",
  "Malgun Gothic",
];

export interface DrawFont {
  /** Name of the font in the content streams of the translated pages: /TF1. */
  readonly resource: string;
  readonly font: TrueTypeFont;
  /** Glyphs drawn with it, and their text, for the subset and the ToUnicode map. */
  readonly used: Map<number, string>;
}

export class FontSet {
  private readonly byFile = new Map<Uint8Array, Map<number, DrawFont | null>>();
  private readonly chains = new Map<string, DrawFont[]>();
  readonly fonts: DrawFont[] = [];
  /** Fonts of the document that were not found, replaced by a fallback. */
  readonly missing = new Set<string>();

  constructor(private readonly source: FontSource) {}

  private load(request: FontRequest): DrawFont | undefined {
    const file = this.source.find(request);
    if (file === undefined) return undefined;
    let byIndex = this.byFile.get(file.bytes);
    if (byIndex === undefined) {
      byIndex = new Map();
      this.byFile.set(file.bytes, byIndex);
    }
    const cached = byIndex.get(file.index);
    if (cached !== undefined) return cached ?? undefined;
    let draw: DrawFont | null = null;
    try {
      const font = new TrueTypeFont(file.bytes, file.index);
      if (font.embeddable && font.outlines === "truetype") {
        draw = { resource: `TrF${this.fonts.length + 1}`, font, used: new Map() };
        this.fonts.push(draw);
      }
    } catch {
      draw = null; // a damaged font file: try the next one
    }
    byIndex.set(file.index, draw);
    return draw ?? undefined;
  }

  /** The fonts to draw a style with: its own font first, then the fallbacks of the same weight and slant. */
  chain(style: FontInfo): DrawFont[] {
    const key = `${style.name}|${style.bold}|${style.italic}`;
    const cached = this.chains.get(key);
    if (cached !== undefined) return cached;
    const chain: DrawFont[] = [];
    const own = this.load({ postScriptName: style.name, family: style.family, bold: style.bold, italic: style.italic });
    if (own !== undefined) chain.push(own);
    else this.missing.add(style.name);
    for (const family of FALLBACKS) {
      const fallback = this.load({
        postScriptName: family.replace(/\s/g, ""),
        family,
        bold: style.bold,
        italic: style.italic,
      });
      if (fallback !== undefined && !chain.includes(fallback)) chain.push(fallback);
    }
    this.chains.set(key, chain);
    return chain;
  }
}

/** The font and glyph that draw a character: the first font of the chain that has it, else .notdef of the first. */
export function glyphFor(
  chain: readonly DrawFont[],
  codePoint: number,
): { readonly font: DrawFont; readonly glyph: number } | undefined {
  for (const font of chain) {
    const glyph = font.font.glyph(codePoint);
    if (glyph !== 0) return { font, glyph };
  }
  const first = chain[0];
  return first === undefined ? undefined : { font: first, glyph: 0 };
}

/** Width of a glyph for a font size of 1. */
export function glyphWidth(font: DrawFont, glyph: number): number {
  return font.font.advance(glyph) / font.font.unitsPerEm;
}

function subsetTag(font: DrawFont): string {
  let hash = 0x811c9dc5;
  const feed = `${font.font.names.postScriptName}:${[...font.used.keys()].sort((a, b) => a - b).join(",")}`;
  for (let index = 0; index < feed.length; index++) {
    hash ^= feed.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  let tag = "";
  for (let index = 0; index < 6; index++) {
    tag += String.fromCharCode(65 + (hash % 26));
    hash = Math.floor(hash / 26) + index * 7919;
  }
  return tag;
}

function hex(value: number, digits: number): string {
  return value.toString(16).toUpperCase().padStart(digits, "0");
}

function utf16Hex(text: string): string {
  let out = "";
  for (let index = 0; index < text.length; index++) out += hex(text.charCodeAt(index), 4);
  return out;
}

function toUnicodeCMap(used: ReadonlyMap<number, string>): string {
  const entries = [...used.entries()].filter(([glyph]) => glyph !== 0).sort((a, b) => a[0] - b[0]);
  const chunks: string[] = [];
  for (let at = 0; at < entries.length; at += 100) {
    const chunk = entries.slice(at, at + 100);
    chunks.push(
      `${chunk.length} beginbfchar\n${chunk.map(([glyph, text]) => `<${hex(glyph, 4)}> <${utf16Hex(text)}>`).join("\n")}\nendbfchar`,
    );
  }
  return [
    "/CIDInit /ProcSet findresource begin",
    "12 dict begin",
    "begincmap",
    "/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def",
    "/CMapName /Adobe-Identity-UCS def",
    "/CMapType 2 def",
    "1 begincodespacerange",
    "<0000> <FFFF>",
    "endcodespacerange",
    ...chunks,
    "endcmap",
    "CMapName currentdict /CMap defineresource pop",
    "end",
    "end",
  ].join("\n");
}

function compressed(data: Uint8Array, extra: [string, PdfObject][] = []): PdfStream {
  return new PdfStream(
    new Map<string, PdfObject>([...extra, ["Filter", new PdfName("FlateDecode")]]),
    deflateSync(data),
  );
}

/** The objects of an embedded font: the font dictionary goes at `ref`; the others get numbers from `allocate`. */
export function fontObjects(draw: DrawFont, ref: PdfRef, allocate: () => PdfRef): Map<PdfRef, PdfObject> {
  const { font, used } = draw;
  const scale = 1000 / font.unitsPerEm;
  const name = `${subsetTag(draw)}+${font.names.postScriptName || draw.resource}`;
  const objects = new Map<PdfRef, PdfObject>();

  const fileRef = allocate();
  const program = font.subset(used.keys());
  objects.set(fileRef, compressed(program, [["Length1", program.length]]));

  const descriptorRef = allocate();
  const flags = 32 | (font.italic ? 64 : 0) | (font.fixedPitch ? 1 : 0);
  const descriptor: PdfDict = new Map<string, PdfObject>([
    ["Type", new PdfName("FontDescriptor")],
    ["FontName", new PdfName(name)],
    ["Flags", flags],
    ["FontBBox", font.bbox.map((value) => Math.round(value * scale))],
    ["ItalicAngle", font.italicAngle],
    ["Ascent", Math.round(font.ascent * scale)],
    ["Descent", Math.round(font.descent * scale)],
    ["CapHeight", Math.round(font.capHeight * scale)],
    ["StemV", font.bold ? 120 : 80],
    ["FontFile2", fileRef],
  ]);
  objects.set(descriptorRef, descriptor);

  // widths of the glyphs used, by runs of consecutive glyphs: [first [w1 w2 ...] ...]
  const glyphs = [...used.keys()].sort((a, b) => a - b);
  const widths: PdfObject[] = [];
  for (let at = 0; at < glyphs.length; ) {
    const first = glyphs[at] as number;
    const run: number[] = [];
    while (at < glyphs.length && glyphs[at] === first + run.length) {
      run.push(Math.round(font.advance(glyphs[at] as number) * scale));
      at++;
    }
    widths.push(first, run);
  }

  const cidRef = allocate();
  objects.set(
    cidRef,
    new Map<string, PdfObject>([
      ["Type", new PdfName("Font")],
      ["Subtype", new PdfName("CIDFontType2")],
      ["BaseFont", new PdfName(name)],
      [
        "CIDSystemInfo",
        new Map<string, PdfObject>([
          ["Registry", new PdfString(latin1Bytes("Adobe"))],
          ["Ordering", new PdfString(latin1Bytes("Identity"))],
          ["Supplement", 0],
        ]),
      ],
      ["FontDescriptor", descriptorRef],
      ["DW", Math.round(font.advance(0) * scale)],
      ["W", widths],
      ["CIDToGIDMap", new PdfName("Identity")],
    ]),
  );

  const toUnicodeRef = allocate();
  objects.set(toUnicodeRef, compressed(latin1Bytes(toUnicodeCMap(used))));

  objects.set(
    ref,
    new Map<string, PdfObject>([
      ["Type", new PdfName("Font")],
      ["Subtype", new PdfName("Type0")],
      ["BaseFont", new PdfName(name)],
      ["Encoding", new PdfName("Identity-H")],
      ["DescendantFonts", [cidRef]],
      ["ToUnicode", toUnicodeRef],
    ]),
  );
  return objects;
}
