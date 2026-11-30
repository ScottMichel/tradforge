import { isWhite, Lexer, type PdfObject, parseToken } from "./objects.js";

/** One operation of a content stream: "0 0 1 rg", "[(Hel) 20 (lo)] TJ"... with its place in the stream. */
export interface Operation {
  readonly operator: string;
  readonly operands: readonly PdfObject[];
  /** Byte offset of the first operand (or of the operator when there is none). */
  readonly start: number;
  /** Byte offset just after the operator. */
  readonly end: number;
}

/**
 * Splits a content stream into operations. An inline image (BI ... ID data EI) is one operation, "BI", whose data is
 * skipped: it is binary and may contain anything.
 */
export function parseContent(bytes: Uint8Array): Operation[] {
  const operations: Operation[] = [];
  const lexer = new Lexer(bytes);
  let operands: PdfObject[] = [];
  let start = -1;
  for (;;) {
    lexer.skipWhite();
    const at = lexer.pos;
    const token = lexer.next();
    if (token.kind === "eof") break;
    if (start < 0) start = at;
    if (token.kind === "keyword" && token.value !== "true" && token.value !== "false" && token.value !== "null") {
      if (token.value === "BI") {
        skipInlineImage(lexer);
      }
      operations.push({ operator: token.value, operands, start, end: lexer.pos });
      operands = [];
      start = -1;
      continue;
    }
    if (token.kind === "]" || token.kind === ">>" || token.kind === "}" || token.kind === "{") continue;
    operands.push(parseToken(lexer, token));
  }
  return operations;
}

/** Moves past "ID <data> EI": the data ends at an EI between white space. */
function skipInlineImage(lexer: Lexer): void {
  const { bytes } = lexer;
  for (;;) {
    const token = lexer.next();
    if (token.kind === "eof") return;
    if (token.kind === "keyword" && token.value === "ID") break;
  }
  let at = lexer.pos + 1; // one white-space byte after ID
  while (at + 1 < bytes.length) {
    if (
      bytes[at] === 69 &&
      bytes[at + 1] === 73 &&
      isWhite(bytes[at - 1]) &&
      (at + 2 >= bytes.length || isWhite(bytes[at + 2]))
    ) {
      lexer.pos = at + 2;
      return;
    }
    at++;
  }
  lexer.pos = bytes.length;
}
