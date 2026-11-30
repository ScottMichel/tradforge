import { decodeFilters } from "./filters.js";
import { Lexer, type PdfDict, PdfName, type PdfObject, PdfRef, PdfStream, parseObject } from "./objects.js";

/**
 * A PDF file opened for reading: its cross-reference sections (tables, streams, hybrid files, incremental updates),
 * its objects (also those packed in object streams) and its pages. Objects are parsed on demand: a 1,500-page manual
 * is opened without reading the 80,000 objects it holds. A broken cross-reference is rebuilt by scanning the file.
 */

export class PdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfError";
  }
}

type XrefEntry =
  | { readonly type: 1; readonly offset: number; readonly gen: number }
  | { readonly type: 2; readonly stream: number; readonly index: number };

export interface PdfPage {
  /** 0-based. */
  readonly index: number;
  readonly ref: PdfRef;
  readonly dict: PdfDict;
  /** Resources, inherited from the page tree when the page has none. */
  readonly resources: PdfDict;
  /** [x0, y0, x1, y1]. */
  readonly mediaBox: readonly [number, number, number, number];
}

const STARTXREF = "startxref";

function latin1(bytes: Uint8Array, start: number, end: number): string {
  let out = "";
  for (let index = start; index < end; index++) out += String.fromCharCode(bytes[index] as number);
  return out;
}

export class PdfDocument {
  readonly trailer: PdfDict;
  /** Offset of the last cross-reference section: an incremental update points back to it. */
  readonly startxref: number;
  /** The last section is a cross-reference stream (an update then writes one too). */
  readonly xrefStream: boolean;
  private readonly entries = new Map<number, XrefEntry>();
  private readonly cache = new Map<number, PdfObject>();
  private readonly objectStreams = new Map<
    number,
    { readonly data: Uint8Array; readonly offsets: Map<number, number> }
  >();
  private rebuilt = false;

  /** The cross-reference was damaged and rebuilt by scanning the file: an update cannot point back to it. */
  get repaired(): boolean {
    return this.rebuilt;
  }

  constructor(readonly bytes: Uint8Array) {
    const header = latin1(bytes, 0, Math.min(bytes.length, 1024));
    if (!header.includes("%PDF-")) throw new PdfError("not a PDF file (no %PDF- header)");

    let trailer: PdfDict | undefined;
    let startxref = -1;
    let xrefStream = false;
    try {
      startxref = this.findStartxref();
      const sections = this.readSections(startxref);
      trailer = sections.trailer;
      xrefStream = sections.stream;
    } catch {
      trailer = undefined;
    }
    if (trailer === undefined || !this.rootReadable(trailer)) {
      trailer = this.rebuild();
      xrefStream = false;
    }
    this.trailer = trailer;
    this.startxref = startxref;
    this.xrefStream = xrefStream;
    if (trailer.has("Encrypt")) throw new PdfError("encrypted PDF files are not supported");
  }

  /** The highest object number in use + 1: new objects of an update are numbered from here. */
  get size(): number {
    const declared = this.trailer.get("Size");
    let size = typeof declared === "number" ? declared : 0;
    for (const num of this.entries.keys()) size = Math.max(size, num + 1);
    return size;
  }

  private findStartxref(): number {
    const tail = latin1(this.bytes, Math.max(0, this.bytes.length - 2048), this.bytes.length);
    const at = tail.lastIndexOf(STARTXREF);
    if (at < 0) throw new PdfError("no startxref");
    const offset = Number.parseInt(tail.slice(at + STARTXREF.length).trim(), 10);
    if (!Number.isInteger(offset)) throw new PdfError("no startxref offset");
    return offset;
  }

