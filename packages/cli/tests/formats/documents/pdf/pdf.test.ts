import { describe, expect, it } from "vitest";
import { ReadError } from "../../../../src/core/reader.js";
import type { BinaryWriterInput } from "../../../../src/core/writer.js";
import { readDocumentText } from "../../../../src/formats/documents/pdf/blocks.js";
import { PdfDocument } from "../../../../src/formats/documents/pdf/document.js";
import { withoutLigature } from "../../../../src/formats/documents/pdf/interpreter.js";
import { pdfReader } from "../../../../src/formats/documents/pdf/reader.js";
import { PdfWriteError, pdfWriter } from "../../../../src/formats/documents/pdf/writer.js";
import { latin1, pdfFile, plainDocument, simpleFont, stream, taggedDocument, testFonts, text } from "./fixture.js";

/** An untagged page from its content stream, with one regular font, F1. */
function page(content: string): Uint8Array {
  return pdfFile([
    "<</Type /Catalog /Pages 2 0 R>>",
    "<</Type /Pages /Kids [3 0 R] /Count 1>>",
    "<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R>>",
    stream(content),
    simpleFont("ForgeSans"),
  ]);
}

const file = "manual/forge.pdf";

const read = (bytes: Uint8Array) => pdfReader.read({ file, bytes, priority: 0 });

function write(bytes: Uint8Array, translations: Record<string, string>, overrides: Partial<BinaryWriterInput> = {}) {
  return pdfWriter.write({
    file,
    bytes,
    translate: (source) => translations[source],
    options: { asciiOnly: false, untranslated: "keep-source" },
    languages: { source: "en", target: "fr" },
    fonts: testFonts(),
    ...overrides,
  });
}

/** The visible text of every block of a PDF, as tradforge reads it. */
const texts = (bytes: Uint8Array) =>
  readDocumentText(new PdfDocument(bytes))
    .blocks.map((block) => block.source)
    .filter((source) => source !== "");

describe("pdfReader", () => {
  it("reads the paragraphs of an untagged page, joining their lines", () => {
    expect(read(plainDocument()).map((occurrence) => occurrence.source)).toEqual([
      "The Cold Forge",
      "Light the fire before you open the gate.",
      "Fill the <g1>water</g1> tank.",
      "Bellows",
    ]);
  });

  it("leaves list labels and the page numbers of a table of contents on the page", () => {
    const sources = read(plainDocument()).map((occurrence) => occurrence.source);
    expect(sources.some((source) => source.startsWith("1."))).toBe(false);
    expect(sources).toContain("Bellows");
  });

  it("reads each item of an untagged list apart, and each cell of a table between its borders", () => {
    const list = page(
      [
        "BT /F1 10 Tf 1 0 0 1 72 700 Tm (1. Open the gate.) Tj ET",
        "BT /F1 10 Tf 1 0 0 1 72 688 Tm (2. Light the fire.) Tj ET",
      ].join("\n"),
    );
    expect(read(list).map((occurrence) => occurrence.source)).toEqual(["Open the gate.", "Light the fire."]);
    // "Anvil" ends at 97, "65 Nm" starts at 110: close enough to be one line, but a cell border runs between them
    const table = "BT /F1 10 Tf 1 0 0 1 72 650 Tm (Anvil) Tj ET\nBT /F1 10 Tf 1 0 0 1 110 650 Tm (65 Nm) Tj ET";
    expect(read(page(table)).map((occurrence) => occurrence.source)).toEqual(["Anvil 65 Nm"]);
    expect(read(page(`${table}\n0.5 w 104 640 m 104 665 l S`)).map((occurrence) => occurrence.source)).toEqual([
      "Anvil",
      "65 Nm",
    ]);
  });

  it("reads typographic ligatures as their letters", () => {
    expect(withoutLigature("o\u{fb00}, \u{fb01}rst, \u{fb02}uid")).toBe("off, first, fluid");
  });

  it("keys each text by page and block, and groups them in one section per page when untagged", () => {
    const [first, second] = read(plainDocument());
    expect(first?.location).toEqual({ file, key: "p1#1" });
    expect(second?.location).toEqual({ file, key: "p1#2" });
    expect(first?.group).toBe(second?.group);
  });

  it("follows the structure tree of a tagged PDF: one text per element, headings as context", () => {
    const occurrences = read(taggedDocument());
    expect(occurrences.map((occurrence) => occurrence.source)).toEqual([
      "Smelting",
      "Heat the ore slowly.",
      "Pour it out.",
    ]);
    expect(occurrences[0]?.context).toBe("heading"); // /Title, mapped to H1 by the role map
    expect(occurrences[1]?.context).toBeUndefined();
  });

  it("leaves out page numbers and other text without letters", () => {
    expect(read(taggedDocument()).some((occurrence) => occurrence.source === "7")).toBe(false);
  });

  it("refuses what is not a PDF, naming the file", () => {
    expect(() => read(latin1("hello"))).toThrow(ReadError);
    expect(() => read(latin1("hello"))).toThrow(/manual\/forge\.pdf: not a PDF/);
  });

  it("refuses encrypted files", () => {
    const encrypted = pdfFile(
      ["<</Type /Catalog /Pages 2 0 R>>", "<</Type /Pages /Kids [] /Count 0>>"],
      "/Root 1 0 R /Encrypt << /Filter /Standard >>",
    );
    expect(() => read(encrypted)).toThrow(/encrypted/);
  });
});

