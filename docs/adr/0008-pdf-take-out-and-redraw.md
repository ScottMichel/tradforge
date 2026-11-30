# 8. PDF: take the text out and draw the translation in its place

- Status: accepted
- Date: 2026-11-29

## Context

Every other format describes content: a paragraph, a key, a cell. A PDF describes a drawing: "this glyph of this
font at (72, 540)". It has no paragraphs, nobody lays its text out again when it changes, and its fonts are usually
embedded as subsets: the glyph for "é" is often missing from a document written in English. Three approaches were
weighed:

- replace the strings of the text operators in place: missing glyphs, translations running over the next lines, and
  sentences split across dozens of operators;
- export the text to another format (Word, Markdown): simple, but the output is no longer the document;
- take the text out of the page and draw the translation in its place, as the document translation services do.

The test case was a 1,556-page motorcycle service manual exported by Word: tagged, with Segoe UI and Calibri subsets,
pictures on most pages and tables drawn as clipped cells.

## Decision

- **Take out and redraw.** The text-showing operations of each translated block are removed from the content stream;
  when something after them in the same text object depends on where they ended, a TJ adjustment of their exact
  width takes their place, so that no source text stays hidden in the page. The translation is drawn right after the
  text object, in the same graphics state (transformation, clipping, marked content).
- **Blocks from the structure tree.** A tagged PDF says which marked content belongs to which paragraph, heading,
  list item or cell; untagged text is grouped by position. List labels and the page numbers of a table of contents
  stay on the page; the dots of a leader are drawn again to fit the new title.
- **The document's own fonts.** They are found among the installed fonts by PostScript name, then family and style,
  through a `FontSource` port (the writer stays pure), and embedded as TrueType subsets (Type0, Identity-H) that keep
  their glyph numbers, with a ToUnicode map so that the translation can be searched and copied. A character the font
  lacks is drawn with the first fallback font that has it.
- **Nothing moves.** A translation uses the original lines, then the free space below its block (down to the next
  text, picture or border), then gets smaller, down to 60 %. Reflowing a whole page is left for later.
- **An incremental update.** The source bytes are kept, and the new objects appended with a cross-reference section
  of the same kind as the last one (table or stream). Pictures, links, bookmarks and the structure tree are
  untouched.
- **No dependency.** The PDF objects, cross-reference tables and streams, object streams, filters, fonts, CMaps and
  TrueType subsets are read and written by tradforge itself (see ADR 0002).

## Consequences

- The output looks like the source: same fonts, colours, alignment, underlines and pictures; checked with qpdf
  (structure) and MuPDF (rendering, extracted text) on the 1,556-page manual.
- Text without shaping (Arabic, Indic scripts) is not drawn correctly yet; for text drawn as a picture, see below.
- The fonts of the document must be installed on the computer that builds the translation, or a common font replaces
  them.
- Links keep their clickable area even when the text under them changes length.

## Addendum: text in pictures

Manuals draw warnings, diagram labels and flowcharts as pictures. With `"images": true` on a source:

- **Reading.** Each picture is decoded to pixels (8-bit gray, RGB, ICC and indexed colours) and read by a
  `TextRecognizer` port. The pictures of the project are read before extraction, once each (keyed by the hash of
  their pixels), and kept in `pictures.json` of the work directory, so the reader and writer stay pure and a run
  never reads a picture twice. Small pictures are enlarged (bilinear, long side about 3,000 pixels, at most 4 times)
  before recognition: letters 9 pixels high are not read otherwise.
- **Filtering.** Only confident words with letters are kept; measures (`35Nm`), short codes (`BK`) and icons read as
  a letter stay in the picture. Words close enough are grouped into one text, a line is split at a wide gap.
- **Writing.** The image object is replaced, under the same number, by a form that draws a copy of the picture with
  the words erased (filled with the median colour of the ring around each word), then the translation as real
  text (searchable), in the ink colour, size and weight measured in the picture. Every page that uses the picture
  gets the translation.
- **An optional dependency.** Text recognition is tesseract.js (Apache 2.0, WebAssembly, no native binary, no
  download while translating: the language data comes from an `@tesseract.js-data` package). It is an optional peer
  dependency, loaded only when a source asks for it: an exception to the "no dependency" rule of ADR 0002, because
  recognizing text is a research field of its own, not a file format.
- **Limits.** JPEG pictures (photos) are not handled yet; a translation longer than the word it replaces gets
  smaller within the same box.
