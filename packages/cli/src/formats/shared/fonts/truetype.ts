/**
 * A TrueType / OpenType font file, read as far as embedding it in a PDF needs: names, metrics, character map,
 * widths, and a subset of its glyphs. Collections (.ttc) are read font by font. Fonts with PostScript outlines (CFF)
 * are read for their names and metrics but cannot be subset.
 */

export class FontFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FontFileError";
  }
}

interface Table {
  readonly offset: number;
  readonly length: number;
}

export interface FontNames {
  readonly postScriptName: string;
  /** Typographic family ("Segoe UI"), and the subfamily ("Bold Italic"). */
  readonly family: string;
  readonly subfamily: string;
}

const tag = (view: DataView, offset: number) =>
  String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );

/** The offsets of the fonts of a file: one for a .ttf or .otf, several for a collection. */
export function fontOffsets(bytes: Uint8Array): number[] {
  if (bytes.length < 12) throw new FontFileError("not a font file");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (tag(view, 0) === "ttcf") {
    const count = view.getUint32(8);
    return Array.from({ length: Math.min(count, 256) }, (_, index) => view.getUint32(12 + 4 * index));
  }
  return [0];
}

function readTables(view: DataView, offset: number): Map<string, Table> {
  const count = view.getUint16(offset + 4);
  const tables = new Map<string, Table>();
  for (let index = 0; index < count; index++) {
    const record = offset + 12 + 16 * index;
    tables.set(tag(view, record), { offset: view.getUint32(record + 8), length: view.getUint32(record + 12) });
  }
  return tables;
}

function decodeName(view: DataView, start: number, length: number, platform: number): string {
  let out = "";
  if (platform === 3 || platform === 0) {
    for (let index = 0; index + 1 < length; index += 2) out += String.fromCharCode(view.getUint16(start + index));
  } else {
    for (let index = 0; index < length; index++) out += String.fromCharCode(view.getUint8(start + index));
  }
  return out;
}

function readNames(view: DataView, table: Table | undefined): FontNames {
  const found = new Map<number, string>();
  if (table !== undefined) {
    const count = view.getUint16(table.offset + 2);
    const storage = table.offset + view.getUint16(table.offset + 4);
    for (let index = 0; index < count; index++) {
      const record = table.offset + 6 + 12 * index;
      const platform = view.getUint16(record);
      const language = view.getUint16(record + 4);
      const id = view.getUint16(record + 6);
      const length = view.getUint16(record + 8);
      const start = storage + view.getUint16(record + 10);
      if (![1, 2, 6, 16, 17].includes(id)) continue;
      // English names first: Windows US English, then Macintosh English, then anything
      const english = (platform === 3 && language === 0x409) || (platform === 1 && language === 0);
      if (found.has(id) && !english) continue;
      if (start + length > view.byteLength) continue;
      found.set(id, decodeName(view, start, length, platform));
    }
  }
  return {
    postScriptName: (found.get(6) ?? "").replace(/[^\x21-\x7e]/g, ""),
    family: found.get(16) ?? found.get(1) ?? "",
    subfamily: found.get(17) ?? found.get(2) ?? "",
  };
}

/** Only the names: enough to index the fonts installed on a computer without reading them whole. */
export function readFontNames(bytes: Uint8Array): FontNames[] {
  return readFontNamesFrom((offset, length) => bytes.subarray(offset, offset + length));
}

/**
 * The names of the fonts of a file, reading only the bytes it needs (the header, the table directories, the name
 * tables): indexing the hundreds of fonts of a computer reads a few kilobytes of each.
 */
export function readFontNamesFrom(read: (offset: number, length: number) => Uint8Array): FontNames[] {
  const view = (offset: number, length: number) => {
    const bytes = read(offset, length);
    if (bytes.length < length) throw new FontFileError("truncated font file");
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  };
  const header = view(0, 12);
  const offsets =
    tag(header, 0) === "ttcf"
      ? (() => {
          const count = Math.min(header.getUint32(8), 256);
          const list = view(12, 4 * count);
          return Array.from({ length: count }, (_, index) => list.getUint32(4 * index));
        })()
      : [0];
  return offsets.map((offset) => {
    const count = view(offset + 4, 2).getUint16(0);
    const directory = view(offset, 12 + 16 * count);
    const table = readTables(directory, 0).get("name");
    if (table === undefined) return readNames(directory, undefined);
    const names = view(table.offset, table.length);
    return readNames(names, { offset: 0, length: table.length });
  });
}

