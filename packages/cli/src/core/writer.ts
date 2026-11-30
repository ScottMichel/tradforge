import type { OutputConfig, SourceFormat } from "./config.js";
import type { PictureTexts } from "./pictures.js";

export interface WriterInput {
  /** Source file path, relative to the project root (for error messages). */
  readonly file: string;
  /** Content of the source file: the writer follows its structure. */
  readonly content: string;
  /** The translation of a source text, or undefined if there is none yet. */
  readonly translate: (source: string) => string | undefined;
  readonly options: Pick<OutputConfig, "asciiOnly" | "untranslated">;
  /** Some formats name the language inside the file (Paradox: "l_english:" becomes "l_french:"). */
  readonly languages: { readonly source: string; readonly target: string };
}

export interface WriterOutput {
  readonly content: string;
  /** Texts replaced by their translation. */
  readonly translated: number;
  /** Texts without translation (kept or left out, depending on the options). */
  readonly untranslated: number;
}

/** A font a document asks for: by PostScript name first, then by family and style. */
export interface FontRequest {
  /** "SegoeUI-Bold", "ArialMT". */
  readonly postScriptName: string;
  /** "SegoeUI", "Arial": spaces do not count. */
  readonly family: string;
  readonly bold: boolean;
  readonly italic: boolean;
}

/** A font file: TrueType, OpenType, or a collection and the index of the font inside it. */
export interface FontFile {
  readonly bytes: Uint8Array;
  readonly index: number;
}

/**
 * Port: the fonts a writer may embed, for formats that draw their text themselves (PDF). The fonts installed on
 * the computer, in practice; a set of test fonts in the tests.
 */
export interface FontSource {
  readonly find: (request: FontRequest) => FontFile | undefined;
}

/** What a binary writer receives: the bytes of the source file instead of its text. */
export interface BinaryWriterInput extends Omit<WriterInput, "content"> {
  readonly bytes: Uint8Array;
  /** Fonts to draw translated text with. Without them, a PDF writer cannot write. */
  readonly fonts?: FontSource;
  /** The text found in pictures, when the source asks for it ("images": true). */
  readonly pictures?: PictureTexts;
}

export interface BinaryWriterOutput extends Omit<WriterOutput, "content"> {
  readonly bytes: Uint8Array;
}

/** Port: writes the translated version of a binary file, as bytes. The output encoding does not apply. */
export interface BinaryWriter {
  readonly format: SourceFormat;
  readonly binary: true;
  readonly write: (input: BinaryWriterInput) => BinaryWriterOutput;
}

/** Port: writes the translated version of a source file. Pure, like the readers: no disk access. */
export interface Writer {
  readonly format: SourceFormat;
  readonly write: (input: WriterInput) => WriterOutput;
}
