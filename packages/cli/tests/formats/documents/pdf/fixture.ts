import { deflateSync } from "node:zlib";
import type { FontFile, FontRequest, FontSource } from "../../../../src/core/writer.js";
import { buildTestFont } from "../../../../src/formats/shared/fonts/truetype.js";

/** Small PDF files written for the tests, with our own texts. */

const encoder = new TextEncoder();
export const latin1 = (text: string) => Uint8Array.from([...text].map((char) => char.charCodeAt(0) & 0xff));
export const text = (bytes: Uint8Array) => String.fromCharCode(...bytes);

export type ObjectBody = string | { readonly dict: string; readonly data: Uint8Array };

function concat(parts: readonly Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

/** A PDF file from its objects (numbered from 1), with a classic cross-reference table. */
export function pdfFile(objects: readonly ObjectBody[], trailer = "/Root 1 0 R"): Uint8Array {
  const parts: Uint8Array[] = [latin1("%PDF-1.7\n%âãÏÓ\n")];
  let offset = parts[0]?.length ?? 0;
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(offset);
    const bytes =
      typeof body === "string"
        ? latin1(`${index + 1} 0 obj\n${body}\nendobj\n`)
        : concat([
            latin1(`${index + 1} 0 obj\n<<${body.dict} /Length ${body.data.length}>>\nstream\n`),
            body.data,
            latin1("\nendstream\nendobj\n"),
          ]);
    parts.push(bytes);
    offset += bytes.length;
  });
  const rows = offsets.map((value) => `${String(value).padStart(10, "0")} 00000 n\r\n`).join("");
  parts.push(
    latin1(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f\r\n${rows}trailer\n<</Size ${objects.length + 1} ${trailer}>>\nstartxref\n${offset}\n%%EOF\n`,
    ),
  );
  return concat(parts);
}

/** Every character the test documents and their translations use. */
const CHARACTERS =
  " !\"'(),-./0123456789:;?ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyzàâçéèêëîïôùûü«»’–\u{a0}\u{202f}";

export const SANS = buildTestFont({ postScriptName: "ForgeSans", family: "Forge Sans", characters: CHARACTERS });
export const SANS_BOLD = buildTestFont({
  postScriptName: "ForgeSans-Bold",
  family: "Forge Sans",
  characters: CHARACTERS,
  bold: true,
});

/** A font source with the two test fonts, recording what was asked. */
export function testFonts(): FontSource & { readonly requests: FontRequest[] } {
  const requests: FontRequest[] = [];
  const files: Record<string, FontFile> = {
    forgesans: { bytes: SANS, index: 0 },
    "forgesans-bold": { bytes: SANS_BOLD, index: 0 },
  };
  return {
    requests,
    find(request) {
      requests.push(request);
      return files[request.postScriptName.toLowerCase()];
    },
  };
}

/** A simple font of the document: every glyph 500 units wide, as the test font draws them. */
export function simpleFont(name: string): string {
  const widths = Array.from({ length: 224 }, () => 500).join(" ");
  return `<</Type /Font /Subtype /TrueType /BaseFont /${name} /FirstChar 32 /LastChar 255 /Widths [${widths}] /Encoding /WinAnsiEncoding /FontDescriptor << /Type /FontDescriptor /FontName /${name} /Flags 32 /Ascent 800 /Descent -200 >> >>`;
}

export function stream(content: string, compress = false): { dict: string; data: Uint8Array } {
  const data = latin1(content);
  return compress ? { dict: "/Filter /FlateDecode", data: deflateSync(data) } : { dict: "", data };
}

/**
 * A one-page document, untagged: a heading, a paragraph of two lines, a numbered step and a table of contents
 * entry. Fonts: F1 regular, F2 bold.
 */
export function plainDocument(): Uint8Array {
  const content = [
    "BT /F2 16 Tf 1 0 0 1 72 720 Tm (The Cold Forge) Tj ET",
    "BT /F1 10 Tf 1 0 0 1 72 690 Tm (Light the fire before ) Tj ET",
    "BT /F1 10 Tf 1 0 0 1 72 678 Tm (you open the gate.) Tj ET",
    "BT /F1 10 Tf 1 0 0 1 72 640 Tm (1.) Tj 1 0 0 1 90 640 Tm (Fill the ) Tj /F2 10 Tf (water) Tj /F1 10 Tf ( tank.) Tj ET",
    "BT /F1 10 Tf 1 0 0 1 72 600 Tm (Bellows ........ 12) Tj ET",
  ].join("\n");
  return pdfFile([
    "<</Type /Catalog /Pages 2 0 R /Lang (en-GB)>>",
    "<</Type /Pages /Kids [3 0 R] /Count 1>>",
    "<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R>>",
    stream(content, true),
    simpleFont("ForgeSans"),
    simpleFont("ForgeSans-Bold"),
  ]);
}

/** The same kind of page, tagged as Word tags it: a heading and two paragraphs, each line in its own marked content. */
export function taggedDocument(): Uint8Array {
  const content = [
    "/Artifact BMC BT /F1 9 Tf 1 0 0 1 300 40 Tm (7) Tj ET EMC",
    "/H1 <</MCID 0>> BDC BT /F2 16 Tf 1 0 0 1 72 720 Tm (Smelting) Tj ET EMC",
    "/Span <</MCID 1 /Lang (en-GB)>> BDC BT /F1 10 Tf 1 0 0 1 72 690 Tm (Heat the ore ) Tj ET EMC",
    "/Span <</MCID 2 /Lang (en-GB)>> BDC BT /F1 10 Tf 1 0 0 1 72 678 Tm (slowly.) Tj ET EMC",
    "/P <</MCID 3>> BDC BT /F1 10 Tf 1 0 0 1 72 650 Tm (Pour it out.) Tj ET EMC",
  ].join("\n");
  return pdfFile([
    "<</Type /Catalog /Pages 2 0 R /StructTreeRoot 7 0 R /MarkInfo <</Marked true>> /Lang (en-GB)>>",
    "<</Type /Pages /Kids [3 0 R] /Count 1>>",
    "<</Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R /StructParents 0>>",
    stream(content),
    simpleFont("ForgeSans"),
    simpleFont("ForgeSans-Bold"),
    "<</Type /StructTreeRoot /K [8 0 R] /ParentTree 12 0 R /RoleMap << /Title /H1 >>>>",
    "<</Type /StructElem /S /Document /P 7 0 R /K [9 0 R 10 0 R 11 0 R]>>",
    "<</Type /StructElem /S /Title /P 8 0 R /Pg 3 0 R /K [0]>>",
    "<</Type /StructElem /S /P /P 8 0 R /Pg 3 0 R /K [1 2]>>",
    "<</Type /StructElem /S /P /P 8 0 R /Pg 3 0 R /K [3]>>",
    "<</Nums [0 [9 0 R 10 0 R 10 0 R 11 0 R]]>>",
  ]);
}

export { encoder };