export class TrueTypeFont {
  readonly names: FontNames;
  readonly unitsPerEm: number;
  /** In font units. */
  readonly ascent: number;
  readonly descent: number;
  readonly lineGap: number;
  readonly capHeight: number;
  readonly bbox: readonly [number, number, number, number];
  readonly italicAngle: number;
  readonly fixedPitch: boolean;
  readonly bold: boolean;
  readonly italic: boolean;
  /** The font allows embedding in documents (OS/2 fsType: not "restricted license"). */
  readonly embeddable: boolean;
  /** TrueType outlines: the font can be subset. */
  readonly outlines: "truetype" | "cff";
  readonly numGlyphs: number;
  private readonly view: DataView;
  private readonly tables: Map<string, Table>;
  private readonly advances: Uint16Array;
  private readonly cmap = new Map<number, number>();

  constructor(
    readonly bytes: Uint8Array,
    /** Which font of a collection. */
    index = 0,
  ) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const offsets = fontOffsets(bytes);
    const offset = offsets[index];
    if (offset === undefined) throw new FontFileError(`the collection has no font ${index}`);
    this.tables = readTables(this.view, offset);
    const view = this.view;
    const head = this.required("head");
    const hhea = this.required("hhea");
    const maxp = this.required("maxp");
    this.outlines = this.tables.has("glyf") ? "truetype" : "cff";
    this.names = readNames(view, this.tables.get("name"));
    this.unitsPerEm = view.getUint16(head.offset + 18) || 1000;
    this.bbox = [
      view.getInt16(head.offset + 36),
      view.getInt16(head.offset + 38),
      view.getInt16(head.offset + 40),
      view.getInt16(head.offset + 42),
    ];
    const macStyle = view.getUint16(head.offset + 44);
    this.numGlyphs = view.getUint16(maxp.offset + 4);

    let ascent = view.getInt16(hhea.offset + 4);
    let descent = view.getInt16(hhea.offset + 6);
    let lineGap = view.getInt16(hhea.offset + 8);
    let capHeight = Math.round(ascent * 0.7);
    let weight = 400;
    let selection = 0;
    let fsType = 0;
    const os2 = this.tables.get("OS/2");
    if (os2 !== undefined && os2.length >= 78) {
      fsType = view.getUint16(os2.offset + 8);
      weight = view.getUint16(os2.offset + 4);
      selection = view.getUint16(os2.offset + 62);
      // Word and Windows lay lines out with the "win" metrics: use them when they are there
      const winAscent = view.getUint16(os2.offset + 74);
      const winDescent = view.getUint16(os2.offset + 76);
      if (winAscent > 0) {
        ascent = winAscent;
        descent = -winDescent;
        lineGap = Math.max(0, view.getInt16(hhea.offset + 8));
      }
      if (os2.length >= 90 && view.getUint16(os2.offset) >= 2) capHeight = view.getInt16(os2.offset + 88) || capHeight;
    }
    this.ascent = ascent;
    this.descent = descent;
    this.lineGap = lineGap;
    this.capHeight = capHeight;
    this.bold = weight >= 600 || (macStyle & 1) !== 0 || (selection & 0x20) !== 0;
    this.italic = (macStyle & 2) !== 0 || (selection & 1) !== 0;
    // bit 1 alone: restricted license embedding
    this.embeddable = (fsType & 0x000f) !== 0x0002;

    const post = this.tables.get("post");
    this.italicAngle = post !== undefined ? view.getInt32(post.offset + 4) / 65536 : 0;
    this.fixedPitch = post !== undefined && view.getUint32(post.offset + 12) !== 0;

