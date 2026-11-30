import { crc32, deflateSync, inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  type PictureParagraph,
  type PictureText,
  type PictureWord,
  pictureSegments,
  type Raster,
} from "../../../../src/core/pictures.js";
import { withoutText } from "../../../../src/core/raster.js";
import { PdfDocument } from "../../../../src/formats/documents/pdf/document.js";
import { decodeImage, rasterHash } from "../../../../src/formats/documents/pdf/images.js";
import { PdfStream } from "../../../../src/formats/documents/pdf/objects.js";
import { pdfReader } from "../../../../src/formats/documents/pdf/reader.js";
import { pdfWriter } from "../../../../src/formats/documents/pdf/writer.js";
import {
  besideRead,
  enlarge,
  keepWords,
  png,
  recognitionScale,
  ruleLength,
} from "../../../../src/recognizers/tesseract.js";
import { pdfFile, simpleFont, stream, testFonts, text } from "./fixture.js";

const word = (value: string, x0: number, confidence = 95, y0 = 5, y1 = 15): PictureWord => ({
  text: value,
  confidence,
  box: { x0, y0, x1: x0 + 8 * value.length, y1 },
});
const paragraph = (...words: PictureWord[]): PictureParagraph => {
  const box = {
    x0: Math.min(...words.map((item) => item.box.x0)),
    y0: Math.min(...words.map((item) => item.box.y0)),
    x1: Math.max(...words.map((item) => item.box.x1)),
    y1: Math.max(...words.map((item) => item.box.y1)),
  };
  return { box, lines: [{ words, box }] };
};
const sources = (...paragraphs: PictureParagraph[]) =>
  pictureSegments({ width: 400, height: 100, paragraphs }).map((segment) => segment.source);

describe("pictureSegments", () => {
  it("keeps words read with confidence, and leaves out an icon read as a letter", () => {
    const icon = { ...word("A", 2), box: { x0: 2, y0: 2, x1: 12, y1: 20 } };
    expect(sources(paragraph(icon, word("WARNING", 20)))).toEqual(["WARNING"]);
  });

  it("leaves out noise, measures and wiring codes", () => {
    expect(sources(paragraph(word("SHEN", 0, 30)))).toEqual([]);
    expect(sources(paragraph(word("35Nm", 0)))).toEqual([]);
    expect(sources(paragraph(word("BK", 0), word("RP", 30)))).toEqual([]);
  });

  it("splits a line at a measure: the measure stays in the picture", () => {
    expect(sources(paragraph(word("18", 0), word("Nm", 20), word("See", 40), word("Text", 70)))).toEqual(["See Text"]);
  });

  it("keeps a word read with less confidence among confident ones, never alone", () => {
    expect(sources(paragraph(word("CHECK", 0), word("RUN", 50, 60), word("RELAY", 80)))).toEqual(["CHECK RUN RELAY"]);
    expect(sources(paragraph(word("LOOSE", 0, 50), word("WIRE", 50, 60)))).toEqual([]);
  });

  it("measures a line by the median height of its words, not the one a recognizer made too high", () => {
    const first = paragraph(word("Check", 0, 95, 0, 10), word("the", 50, 95, 0, 10));
    const second = paragraph(
      word("starter", 0, 95, 12, 22),
      word("relay", 70, 95, 12, 22),
      word("now", 120, 95, 5, 40),
    );
    expect(sources(first, second)).toEqual(["Check the starter relay now"]);
  });

  it("keeps a one-letter word that opens a sentence, not a number before the words", () => {
    expect(sources(paragraph(word("A", 0), word("NEW", 14), word("FUSE", 50)))).toEqual(["A NEW FUSE"]);
    expect(sources(paragraph(word("12", 0), word("Check", 30), word("relay", 80)))).toEqual(["Check relay"]);
  });

  it("joins two pieces of one row that a recognizer cut apart", () => {
    const row = paragraph(word("BAD", 0), word("CONTACT", 30), word("AT", 90));
    const rest = paragraph(word("CONNECTOR.", 112));
    expect(sources(row, rest)).toEqual(["BAD CONTACT AT CONNECTOR."]);
  });

  it("joins the lines of a sentence, and splits boxes side by side", () => {
    const first = paragraph(word("Check", 0, 95, 0, 10), word("the", 50, 95, 0, 10), word("relay", 250, 95, 0, 10));
    const second = paragraph(word("operation", 0, 95, 12, 22));
    expect(sources(first, second)).toEqual(["Check the operation", "relay"]);
  });
});

