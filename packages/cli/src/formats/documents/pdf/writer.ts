import { deflateSync } from "node:zlib";
import type { BinaryWriter } from "../../../core/writer.js";
import { type Block, isTranslatable } from "./blocks.js";
import { drawPart, newEdits, type PageEdits, placePart, rewriteContent } from "./compose.js";
import { type DrawFont, FontSet, fontObjects } from "./embed.js";
import { framesOf, pageSpaces } from "./frames.js";
import { layOut } from "./layout.js";
import { latin1Bytes, type PdfDict, PdfName, PdfRef, PdfStream, PdfString } from "./objects.js";
import { pictureObjects, picturesWithText, type RewrittenPicture, rewritePicture } from "./pictures.js";
import { openPdf } from "./reader.js";
import { PdfUpdate } from "./update.js";

/** The font family most paragraphs of the document use: the text of pictures is drawn with it. */
function mainFamily(blocks: readonly Block[]): string {
  const counts = new Map<string, number>();
  for (const block of blocks) {
    const family = block.styles[0]?.font.family;
    if (family !== undefined) counts.set(family, (counts.get(family) ?? 0) + block.source.length);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Arial";
}

export class PdfWriteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PdfWriteError";
  }
}

/**
 * Writes a translated PDF: each translated block is taken out of its page and its translation drawn in its place,
 * with the fonts of the document (found among the installed fonts and embedded as subsets), its colours and its
 * alignment, smaller when it needs more room than the original. Pictures, drawings, links and the structure tree
 * are kept, as an incremental update of the original file. The document language becomes the target language.
 */
export const pdfWriter: BinaryWriter = {
  format: "pdf",
  binary: true,
  write({ file, bytes, translate, languages, fonts, pictures }) {
    const { document, text } = openPdf(file, bytes);
    let translated = 0;
    let untranslated = 0;
    const pages = document.pages();
    const blocks = text.blocks.filter(isTranslatable);
    const wanted = blocks.map((block) => ({ block, translation: translate(block.source) }));
    const withText = pictures !== undefined ? picturesWithText(document, pages, pictures) : [];
    const pictureSources = withText.flatMap((picture) => picture.segments.map((segment) => segment.source));
    if (
      !wanted.some(({ translation }) => translation !== undefined) &&
      !pictureSources.some((source) => translate(source) !== undefined)
    ) {
      return { bytes, translated: 0, untranslated: blocks.length + pictureSources.length };
    }
    if (fonts === undefined) throw new PdfWriteError(`${file}: no fonts to draw the translation with`);
    if (document.repaired) {
      throw new PdfWriteError(
        `${file}: the file is damaged (its cross-reference table was rebuilt); save it again with a PDF tool first`,
      );
    }

    const spaces = pageSpaces(text, pages);
    const fontSet = new FontSet(fonts);
    const edits = new Map<number, PageEdits>();
    for (const { block, translation } of wanted) {
      if (translation === undefined) {
        untranslated++;
        continue;
      }
      const frames = framesOf(block, spaces);
      const chains = block.styles.map((style) => fontSet.chain(style.font));
      if (chains.some((chain) => chain.length === 0)) {
        throw new PdfWriteError(
          `${file}: no installed font can draw the translation (looked for ${[...fontSet.missing].join(", ")} and common fonts such as Arial or DejaVu Sans)`,
        );
      }
      const layout = frames !== undefined ? layOut(translation, block.styles, chains, frames) : undefined;
      const drawings =
        layout?.lines !== undefined
          ? block.parts.map((part, index) => {
              const first = part.cuts.find((cut) => cut.from < cut.to);
              const lines = layout.lines.filter((line) => line.part === index);
              return first === undefined ? undefined : drawPart(lines, block.styles, first.run.ctm);
            })
          : [];
      if (layout === undefined || drawings.some((drawing) => drawing === undefined)) {
        untranslated++;
        continue;
      }
      block.parts.forEach((part, index) => {
        let pageEdits = edits.get(part.page);
        if (pageEdits === undefined) {
          pageEdits = newEdits();
          edits.set(part.page, pageEdits);
        }
        placePart(text.pages[part.page] as (typeof text.pages)[number], pageEdits, part, drawings[index] as string);
      });
      translated++;
    }
    if (fontSet.fonts.every((font) => font.used.size === 0) && translated > 0) {
      throw new PdfWriteError(
        `${file}: no installed font can draw the translation (looked for ${[...fontSet.missing].join(", ")} and common fonts)`,
      );
    }

    // the text of pictures, drawn with the main family of the document
    const rewritten: RewrittenPicture[] = [];
    const family = mainFamily(blocks);
    for (const picture of withText) {
      const result = rewritePicture(picture, translate, fontSet, family);
      if (result === undefined) {
        untranslated += picture.segments.length;
        continue;
      }
      rewritten.push(result);
      translated += result.translated;
      untranslated += result.untranslated;
    }

    const update = new PdfUpdate(document);
    const used = fontSet.fonts.filter((font) => font.used.size > 0);
    const fontRefs = new Map<DrawFont, PdfRef>(used.map((font) => [font, update.allocate()]));

    for (const [pageIndex, pageEdits] of edits) {
      const page = pages[pageIndex];
      const content = text.pages[pageIndex];
      if (page === undefined || content === undefined) continue;
      const data = rewriteContent(content, pageEdits, languages.target);
      const contentRef = update.allocate();
      update.set(contentRef, new PdfStream(new Map([["Filter", new PdfName("FlateDecode")]]), deflateSync(data)));

      // the page uses its own copy of its resources, with the new fonts
      const resources: PdfDict = new Map(page.resources);
      const pageFonts: PdfDict = new Map(document.dict(page.resources.get("Font")) ?? []);
      for (const [font, ref] of fontRefs) pageFonts.set(font.resource, ref);
      resources.set("Font", pageFonts);
      const dict: PdfDict = new Map(page.dict);
      dict.set("Contents", contentRef);
      dict.set("Resources", resources);
      update.set(page.ref, dict);
    }
    for (const [font, ref] of fontRefs) {
      for (const [objectRef, value] of fontObjects(font, ref, () => update.allocate())) update.set(objectRef, value);
    }
    // a picture becomes a form XObject under its own number: every page that draws it shows the translation
    const fontsByName = new Map([...fontRefs].map(([font, ref]) => [font.resource, ref]));
    for (const picture of rewritten) {
      for (const [ref, value] of pictureObjects(picture, picture.image.ref, update.allocate(), fontsByName)) {
        update.set(ref, value);
      }
    }

    // the document now speaks the target language
    const root = document.trailer.get("Root");
    if (root instanceof PdfRef) {
      const catalog: PdfDict = new Map(document.catalog());
      catalog.set("Lang", new PdfString(latin1Bytes(languages.target)));
      update.set(root, catalog);
    }
    return { bytes: update.write(), translated, untranslated };
  },
};