  /** Reads every section from the newest; the first entry found for an object wins. */
  private readSections(first: number): { trailer: PdfDict; stream: boolean } {
    let newest: PdfDict | undefined;
    let stream = false;
    const seen = new Set<number>();
    const pending = [first];
    while (pending.length > 0) {
      const offset = pending.shift() as number;
      if (seen.has(offset) || offset < 0 || offset >= this.bytes.length) continue;
      seen.add(offset);
      const lexer = new Lexer(this.bytes, offset);
      lexer.skipWhite();
      let trailer: PdfDict;
      if (latin1(this.bytes, lexer.pos, lexer.pos + 4) === "xref") {
        lexer.pos += 4;
        trailer = this.readTable(lexer);
        // a hybrid file: the objects of the stream come before those of the previous section
        const hybrid = trailer.get("XRefStm");
        if (typeof hybrid === "number") this.readXrefStream(hybrid);
      } else {
        trailer = this.readXrefStream(offset);
        if (newest === undefined) stream = true;
      }
      newest ??= trailer;
      const previous = trailer.get("Prev");
      if (typeof previous === "number") pending.push(previous);
    }
    if (newest === undefined) throw new PdfError("no cross-reference section");
    return { trailer: newest, stream };
  }

  private readTable(lexer: Lexer): PdfDict {
    for (;;) {
      const token = lexer.next();
      if (token.kind === "keyword" && token.value === "trailer") break;
      if (token.kind !== "number") throw new PdfError("damaged cross-reference table");
      const count = lexer.next();
      if (count.kind !== "number") throw new PdfError("damaged cross-reference table");
      for (let index = 0; index < count.value; index++) {
        const offset = lexer.next();
        const gen = lexer.next();
        const kind = lexer.next();
        if (offset.kind !== "number" || gen.kind !== "number" || kind.kind !== "keyword") {
          throw new PdfError("damaged cross-reference table");
        }
        const num = token.value + index;
        // A free entry is not recorded: in a hybrid file, it stands for an object of the cross-reference stream.
        if (!this.entries.has(num) && kind.value === "n") {
          this.entries.set(num, { type: 1, offset: offset.value, gen: gen.value });
        }
      }
    }
    const trailer = parseObject(lexer);
    if (!(trailer instanceof Map)) throw new PdfError("damaged trailer");
    return trailer;
  }

  private readXrefStream(offset: number): PdfDict {
    const object = this.parseAt(offset);
    if (!(object instanceof PdfStream) || !(object.dict.get("Type") instanceof PdfName)) {
      throw new PdfError("damaged cross-reference stream");
    }
    const { dict } = object;
    const widths = dict.get("W");
    if (!Array.isArray(widths) || widths.length < 3) throw new PdfError("damaged cross-reference stream");
    const [w1, w2, w3] = widths.map((width) => (typeof width === "number" ? width : 0)) as [number, number, number];
    const size = dict.get("Size");
    const index = dict.get("Index");
    const ranges = Array.isArray(index) ? index : [0, typeof size === "number" ? size : 0];
    const data = this.decode(object);
    const read = (at: number, width: number) => {
      let value = 0;
      for (let byte = 0; byte < width; byte++) value = value * 256 + (data[at + byte] ?? 0);
      return value;
    };
    let at = 0;
    for (let range = 0; range + 1 < ranges.length; range += 2) {
      const start = ranges[range];
      const count = ranges[range + 1];
      if (typeof start !== "number" || typeof count !== "number") continue;
      for (let item = 0; item < count; item++) {
        const type = w1 === 0 ? 1 : read(at, w1);
        const second = read(at + w1, w2);
        const third = read(at + w1 + w2, w3);
        at += w1 + w2 + w3;
        const num = start + item;
        if (this.entries.has(num)) continue;
        if (type === 1) this.entries.set(num, { type: 1, offset: second, gen: third });
        else if (type === 2) this.entries.set(num, { type: 2, stream: second, index: third });
      }
    }
    return dict;
  }

  private rootReadable(trailer: PdfDict): boolean {
    try {
      return this.resolve(trailer.get("Root") ?? null) instanceof Map;
    } catch {
      return false;
    }
  }