    const hmtx = this.required("hmtx");
    const metrics = Math.max(1, view.getUint16(hhea.offset + 34));
    this.advances = new Uint16Array(this.numGlyphs);
    let last = 0;
    for (let glyph = 0; glyph < this.numGlyphs; glyph++) {
      if (glyph < metrics && hmtx.offset + 4 * glyph + 2 <= view.byteLength)
        last = view.getUint16(hmtx.offset + 4 * glyph);
      this.advances[glyph] = last;
    }
    this.readCmap();
  }

  private required(name: string): Table {
    const table = this.tables.get(name);
    if (table === undefined) throw new FontFileError(`the font has no ${name} table`);
    return table;
  }

  private readCmap(): void {
    const table = this.tables.get("cmap");
    if (table === undefined) return;
    const view = this.view;
    const count = view.getUint16(table.offset + 2);
    const candidates: { score: number; offset: number }[] = [];
    for (let index = 0; index < count; index++) {
      const record = table.offset + 4 + 8 * index;
      const platform = view.getUint16(record);
      const encoding = view.getUint16(record + 2);
      const offset = table.offset + view.getUint32(record + 4);
      const format = view.getUint16(offset);
      const score =
        platform === 3 && encoding === 10 && format === 12
          ? 4
          : platform === 0 && format === 12
            ? 3
            : platform === 3 && encoding === 1 && format === 4
              ? 2
              : platform === 0 && format === 4
                ? 1
                : platform === 3 && encoding === 0 && format === 4
                  ? 0.5
                  : -1;
      if (score >= 0) candidates.push({ score, offset });
    }
    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (best === undefined) return;
    const format = view.getUint16(best.offset);
    const symbol = best.score === 0.5;
    if (format === 4) {
      const segments = view.getUint16(best.offset + 6) / 2;
      const ends = best.offset + 14;
      const starts = ends + 2 * segments + 2;
      const deltas = starts + 2 * segments;
      const rangeOffsets = deltas + 2 * segments;
      for (let segment = 0; segment < segments; segment++) {
        const end = view.getUint16(ends + 2 * segment);
        const start = view.getUint16(starts + 2 * segment);
        const delta = view.getInt16(deltas + 2 * segment);
        const rangeOffset = view.getUint16(rangeOffsets + 2 * segment);
        for (let code = start; code <= end && code !== 0xffff; code++) {
          let glyph: number;
          if (rangeOffset === 0) {
            glyph = (code + delta) & 0xffff;
          } else {
            const at = rangeOffsets + 2 * segment + rangeOffset + 2 * (code - start);
            if (at + 2 > view.byteLength) continue;
            glyph = view.getUint16(at);
            if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
          }
          if (glyph === 0) continue;
          this.cmap.set(code, glyph);
          // a symbol font maps U+F020-U+F0FF: its characters are also reached by their Latin-1 code
          if (symbol && code >= 0xf000 && code <= 0xf0ff && !this.cmap.has(code - 0xf000))
            this.cmap.set(code - 0xf000, glyph);
        }
      }
    } else if (format === 12) {
      const groups = view.getUint32(best.offset + 12);
      for (let group = 0; group < groups; group++) {
        const record = best.offset + 16 + 12 * group;
        const start = view.getUint32(record);
        const end = view.getUint32(record + 4);
        const first = view.getUint32(record + 8);
        for (let code = start; code <= end && code - start < 0x30000; code++) this.cmap.set(code, first + code - start);
      }
    }
  }

  /** The glyph of a character, 0 (.notdef) when the font does not have it. */
  glyph(codePoint: number): number {
    return this.cmap.get(codePoint) ?? 0;
  }

  /** Advance width of a glyph in font units. */
  advance(glyph: number): number {
    return this.advances[glyph] ?? 0;
  }

  /**
   * A copy of the font with only the given glyphs drawn (and the glyphs they are made of): glyph numbers do not
   * change, so a PDF can address them directly (CIDToGIDMap /Identity). Only the tables a PDF reader uses are kept.
   */
  subset(glyphs: Iterable<number>): Uint8Array {
    if (this.outlines !== "truetype") throw new FontFileError("only TrueType outlines can be subset");
    const view = this.view;
    const head = this.required("head");
    const loca = this.required("loca");
    const glyf = this.required("glyf");
    const longOffsets = view.getInt16(head.offset + 50) === 1;
    const glyphRange = (glyph: number): [number, number] => {
      if (glyph >= this.numGlyphs) return [0, 0];
      if (longOffsets) return [view.getUint32(loca.offset + 4 * glyph), view.getUint32(loca.offset + 4 * glyph + 4)];
      return [view.getUint16(loca.offset + 2 * glyph) * 2, view.getUint16(loca.offset + 2 * glyph + 2) * 2];
    };

    // the glyphs to keep, with the components of composite glyphs
    const keep = new Set<number>([0]);
    const pending = [...glyphs];
    while (pending.length > 0) {
      const glyph = pending.pop() as number;
      if (keep.has(glyph) && glyph !== 0) continue;
      keep.add(glyph);
      const [start, end] = glyphRange(glyph);
      if (end - start < 10 || view.getInt16(glyf.offset + start) >= 0) continue; // simple glyph
      let at = glyf.offset + start + 10;
      for (let guard = 0; guard < 64; guard++) {
        const flags = view.getUint16(at);
        const component = view.getUint16(at + 2);
        if (!keep.has(component)) pending.push(component);
        at += 4 + (flags & 1 ? 4 : 2);
        if (flags & 8) at += 2;
        else if (flags & 0x40) at += 4;
        else if (flags & 0x80) at += 8;
        if (!(flags & 0x20)) break;
      }
    }

    // glyf and loca: kept glyphs copied, the others empty
    const pieces: Uint8Array[] = [];
    const newLoca = new DataView(new ArrayBuffer(4 * (this.numGlyphs + 1)));
    let size = 0;
    for (let glyph = 0; glyph < this.numGlyphs; glyph++) {
      newLoca.setUint32(4 * glyph, size);
      if (!keep.has(glyph)) continue;
      const [start, end] = glyphRange(glyph);
      if (end <= start) continue;
      const data = this.bytes.subarray(glyf.offset + start, glyf.offset + end);
      const padded = (data.length + 3) & ~3;
      const piece = new Uint8Array(padded);
      piece.set(data);
      pieces.push(piece);
      size += padded;
    }
    newLoca.setUint32(4 * this.numGlyphs, size);
    const newGlyf = new Uint8Array(size);
    let at = 0;
    for (const piece of pieces) {
      newGlyf.set(piece, at);
      at += piece.length;
    }

    const copy = (name: string) => {
      const table = this.tables.get(name);
      return table === undefined ? undefined : this.bytes.slice(table.offset, table.offset + table.length);
    };
    const newHead = copy("head") as Uint8Array;
    const headView = new DataView(newHead.buffer, newHead.byteOffset, newHead.byteLength);
    headView.setUint32(8, 0); // checkSumAdjustment, set below
    headView.setInt16(50, 1); // long loca offsets

    const tables = new Map<string, Uint8Array>();
    for (const name of ["cvt ", "fpgm", "prep", "hhea", "hmtx", "maxp"]) {
      const data = copy(name);
      if (data !== undefined) tables.set(name, data);
    }
    tables.set("head", newHead);
    tables.set("glyf", newGlyf);
    tables.set("loca", new Uint8Array(newLoca.buffer));
    return writeFontFile(tables);
  }
}

