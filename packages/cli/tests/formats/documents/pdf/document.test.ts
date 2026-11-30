import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { parseCMap, splitCodes } from "../../../../src/formats/documents/pdf/cmap.js";
import { parseContent } from "../../../../src/formats/documents/pdf/content.js";
import { PdfDocument, PdfError } from "../../../../src/formats/documents/pdf/document.js";
import { decodeFilters } from "../../../../src/formats/documents/pdf/filters.js";
import { FontCache, fontNames } from "../../../../src/formats/documents/pdf/fonts.js";
import { PdfName, PdfRef, PdfStream } from "../../../../src/formats/documents/pdf/objects.js";
import { PdfUpdate } from "../../../../src/formats/documents/pdf/update.js";
import { latin1, pdfFile, text } from "./fixture.js";

const CATALOG = "<</Type /Catalog /Pages 2 0 R>>";
const PAGES = "<</Type /Pages /Kids [3 0 R] /Count 1>>";
const PAGE = "<</Type /Page /Parent 2 0 R /Contents 4 0 R>>";

function concat(...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A PDF 1.5 file: objects 2-4 packed in an object stream, a cross-reference stream with a PNG predictor. */
function compressedFile(): Uint8Array {
  const packed = [PAGES, PAGE, "(packed)"];
  let header = "";
  let body = "";
  packed.forEach((object, index) => {
    header += `${index + 2} ${body.length} `;
    body += `${object}\n`;
  });
  const objstm = latin1(header + body);
  const head = latin1("%PDF-1.5\n");
  const one = latin1(`1 0 obj\n${CATALOG}\nendobj\n`);
  const streamObject = concat(
    latin1(`5 0 obj\n<</Type /ObjStm /N 3 /First ${header.length} /Length ${objstm.length}>>\nstream\n`),
    objstm,
    latin1("\nendstream\nendobj\n"),
  );
  const offsetOne = head.length;
  const offsetFive = offsetOne + one.length;
  const offsetXref = offsetFive + streamObject.length;
  // rows: type, offset (4 bytes), index (1 byte); each prefixed with PNG filter "Up" (2) on a 6-byte row
  const rows = [
    [0, 0, 0, 0, 0, 255],
    [1, 0, 0, 0, offsetOne, 0],
    [2, 0, 0, 0, 5, 0],
    [2, 0, 0, 0, 5, 1],
    [2, 0, 0, 0, 5, 2],
    [1, 0, 0, (offsetFive >> 8) & 255, offsetFive & 255, 0],
    [1, 0, 0, (offsetXref >> 8) & 255, offsetXref & 255, 0],
  ];
  const predicted: number[] = [];
  let previous = [0, 0, 0, 0, 0, 0];
  for (const row of rows) {
    predicted.push(2, ...row.map((value, index) => (value - (previous[index] as number) + 256) & 255));
    previous = row;
  }
  const data = deflateSync(Uint8Array.from(predicted));
  const xref = concat(
    latin1(
      `6 0 obj\n<</Type /XRef /Size 7 /W [1 4 1] /Root 1 0 R /Filter /FlateDecode /DecodeParms <</Predictor 12 /Columns 6>> /Length ${data.length}>>\nstream\n`,
    ),
    data,
    latin1(`\nendstream\nendobj\nstartxref\n${offsetXref}\n%%EOF\n`),
  );
  return concat(head, one, streamObject, xref);
}

describe("PdfDocument", () => {
  it("reads a classic cross-reference table and the page tree", () => {
    const document = new PdfDocument(pdfFile([CATALOG, PAGES, PAGE, { dict: "", data: latin1("BT ET") }]));
    expect(document.pages()).toHaveLength(1);
    expect(document.pages()[0]?.mediaBox).toEqual([0, 0, 612, 792]);
    expect(document.xrefStream).toBe(false);
  });

  it("reads cross-reference streams with predictors, and objects packed in object streams", () => {
    const document = new PdfDocument(compressedFile());
    expect(document.xrefStream).toBe(true);
    expect(text((document.get(4) as { bytes: Uint8Array }).bytes)).toBe("packed");
    expect(document.pages()).toHaveLength(1);
  });

  it("rebuilds a damaged cross-reference by scanning the objects", () => {
    const file = text(pdfFile([CATALOG, PAGES, PAGE, { dict: "", data: latin1("BT ET") }]));
    const broken = latin1(file.replace(/startxref\n\d+/, "startxref\n999999"));
    const document = new PdfDocument(broken);
    expect(document.repaired).toBe(true);
    expect(document.pages()).toHaveLength(1);
  });

  it("follows the previous sections of an incremental update, the newest version winning", () => {
    const original = pdfFile([CATALOG, PAGES, PAGE, "(old)"]);
    const document = new PdfDocument(original);
    const update = new PdfUpdate(document);
    update.set(new PdfRef(4, 0), new PdfName("new"));
    const added = update.allocate();
    update.set(added, 42);
    const updated = new PdfDocument(update.write());
    expect(updated.get(4)).toEqual(new PdfName("new"));
    expect(updated.get(added.num)).toBe(42);
    expect(updated.get(1)).toBeInstanceOf(Map);
    expect(updated.repaired).toBe(false);
  });

  it("updates a file of cross-reference streams with one more stream", () => {
    const document = new PdfDocument(compressedFile());
    const update = new PdfUpdate(document);
    update.set(new PdfRef(4, 0), new PdfName("changed"));
    const updated = new PdfDocument(update.write());
    expect(updated.xrefStream).toBe(true);
    expect(updated.get(4)).toEqual(new PdfName("changed"));
    expect(updated.pages()).toHaveLength(1);
  });

  it("refuses a file that is not a PDF", () => {
    expect(() => new PdfDocument(latin1("PK\u0003\u0004"))).toThrow(PdfError);
  });
});

describe("decodeFilters", () => {
  const name = (value: string) => new PdfName(value);

  it("chains filters", () => {
    const data = latin1(Buffer.from(deflateSync(latin1("hello"))).toString("hex"));
    expect(text(decodeFilters(data, [name("AHx"), name("FlateDecode")], null))).toBe("hello");
  });

  it("decodes ASCII85 and run length", () => {
    expect(text(decodeFilters(latin1("87cURDZ~>"), name("ASCII85Decode"), null))).toBe("Hello");
    expect(text(decodeFilters(Uint8Array.from([1, 65, 66, 254, 67, 128]), name("RunLengthDecode"), null))).toBe(
      "ABCCC",
    );
  });

  it("refuses the filters of pictures", () => {
    expect(() => decodeFilters(latin1("x"), name("DCTDecode"), null)).toThrow(/DCTDecode/);
  });
});

describe("parseContent", () => {
  it("splits a content stream into operations with their byte range", () => {
    const content = latin1("q 1 0 0 1 5 5 cm BT /F1 12 Tf [(A) -20 (B)] TJ ET Q");
    const operations = parseContent(content);
    expect(operations.map((operation) => operation.operator)).toEqual(["q", "cm", "BT", "Tf", "TJ", "ET", "Q"]);
    const tj = operations[4];
    expect(text(content.subarray(tj?.start, tj?.end))).toBe("[(A) -20 (B)] TJ");
  });

  it("skips the binary data of inline images", () => {
    const content = latin1("BI /W 2 /H 1 /BPC 8 /CS /G ID \u0000EIÿ EI Q");
    expect(parseContent(content).map((operation) => operation.operator)).toEqual(["BI", "Q"]);
  });
});

describe("CMaps and fonts", () => {
  it("reads bfchar and bfrange, also with arrays and multi-character targets", () => {
    const cmap = parseCMap(
      latin1(
        "1 begincodespacerange <0000> <FFFF> endcodespacerange\n" +
          "2 beginbfchar <0003> <0020> <0010> <00660069> endbfchar\n" +
          "2 beginbfrange <0041> <0043> <0061> <0050> <0051> [<00E9> <00E8>] endbfrange",
      ),
    );
    expect(cmap.unicode.get(3)).toBe(" ");
    expect(cmap.unicode.get(0x10)).toBe("fi");
    expect(cmap.unicode.get(0x42)).toBe("b");
    expect(cmap.unicode.get(0x51)).toBe("è");
    expect(splitCodes(Uint8Array.of(0, 0x41, 0, 3), cmap.ranges, 1).map((code) => code.code)).toEqual([0x41, 3]);
  });

  it("decodes simple fonts with /Differences, and composite fonts with their widths", () => {
    const toUnicode = deflateSync(latin1("1 beginbfrange <0001> <0002> <0041> endbfrange"));
    const file = pdfFile([
      CATALOG,
      PAGES,
      PAGE,
      "<</Type /Font /Subtype /Type1 /BaseFont /ABCDEF+Forge-BoldItalic /Encoding <</Differences [65 /eacute /bullet]>> /FirstChar 65 /Widths [600 300]>>",
      "<</Type /Font /Subtype /Type0 /BaseFont /Forge /Encoding /Identity-H /DescendantFonts [6 0 R] /ToUnicode 7 0 R>>",
      "<</Type /Font /Subtype /CIDFontType2 /DW 400 /W [1 [700]]>>",
      { dict: "/Filter /FlateDecode", data: toUnicode },
    ]);
    const document = new PdfDocument(file);
    const fonts = new FontCache(document);
    const simple = fonts.font(new PdfRef(4, 0));
    expect(simple?.decode(latin1("AB")).map((glyph) => [glyph.unicode, glyph.width])).toEqual([
      ["é", 0.6],
      ["•", 0.3],
    ]);
    expect(simple?.bold).toBe(true);
    expect(simple?.italic).toBe(true);
    expect(simple?.family).toBe("Forge");
    const composite = fonts.font(new PdfRef(5, 0));
    expect(composite?.decode(Uint8Array.of(0, 1, 0, 2)).map((glyph) => [glyph.unicode, glyph.width])).toEqual([
      ["A", 0.7],
      ["B", 0.4],
    ]);
  });

  it("names a font without its subset tag", () => {
    expect(fontNames("BCDEEE+SegoeUI-Bold")).toEqual({ name: "SegoeUI-Bold", family: "SegoeUI" });
    expect(fontNames("Arial,Bold")).toEqual({ name: "Arial,Bold", family: "Arial" });
    expect(fontNames("Nimbus Sans Bold Italic")).toEqual({ name: "Nimbus Sans Bold Italic", family: "Nimbus Sans" });
    expect(fontNames("Times New Roman")).toEqual({ name: "Times New Roman", family: "Times New Roman" });
  });

  it("keeps a stream's raw bytes when parsing", () => {
    const document = new PdfDocument(pdfFile([CATALOG, PAGES, PAGE, { dict: "", data: latin1("raw") }]));
    expect(document.get(4)).toBeInstanceOf(PdfStream);
  });
});