  /** Scans the whole file for "n g obj", the last definition of an object winning, like an update would. */
  private rebuild(): PdfDict {
    this.rebuilt = true;
    this.entries.clear();
    this.cache.clear();
    const text = Buffer.from(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength).toString("latin1");
    const pattern = /(?:^|[\s>])(\d+)\s+(\d+)\s+obj\b/g;
    for (let match = pattern.exec(text); match !== null; match = pattern.exec(text)) {
      const offset = match.index + match[0].indexOf(match[1] as string);
      this.entries.set(Number(match[1]), { type: 1, offset, gen: Number(match[2]) });
    }
    // objects packed in object streams
    for (const [num, entry] of [...this.entries]) {
      if (entry.type !== 1) continue;
      const object = this.get(num);
      if (!(object instanceof PdfStream) || (object.dict.get("Type") as PdfName | undefined)?.name !== "ObjStm")
        continue;
      for (const packed of this.objectStream(num).offsets.keys()) {
        if (!this.entries.has(packed)) this.entries.set(packed, { type: 2, stream: num, index: 0 });
      }
    }
    let trailer: PdfDict = new Map();
    for (let at = text.lastIndexOf("trailer"); at >= 0; at = text.lastIndexOf("trailer", at - 1)) {
      const value = parseObject(new Lexer(this.bytes, at + "trailer".length));
      if (value instanceof Map && value.has("Root")) {
        trailer = value;
        break;
      }
    }
    if (!trailer.has("Root")) {
      for (const num of this.entries.keys()) {
        const object = this.get(num);
        if (object instanceof Map && (object.get("Type") as PdfName | undefined)?.name === "Catalog") {
          trailer = new Map<string, PdfObject>([["Root", new PdfRef(num, 0)]]);
        }
      }
    }
    if (!trailer.has("Root")) throw new PdfError("the document catalog cannot be found");
    return trailer;
  }

  private parseAt(offset: number): PdfObject {
    const lexer = new Lexer(this.bytes, offset);
    const num = lexer.next();
    const gen = lexer.next();
    const keyword = lexer.next();
    if (num.kind !== "number" || gen.kind !== "number" || keyword.kind !== "keyword" || keyword.value !== "obj") {
      throw new PdfError(`no object at byte ${offset}`);
    }
    return parseObject(lexer, { streams: true, length: (ref) => this.lengthOf(ref) });
  }

  private lengthOf(ref: PdfRef): number | undefined {
    try {
      const value = this.get(ref.num);
      return typeof value === "number" ? value : undefined;
    } catch {
      return undefined;
    }
  }

  private objectStream(num: number): { readonly data: Uint8Array; readonly offsets: Map<number, number> } {
    const cached = this.objectStreams.get(num);
    if (cached !== undefined) return cached;
    const stream = this.get(num);
    if (!(stream instanceof PdfStream)) throw new PdfError(`object ${num} is not an object stream`);
    const data = this.decode(stream);
    const count = stream.dict.get("N");
    const first = stream.dict.get("First");
    const offsets = new Map<number, number>();
    if (typeof count === "number" && typeof first === "number") {
      const lexer = new Lexer(data);
      for (let index = 0; index < count; index++) {
        const packed = lexer.next();
        const offset = lexer.next();
        if (packed.kind !== "number" || offset.kind !== "number") break;
        offsets.set(packed.value, first + offset.value);
      }
    }
    const parsed = { data, offsets };
    this.objectStreams.set(num, parsed);
    return parsed;
  }

  /** An object by number, references inside it left as they are. Null when it does not exist. */
  get(num: number): PdfObject {
    const cached = this.cache.get(num);
    if (cached !== undefined) return cached;
    const entry = this.entries.get(num);
    let value: PdfObject = null;
    if (entry?.type === 1 && entry.offset >= 0) {
      try {
        value = this.parseAt(entry.offset);
      } catch (error) {
        if (this.rebuilt) throw error;
        value = null;
      }
    } else if (entry?.type === 2) {
      const { data, offsets } = this.objectStream(entry.stream);
      const offset = offsets.get(num);
      if (offset !== undefined) value = parseObject(new Lexer(data, offset));
    }
    this.cache.set(num, value);
    return value;
  }