function checksum(data: Uint8Array): number {
  let sum = 0;
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const whole = data.length & ~3;
  for (let at = 0; at < whole; at += 4) sum = (sum + view.getUint32(at)) >>> 0;
  if (whole < data.length) {
    let last = 0;
    for (let at = whole; at < whole + 4; at++) last = (last << 8) | (data[at] ?? 0);
    sum = (sum + (last >>> 0)) >>> 0;
  }
  return sum;
}

/** Writes a TrueType file from its tables, sorted by tag, each aligned on 4 bytes, with valid checksums. */
function writeFontFile(tables: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const names = [...tables.keys()].sort();
  const count = names.length;
  let power = 1;
  let log = 0;
  while (power * 2 <= count) {
    power *= 2;
    log++;
  }
  const headerSize = 12 + 16 * count;
  let size = headerSize;
  for (const name of names) size += ((tables.get(name) as Uint8Array).length + 3) & ~3;
  const out = new Uint8Array(size);
  const view = new DataView(out.buffer);
  view.setUint32(0, 0x00010000);
  view.setUint16(4, count);
  view.setUint16(6, power * 16);
  view.setUint16(8, log);
  view.setUint16(10, count * 16 - power * 16);
  let offset = headerSize;
  let headOffset = -1;
  names.forEach((name, index) => {
    const data = tables.get(name) as Uint8Array;
    const record = 12 + 16 * index;
    for (let char = 0; char < 4; char++) view.setUint8(record + char, name.charCodeAt(char));
    view.setUint32(record + 4, checksum(data));
    view.setUint32(record + 8, offset);
    view.setUint32(record + 12, data.length);
    out.set(data, offset);
    if (name === "head") headOffset = offset;
    offset += (data.length + 3) & ~3;
  });
  if (headOffset >= 0) view.setUint32(headOffset + 8, (0xb1b0afba - checksum(out)) >>> 0);
  return out;
}

