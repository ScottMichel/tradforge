import type { FormatDescriptor } from "../../format.js";
import { documentSuggestion } from "../../project/detection.js";
import { decodedImages } from "./images.js";
import { openPdf, pdfReader } from "./reader.js";
import { pdfWriter } from "./writer.js";

/** PDF documents: the text is taken out of the pages and the translation drawn in its place. */
export const pdfFormat: FormatDescriptor = {
  id: "pdf",
  category: "documents",
  reader: pdfReader,
  writer: pdfWriter,
  extensions: [".pdf"],
  // the tags that stand for a format other than the main one of a paragraph (<g1>)
  placeholders: ["markup"],
  detect: (context) => documentSuggestion("pdf", context),
  pictures: (file, bytes) => {
    const { document } = openPdf(file, bytes);
    return decodedImages(document, document.pages()).map(({ hash, raster }) => ({ hash, raster }));
  },
};