  /** Follows a reference (and a reference to a reference). */
  resolve(value: PdfObject | undefined): PdfObject {
    let current: PdfObject = value ?? null;
    for (let depth = 0; current instanceof PdfRef && depth < 32; depth++) current = this.get(current.num);
    return current;
  }

  /** A dictionary, or the dictionary of a stream. */
  dict(value: PdfObject | undefined): PdfDict | undefined {
    const resolved = this.resolve(value);
    if (resolved instanceof PdfStream) return resolved.dict;
    return resolved instanceof Map ? resolved : undefined;
  }

  number(value: PdfObject | undefined): number | undefined {
    const resolved = this.resolve(value);
    return typeof resolved === "number" ? resolved : undefined;
  }

  array(value: PdfObject | undefined): PdfObject[] | undefined {
    const resolved = this.resolve(value);
    return Array.isArray(resolved) ? resolved : undefined;
  }

  name(value: PdfObject | undefined): string | undefined {
    const resolved = this.resolve(value);
    return resolved instanceof PdfName ? resolved.name : undefined;
  }

  /** The data of a stream, its filters applied. */
  decode(stream: PdfStream): Uint8Array {
    return decodeFilters(
      stream.raw,
      this.resolve(stream.dict.get("Filter")),
      this.resolve(stream.dict.get("DecodeParms") ?? stream.dict.get("DP")),
    );
  }

  catalog(): PdfDict {
    const root = this.dict(this.trailer.get("Root"));
    if (root === undefined) throw new PdfError("the document catalog cannot be found");
    return root;
  }

  /** The pages in order, walking the page tree. */
  pages(): PdfPage[] {
    const pages: PdfPage[] = [];
    const visited = new Set<number>();
    const walk = (ref: PdfObject | undefined, inherited: { resources?: PdfDict; box?: PdfObject }) => {
      if (!(ref instanceof PdfRef) || visited.has(ref.num)) return;
      visited.add(ref.num);
      const node = this.dict(ref);
      if (node === undefined) return;
      const resources = this.dict(node.get("Resources")) ?? inherited.resources;
      const box = node.get("MediaBox") ?? inherited.box;
      const kids = this.array(node.get("Kids"));
      if (this.name(node.get("Type")) === "Pages" || (kids !== undefined && !node.has("Contents"))) {
        for (const kid of kids ?? []) {
          walk(kid, { ...(resources !== undefined ? { resources } : {}), ...(box !== undefined ? { box } : {}) });
        }
        return;
      }
      const numbers = (this.array(box) ?? [0, 0, 612, 792]).map((value) => this.number(value) ?? 0);
      const [x0 = 0, y0 = 0, x1 = 612, y1 = 792] = numbers;
      pages.push({
        index: pages.length,
        ref,
        dict: node,
        resources: resources ?? new Map(),
        mediaBox: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)],
      });
    };
    walk(this.catalog().get("Pages"), {});
    return pages;
  }

  /** The content of a page: its streams decoded and joined (a page may split its content in several streams). */
  pageContent(page: PdfPage): Uint8Array {
    const contents = this.resolve(page.dict.get("Contents"));
    const streams = Array.isArray(contents) ? contents.map((item) => this.resolve(item)) : [contents];
    const parts = streams
      .filter((item): item is PdfStream => item instanceof PdfStream)
      .map((item) => this.decode(item));
    const total = parts.reduce((sum, part) => sum + part.length + 1, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const part of parts) {
      out.set(part, offset);
      offset += part.length;
      out[offset++] = 10; // streams are joined as if separated by white space
    }
    return out;
  }
}