/** A small TrueType font for tests and examples: one square glyph per given character. */
export function buildTestFont(options: {
  readonly postScriptName: string;
  readonly family: string;
  readonly characters: string;
  /** Advance of every glyph, in units of a 1000-unit em. */
  readonly advance?: number;
  readonly bold?: boolean;
  readonly italic?: boolean;
}): Uint8Array {
  const characters = [...new Set(options.characters)]
    .map((char) => char.codePointAt(0) as number)
    .sort((a, b) => a - b);
  const numGlyphs = characters.length + 1;
  const advance = options.advance ?? 500;
  const u16 = (...values: number[]) => {
    const out = new Uint8Array(2 * values.length);
    const view = new DataView(out.buffer);
    values.forEach((value, index) => {
      view.setUint16(2 * index, value & 0xffff);
    });
    return out;
  };
  const concat = (...parts: Uint8Array[]) => {
    const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  };
  // one simple glyph: a square contour of 4 points
  const square = concat(
    u16(1, 50, 0, advance - 50, 700),
    u16(3),
    u16(0),
    new Uint8Array([1, 1, 1, 1]),
    u16(50, 0, advance - 100, 0),
    u16(0, 700, 0, -700),
  );
  const glyf = concat(
    ...characters.map(() => square),
    new Uint8Array(square.length % 4 === 0 ? 0 : 4 - (square.length % 4)),
  );
  const glyphSize = square.length;
  const loca = new Uint8Array(4 * (numGlyphs + 1));
  const locaView = new DataView(loca.buffer);
  for (let glyph = 0; glyph <= numGlyphs; glyph++) locaView.setUint32(4 * glyph, Math.max(0, glyph - 1) * glyphSize);

  const head = new Uint8Array(54);
  const headView = new DataView(head.buffer);
  headView.setUint32(0, 0x00010000);
  headView.setUint32(12, 0x5f0f3cf5);
  headView.setUint16(18, 1000);
  headView.setInt16(36, 0);
  headView.setInt16(38, -200);
  headView.setInt16(40, advance);
  headView.setInt16(42, 800);
  headView.setUint16(44, (options.bold === true ? 1 : 0) | (options.italic === true ? 2 : 0));
  headView.setInt16(50, 1);
  const hhea = new Uint8Array(36);
  const hheaView = new DataView(hhea.buffer);
  hheaView.setUint32(0, 0x00010000);
  hheaView.setInt16(4, 800);
  hheaView.setInt16(6, -200);
  hheaView.setUint16(34, numGlyphs);
  const maxp = concat(u16(0, 0x5000), u16(numGlyphs));
  const hmtx = concat(...Array.from({ length: numGlyphs }, () => u16(advance, 50)));
  // cmap format 12
  const groups = characters.map((code, index) => {
    const out = new Uint8Array(12);
    const view = new DataView(out.buffer);
    view.setUint32(0, code);
    view.setUint32(4, code);
    view.setUint32(8, index + 1);
    return out;
  });
  const subtable = new Uint8Array(16);
  const subView = new DataView(subtable.buffer);
  subView.setUint16(0, 12);
  subView.setUint32(4, 16 + 12 * groups.length);
  subView.setUint32(12, groups.length);
  const cmap = concat(u16(0, 1, 3, 10), new Uint8Array([0, 0, 0, 12]), subtable, ...groups);
  const nameStrings = [options.family, options.bold === true ? "Bold" : "Regular", options.postScriptName];
  const encoded = nameStrings.map((value) => u16(...[...value].map((char) => char.charCodeAt(0))));
  let stringOffset = 0;
  const records = encoded.map((value, index) => {
    const record = u16(3, 1, 0x409, [1, 2, 6][index] as number, value.length, stringOffset);
    stringOffset += value.length;
    return record;
  });
  const name = concat(u16(0, encoded.length, 6 + 12 * encoded.length), ...records, ...encoded);
  const post = new Uint8Array(32);
  new DataView(post.buffer).setUint32(0, 0x00030000);
  return writeFontFile(
    new Map([
      ["head", head],
      ["hhea", hhea],
      ["maxp", maxp],
      ["hmtx", hmtx],
      ["cmap", cmap],
      ["loca", loca],
      ["glyf", glyf],
      ["name", name],
      ["post", post],
    ]),
  );
}
