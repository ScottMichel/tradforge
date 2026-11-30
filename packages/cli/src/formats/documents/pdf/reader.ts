import { type BinaryReader, ReadError } from "../../../core/reader.js";
import type { Occurrence } from "../../../core/types.js";
import { type Block, type DocumentText, isTranslatable, readDocumentText } from "./blocks.js";
import { PdfDocument, PdfError } from "./document.js";
import { PdfFilterError } from "./filters.js";
import { PdfSyntaxError } from "./objects.js";
import { picturesWithText } from "./pictures.js";

const HINTS: Record<string, string> = {
  H: "heading",
  H1: "heading",
  H2: "heading",
  H3: "heading",
  H4: "heading",
  H5: "heading",
  H6: "heading",
  Title: "heading",
  LBody: "list item",
  LI: "list item",
  TD: "table cell",
  TH: "table header cell",
  TOCI: "table of contents entry",
  Caption: "caption",
  Note: "note",
  Artifact: "page header or footer",
};

/** Opens a PDF, its errors worded as read errors of the file. */
export function openPdf(file: string, bytes: Uint8Array): { document: PdfDocument; text: DocumentText } {
  try {
    const document = new PdfDocument(bytes);
    return { document, text: readDocumentText(document) };
  } catch (error) {
    if (error instanceof PdfError || error instanceof PdfSyntaxError || error instanceof PdfFilterError) {
      throw new ReadError(file, error.message, { cause: error });
    }
    throw error;
  }
}

export function isHeading(block: Block): boolean {
  return HINTS[block.type] === "heading";
}

/**
 * Reads the text of a PDF: one text per paragraph, heading, list item or table cell, in reading order. Headings open
 * a new section, translated together. A PDF without any text is probably a scan: it has nothing to translate.
 */
export const pdfReader: BinaryReader = {
  format: "pdf",
  binary: true,
  read({ file, bytes, priority, context, pictures }) {
    const { document, text } = openPdf(file, bytes);
    const occurrences: Occurrence[] = [];
    let section = 0;
    for (const block of text.blocks) {
      if (!isTranslatable(block)) continue;
      if (isHeading(block)) section++;
      const hints = [context, HINTS[block.type]].filter((hint) => hint !== undefined && hint !== "");
      occurrences.push({
        source: block.source,
        location: { file, key: block.key },
        priority,
        ...(hints.length > 0 ? { context: hints.join(" | ") } : {}),
        group: `${file}#${section}`,
      });
    }
    if (pictures !== undefined) {
      for (const { image, segments } of picturesWithText(document, document.pages(), pictures)) {
        segments.forEach((segment, index) => {
          occurrences.push({
            source: segment.source,
            location: { file, key: `picture${image.ref.num}#${index + 1}` },
            priority,
            context: [context, "text in a picture"].filter((hint) => hint !== undefined && hint !== "").join(" | "),
            group: `${file}#picture${image.ref.num}`,
          });
        });
      }
    }
    return occurrences;
  },
};
