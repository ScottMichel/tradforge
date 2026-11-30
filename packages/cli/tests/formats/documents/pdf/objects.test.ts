import { describe, expect, it } from "vitest";
import {
  Lexer,
  PdfName,
  PdfRef,
  PdfStream,
  PdfString,
  parseObject,
  serialize,
} from "../../../../src/formats/documents/pdf/objects.js";

const bytes = (value: string) => new Uint8Array([...value].map((char) => char.charCodeAt(0)));
const latin1 = (value: Uint8Array) => String.fromCharCode(...value);
const parse = (value: string) => parseObject(new Lexer(bytes(value)));

describe("parseObject", () => {
  it("reads numbers, booleans, null and names", () => {
    expect(parse("42")).toBe(42);
    expect(parse("-3.5")).toBe(-3.5);
    expect(parse(".25")).toBe(0.25);
    expect(parse("true")).toBe(true);
    expect(parse("null")).toBe(null);
    expect(parse("/Type")).toEqual(new PdfName("Type"));
    expect(parse("/A#20B")).toEqual(new PdfName("A B"));
  });

  it("reads literal strings with escapes, balanced parentheses and octal codes", () => {
    const value = parse("(a (b) \\(c\\) \\n\\101\\\r\nd)");
    expect(value).toBeInstanceOf(PdfString);
    expect(latin1((value as PdfString).bytes)).toBe("a (b) (c) \nAd");
  });

  it("reads a raw end of line inside a string as a line feed", () => {
    expect(latin1((parse("(a\r\nb\rc)") as PdfString).bytes)).toBe("a\nb\nc");
  });

  it("reads hexadecimal strings, with an odd last digit padded by zero", () => {
    expect([...(parse("<48 65 6>") as PdfString).bytes]).toEqual([0x48, 0x65, 0x60]);
  });

  it("reads arrays, dictionaries and references", () => {
    const value = parse("<< /Kids [3 0 R 12 0 R] /Count 2 /Box [0 0 612 792] >>");
    expect(value).toBeInstanceOf(Map);
    const dict = value as Map<string, unknown>;
    expect(dict.get("Kids")).toEqual([new PdfRef(3, 0), new PdfRef(12, 0)]);
    expect(dict.get("Count")).toBe(2);
    expect(dict.get("Box")).toEqual([0, 0, 612, 792]);
  });

  it("skips comments", () => {
    expect(parse("% a comment\n[1 % another\n 2]")).toEqual([1, 2]);
  });

  it("reads a stream after its dictionary, with its declared length", () => {
    const lexer = new Lexer(bytes("<< /Length 5 >>\r\nstream\r\nhello\r\nendstream"));
    const value = parseObject(lexer, { streams: true });
    expect(value).toBeInstanceOf(PdfStream);
    expect(latin1((value as PdfStream).raw)).toBe("hello");
  });

  it("finds the end of a stream whose length is wrong or indirect", () => {
    const lexer = new Lexer(bytes("<< /Length 9 0 R >>\nstream\nabc def\nendstream"));
    const value = parseObject(lexer, { streams: true, length: () => undefined });
    expect(latin1((value as PdfStream).raw)).toBe("abc def");
  });
});

describe("serialize", () => {
  it("writes back what it reads", () => {
    const source = "<</Kids [3 0 R] /Name /A#20B /Text (a\\(b\\)) /Hex <00FF> /N -1.5 /B true /Z null>>";
    const value = parse(source);
    expect(latin1(serialize(value))).toBe(
      "<</Kids [3 0 R] /Name /A#20B /Text (a\\(b\\)) /Hex <00ff> /N -1.5 /B true /Z null>>",
    );
  });

  it("writes numbers without exponent and with at most 5 decimals", () => {
    expect(latin1(serialize([0.000001, 1 / 3, 1e21]))).toBe("[0 0.33333 1000000000000000000000]");
  });

  it("writes a stream with its length", () => {
    const stream = new PdfStream(new Map([["Filter", new PdfName("FlateDecode")]]), bytes("abc"));
    expect(latin1(serialize(stream))).toBe("<</Filter /FlateDecode /Length 3>>\nstream\nabc\nendstream");
  });
});