describe("pdfWriter", () => {
  const translations = {
    "The Cold Forge": "La forge froide",
    "Light the fire before you open the gate.": "Allumez le feu avant d'ouvrir la porte.",
    "Fill the <g1>water</g1> tank.": "Remplissez le réservoir d'<g1>eau</g1>.",
    Bellows: "Soufflets",
  };

  it("draws the translations in place of the source texts", () => {
    const output = write(plainDocument(), translations);
    expect(output.translated).toBe(4);
    expect(output.untranslated).toBe(0);
    expect(texts(output.bytes)).toEqual([
      "La forge froide",
      "Allumez le feu avant d'ouvrir la porte.",
      "Remplissez le réservoir d'<g1>eau</g1>.",
      expect.stringMatching(/^Soufflets \.{4,}$/),
    ]);
  });

  it("draws on a page whose y axis is turned down, as HTML to PDF converters draw them", () => {
    const flipped = page("1 0 0 -1 0 792 cm\nBT /F1 10 Tf 1 0 0 -1 72 92 Tm (Open the gate.) Tj ET");
    const output = write(flipped, { "Open the gate.": "Ouvrez la porte." });
    expect(output.translated).toBe(1);
    expect(texts(output.bytes)).toEqual(["Ouvrez la porte."]);
  });

  it("keeps the list label and the page number, and fills the dot leader again", () => {
    const content = text(write(plainDocument(), translations).bytes);
    const document = new PdfDocument(write(plainDocument(), translations).bytes);
    const runs = readDocumentText(document).pages[0]?.runs ?? [];
    const drawn = runs.map((run) => run.glyphs.map((glyph) => glyph.unicode).join("")).join("|");
    expect(drawn).toContain("1.");
    expect(drawn).toContain("12");
    expect(drawn).toMatch(/Soufflets \.{4,}/);
    expect(content.length).toBeGreaterThan(0);
  });

  it("appends an incremental update: the original bytes stay as they are", () => {
    const source = plainDocument();
    const output = write(source, translations).bytes;
    expect(Buffer.from(output.subarray(0, source.length)).equals(Buffer.from(source))).toBe(true);
    expect(text(output.subarray(source.length))).toMatch(/\/Prev \d+/);
  });

  it("embeds a subset of the document's fonts, with a ToUnicode map", () => {
    const fonts = testFonts();
    const output = text(write(plainDocument(), translations, { fonts }).bytes);
    expect(fonts.requests.map((request) => request.postScriptName)).toEqual(
      expect.arrayContaining(["ForgeSans", "ForgeSans-Bold"]),
    );
    expect(output).toMatch(/\/BaseFont \/[A-Z]{6}\+ForgeSans/);
    expect(output).toContain("/Encoding /Identity-H");
    expect(output).toContain("/ToUnicode");
  });

  it("names the target language in the catalog and in the marked content", () => {
    const output = write(taggedDocument(), { "Heat the ore slowly.": "Chauffez lentement le minerai." }).bytes;
    const document = new PdfDocument(output);
    expect(text((document.catalog().get("Lang") as { bytes: Uint8Array }).bytes)).toBe("fr");
    const page = document.pages()[0];
    expect(page).toBeDefined();
    expect(text(document.pageContent(page as NonNullable<typeof page>))).toContain("/Lang (fr)");
    expect(texts(output)).toEqual(["Smelting", "Chauffez lentement le minerai.", "Pour it out."]);
  });

  it("returns the source unchanged when nothing is translated", () => {
    const source = plainDocument();
    const output = write(source, {});
    expect(output.bytes).toBe(source);
    expect(output.untranslated).toBe(4);
  });

  it("refuses to write without fonts to draw with", () => {
    const input = {
      file,
      bytes: plainDocument(),
      translate: (source: string) => translations[source as keyof typeof translations],
      options: { asciiOnly: false, untranslated: "keep-source" as const },
      languages: { source: "en", target: "fr" },
    };
    expect(() => pdfWriter.write(input)).toThrow(PdfWriteError);
  });

  it("says so when no installed font can draw the translation", () => {
    expect(() => write(plainDocument(), translations, { fonts: { find: () => undefined } })).toThrow(
      /no installed font/,
    );
  });

  it("makes a long translation smaller rather than letting it run over the next text", () => {
    const long =
      "Allumez un très grand feu de bois sec et de charbon avant d'ouvrir la lourde porte de la forge du village, puis attendez que les braises soient rouges, sans jamais quitter la forge des yeux ni laisser le soufflet sans surveillance. Gardez toujours un seau d'eau, une pelle et des gants épais à portée de main, et ne travaillez jamais seul. Une forge mal surveillée met le feu à tout le village en quelques minutes à peine.";
    const output = write(plainDocument(), { ...translations, "Light the fire before you open the gate.": long }).bytes;
    const runs = readDocumentText(new PdfDocument(output)).pages[0]?.runs ?? [];
    const drawn = runs.filter((run) => run.glyphs.some((glyph) => glyph.unicode === "A"));
    expect(drawn.length).toBeGreaterThan(0);
    expect(Math.max(...drawn.map((run) => run.size))).toBeLessThan(10);
    // never below the next paragraph's top
    const lowest = Math.min(...drawn.flatMap((run) => run.glyphs.map((glyph) => glyph.y)));
    expect(lowest).toBeGreaterThan(640 + 8);
  });
});
