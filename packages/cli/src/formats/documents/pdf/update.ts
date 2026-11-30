import { deflateSync } from "node:zlib";
import type { PdfDocument } from "./document.js";
import { concatBytes, type PdfDict, PdfName, type PdfObject, PdfRef, PdfStream, serialize } from "./objects.js";

/**
 * An incremental update (ISO 32000-1, 7.5.6): the original bytes are kept as they are, and the new or changed
 * objects are appended with a cross-reference section that points back to the previous one. Everything tradforge
 * does not touch (pictures, links, bookmarks, the structure tree) stays byte for byte; a viewer reads the last
 * version of each object. A file whose cross-reference was damaged is rewritten whole instead.
 */
export class PdfUpdate {
  private readonly objects = new Map<number, { ref: PdfRef; value: PdfObject }>();
  private next: number;

  constructor(private readonly document: PdfDocument) {
    this.next = document.size;
  }

  allocate(): PdfRef {
    return new PdfRef(this.next++, 0);
  }

  set(ref: PdfRef, value: PdfObject): void {
    this.objects.set(ref.num, { ref, value });
  }

  get changed(): boolean {
    return this.objects.size > 0;
  }

  write(): Uint8Array {
    const base = this.document.bytes;
    const chunks: (string | Uint8Array)[] = [base];
    let offset = base.length;
    const push = (chunk: string | Uint8Array) => {
      chunks.push(chunk);
      offset += typeof chunk === "string" ? chunk.length : chunk.length;
    };
    const last = base[base.length - 1];
    if (last !== 10 && last !== 13) push("\n");

    const offsets = new Map<number, { offset: number; gen: number }>();
    const sorted = [...this.objects.values()].sort((a, b) => a.ref.num - b.ref.num);
    for (const { ref, value } of sorted) {
      offsets.set(ref.num, { offset, gen: ref.gen });
      push(`${ref.num} ${ref.gen} obj\n`);
      push(serialize(value));
      push("\nendobj\n");
    }

    const size = Math.max(this.next, this.document.size);
    const trailer: PdfDict = new Map();
    for (const key of ["Root", "Info", "ID"]) {
      const value = this.document.trailer.get(key);
      if (value !== undefined) trailer.set(key, value);
    }
    trailer.set("Size", size);
    if (this.document.startxref >= 0) trailer.set("Prev", this.document.startxref);

    // contiguous numbers form one subsection
    const groups: { start: number; entries: { offset: number; gen: number }[] }[] = [];
    for (const num of [...offsets.keys()].sort((a, b) => a - b)) {
      const group = groups[groups.length - 1];
      const entry = offsets.get(num) as { offset: number; gen: number };
      if (group !== undefined && group.start + group.entries.length === num) group.entries.push(entry);
      else groups.push({ start: num, entries: [entry] });
    }

    const xref = offset;
    if (this.document.xrefStream) {
      // a file of cross-reference streams is updated with one more stream, which lists itself
      const self = new PdfRef(size, 0);
      offsets.set(self.num, { offset: xref, gen: 0 });
      const lastGroup = groups[groups.length - 1];
      if (lastGroup !== undefined && lastGroup.start + lastGroup.entries.length === self.num) {
        lastGroup.entries.push({ offset: xref, gen: 0 });
      } else {
        groups.push({ start: self.num, entries: [{ offset: xref, gen: 0 }] });
      }
      const rows = groups.flatMap((group) => group.entries);
      const data = new Uint8Array(rows.length * 7);
      rows.forEach((row, index) => {
        const at = index * 7;
        data[at] = 1;
        data[at + 1] = (row.offset >>> 24) & 0xff;
        data[at + 2] = (row.offset >>> 16) & 0xff;
        data[at + 3] = (row.offset >>> 8) & 0xff;
        data[at + 4] = row.offset & 0xff;
        data[at + 5] = (row.gen >>> 8) & 0xff;
        data[at + 6] = row.gen & 0xff;
      });
      const dict: PdfDict = new Map<string, PdfObject>([
        ["Type", new PdfName("XRef")],
        ...trailer,
        ["Size", size + 1],
        ["Index", groups.flatMap((group) => [group.start, group.entries.length])],
        ["W", [1, 4, 2]],
        ["Filter", new PdfName("FlateDecode")],
      ]);
      push(`${self.num} 0 obj\n`);
      push(serialize(new PdfStream(dict, deflateSync(data))));
      push("\nendobj\n");
    } else {
      push("xref\n");
      for (const group of groups) {
        push(`${group.start} ${group.entries.length}\n`);
        for (const entry of group.entries) {
          push(`${String(entry.offset).padStart(10, "0")} ${String(entry.gen).padStart(5, "0")} n\r\n`);
        }
      }
      push("trailer\n");
      push(serialize(trailer));
      push("\n");
    }
    push(`startxref\n${xref}\n%%EOF\n`);
    return concatBytes(chunks);
  }
}