describe("tesseract helpers", () => {
  const raster: Raster = { width: 2, height: 1, channels: 3, pixels: Uint8Array.of(255, 0, 0, 0, 0, 255) };

  it("enlarges small pictures for the recognizer", () => {
    expect(recognitionScale({ width: 148, height: 38 })).toBe(4);
    expect(recognitionScale({ width: 3000, height: 2000 })).toBe(1);
    const large = enlarge(raster, 2);
    expect([large.width, large.height]).toEqual([4, 2]);
    expect(Array.from(large.pixels.subarray(0, 3))).toEqual([255, 0, 0]);
  });

  it("prepares a second reading: erases the words read and the long lines of a drawing, keeps the rest", () => {
    // white 60×20 picture: a word read already, an arrow 40 pixels long, and a short label the first reading missed
    const width = 60;
    const height = 20;
    const pixels = new Uint8Array(width * height * 3).fill(255);
    const ink = (x: number, y: number) => pixels.set([0, 0, 0], (y * width + x) * 3);
    for (let x = 2; x < 12; x++) for (let y = 2; y < 6; y++) ink(x, y);
    for (let x = 10; x < 50; x++) ink(x, 15);
    for (let x = 30; x < 36; x++) for (let y = 8; y < 12; y++) ink(x, y);
    const cleaned = withoutText({ width, height, channels: 3, pixels }, [{ x0: 2, y0: 2, x1: 12, y1: 6 }], 30);
    const at = (x: number, y: number) =>
      Array.from(cleaned.pixels.subarray((y * width + x) * 3, (y * width + x) * 3 + 3));
    expect(at(5, 4)).toEqual([255, 255, 255]);
    expect(at(20, 15)).toEqual([255, 255, 255]);
    expect(at(32, 10)).toEqual([0, 0, 0]);
  });

  it("measures the lines of a drawing by the words, and keeps the confident words of a second reading", () => {
    expect(ruleLength([word("STARTER", 0, 95, 0, 12), word("RELAY", 70, 95, 0, 14)])).toBe(42);
    expect(ruleLength([])).toBe(30);
    const read = [paragraph(word("CLICKS", 0, 96), word("ALJ", 60, 51)), paragraph(word("Al", 0, 42))];
    expect(
      keepWords(read, (item) => item.confidence >= 85).map((item) => item.lines[0]?.words.map((w) => w.text)),
    ).toEqual([["CLICKS"]]);
  });

  it("leaves out a word of the second reading that continues a line already read", () => {
    const read = [word("See", 0), word("STARTER", 0, 95, 30, 40)];
    expect(besideRead(word("ext", 30), read)).toBe(true);
    expect(besideRead(word("TURNS", 0, 95, 44, 54), read)).toBe(false);
    expect(besideRead(word("CLICKS", 200), read)).toBe(false);
  });

  it("writes a PNG: signature, size, colour type, then the rows behind a filter byte", () => {
    const file = png(raster);
    expect(Array.from(file.subarray(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(file.subarray(12, 16).toString("latin1")).toBe("IHDR");
    expect([file.readUInt32BE(16), file.readUInt32BE(20), file[24], file[25]]).toEqual([2, 1, 8, 2]);
    // chunk CRC, checked against the one of Node
    expect(file.readUInt32BE(29)).toBe(crc32(file.subarray(12, 29)));
    const length = file.readUInt32BE(33);
    expect(Array.from(inflateSync(file.subarray(41, 41 + length)))).toEqual([0, 255, 0, 0, 0, 0, 255]);
  });
});

/** A page that draws a 40×10 orange banner with a black word in it, and a paragraph of text. */
function bannerDocument(): { bytes: Uint8Array; raster: Raster } {
  const width = 40;
  const height = 10;
  const pixels = new Uint8Array(width * height * 3);
  for (let index = 0; index < width * height; index++) pixels.set([255, 120, 0], index * 3);
  for (let y = 3; y < 7; y++) for (let x = 10; x < 30; x++) pixels.set([0, 0, 0], (y * width + x) * 3);
  const content = "q 160 0 0 40 72 700 cm /Im1 Do Q\nBT /F1 10 Tf 1 0 0 1 72 650 Tm (Keep the forge clean.) Tj ET";
  const bytes = pdfFile([
    "<</Type /Catalog /Pages 2 0 R>>",
    "<</Type /Pages /Kids [3 0 R] /Count 1>>",
    "<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> /XObject << /Im1 6 0 R >> >> /Contents 4 0 R>>",
    stream(content),
    simpleFont("ForgeSans"),
    {
      dict: `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode`,
      data: deflateSync(pixels),
    },
  ]);
  return { bytes, raster: { width, height, channels: 3, pixels } };
}

function bannerText(raster: Raster): PictureText {
  const box = { x0: 10, y0: 3, x1: 30, y1: 7 };
  return {
    width: raster.width,
    height: raster.height,
    paragraphs: [{ box, lines: [{ box, words: [{ text: "DANGER", confidence: 96, box }] }] }],
  };
}

describe("PDF pictures", () => {
  it("decodes a picture to pixels", () => {
    const { bytes, raster } = bannerDocument();
    const document = new PdfDocument(bytes);
    const image = document.get(6);
    expect(image).toBeInstanceOf(PdfStream);
    expect(rasterHash(decodeImage(document, image as PdfStream) as Raster)).toBe(rasterHash(raster));
  });

  it("reads the text of pictures when the source asks for it", () => {
    const { bytes, raster } = bannerDocument();
    const pictures = (hash: string) => (hash === rasterHash(raster) ? bannerText(raster) : undefined);
    const occurrences = pdfReader.read({ file: "a.pdf", bytes, priority: 0, pictures });
    expect(occurrences.map((occurrence) => [occurrence.source, occurrence.location.key, occurrence.context])).toEqual([
      ["Keep the forge clean.", "p1#1", undefined],
      ["DANGER", "picture6#1", "text in a picture"],
    ]);
    expect(pdfReader.read({ file: "a.pdf", bytes, priority: 0 }).map((occurrence) => occurrence.source)).toEqual([
      "Keep the forge clean.",
    ]);
  });

  it("erases the words of a picture and draws the translation over it, under the same object number", () => {
    const { bytes, raster } = bannerDocument();
    const pictures = (hash: string) => (hash === rasterHash(raster) ? bannerText(raster) : undefined);
    const output = pdfWriter.write({
      file: "a.pdf",
      bytes,
      translate: (source) => (source === "DANGER" ? "PÉRIL" : undefined),
      options: { asciiOnly: false, untranslated: "keep-source" },
      languages: { source: "en", target: "fr" },
      fonts: testFonts(),
      pictures,
    });
    expect(output.translated).toBe(1);
    const document = new PdfDocument(output.bytes);
    const form = document.get(6);
    expect(form).toBeInstanceOf(PdfStream);
    expect(document.name((form as PdfStream).dict.get("Subtype"))).toBe("Form");
    expect(text(document.decode(form as PdfStream))).toMatch(/\/TrPicture Do[\s\S]*Tj/);
    // the cleaned picture: the black word is gone, painted with the orange around it
    const resources = document.dict((form as PdfStream).dict.get("Resources"));
    const cleaned = document.resolve(document.dict(resources?.get("XObject"))?.get("TrPicture"));
    const pixels = decodeImage(document, cleaned as PdfStream) as Raster;
    expect(Array.from(pixels.pixels.subarray((5 * 40 + 20) * 3, (5 * 40 + 20) * 3 + 3))).toEqual([255, 120, 0]);
  });

  it("leaves the words of a picture as they are when their translation cannot fit inside it", () => {
    const { bytes, raster } = bannerDocument();
    const pictures = (hash: string) => (hash === rasterHash(raster) ? bannerText(raster) : undefined);
    const write = (translation: string) =>
      pdfWriter.write({
        file: "a.pdf",
        bytes,
        translate: (source) => (source === "DANGER" ? translation : undefined),
        options: { asciiOnly: false, untranslated: "keep-source" },
        languages: { source: "en", target: "fr" },
        fonts: testFonts(),
        pictures,
      });
    expect(write("DANGEREUX").translated).toBe(1);
    const tooLong = write("UN DANGER EXTRÊMEMENT GRAVE ET IMMÉDIAT POUR LA VIE");
    expect(tooLong.translated).toBe(0);
    expect(
      new PdfDocument(tooLong.bytes).name((new PdfDocument(tooLong.bytes).get(6) as PdfStream).dict.get("Subtype")),
    ).toBe("Image");
  });
});
