import { describe, expect, it } from "vitest";
import type { TextStyle } from "../../../../src/formats/documents/pdf/blocks.js";
import type { DrawFont } from "../../../../src/formats/documents/pdf/embed.js";
import type { PdfFont } from "../../../../src/formats/documents/pdf/fonts.js";
import { type Frame, layOut, styledLetters } from "../../../../src/formats/documents/pdf/layout.js";
import { TrueTypeFont } from "../../../../src/formats/shared/fonts/truetype.js";
import { SANS } from "./fixture.js";

const font: PdfFont = {
  name: "ForgeSans",
  family: "ForgeSans",
  bold: false,
  italic: false,
  ascent: 0.8,
  descent: -0.2,
  vertical: false,
  decode: () => [],
};
const styles: TextStyle[] = [
  { font, size: 10, fill: { ops: "0 g" } },
  { font, size: 10, fill: { ops: "1 0 0 rg" } },
];
const draw = (): DrawFont => ({ resource: "TrF1", font: new TrueTypeFont(SANS), used: new Map() });

/** A frame of `lines` lines from x 0 to `width`, each glyph 5 wide at size 10. */
function frame(overrides: Partial<Frame> = {}): Frame {
  return {
    baselines: [100],
    firstLeft: 0,
    left: 0,
    right: 100,
    align: "left",
    leading: 12,
    ascent: 8,
    descent: -2,
    limit: 98,
    ...overrides,
  };
}

const lineTexts = (layout: ReturnType<typeof layOut>) =>
  layout?.lines.map((line) => line.pieces.flatMap((piece) => piece.glyphs.map((glyph) => glyph.text)).join(""));

describe("styledLetters", () => {
  it("reads the style of each letter from the tags", () => {
    expect(styledLetters("a<g1>b</g1>c", 2)?.map((letter) => letter.style)).toEqual([0, 1, 0]);
  });

  it("refuses unknown or unbalanced tags", () => {
    expect(styledLetters("a<g2>b</g2>", 2)).toBeUndefined();
    expect(styledLetters("a<g1>b", 2)).toBeUndefined();
  });
});

describe("layOut", () => {
  it("keeps the size when the translation fits", () => {
    const font = draw();
    const layout = layOut("short text", styles, [[font], [font]], [frame()]);
    expect(layout?.scale).toBe(1);
    expect(lineTexts(layout)).toEqual(["short text"]);
    expect(layout?.lines[0]?.y).toBe(100);
  });

  it("breaks lines into the free space below before making the text smaller", () => {
    const font = draw();
    const layout = layOut("one two three four five six", styles, [[font], [font]], [frame({ right: 70, limit: 70 })]);
    expect(layout?.scale).toBe(1);
    expect(lineTexts(layout)).toEqual(["one two three", "four five six"]);
    expect(layout?.lines.map((line) => line.y)).toEqual([100, 88]);
  });

  it("makes the text smaller when there is no room below", () => {
    const font = draw();
    const layout = layOut("one two three four", styles, [[font], [font]], [frame({ right: 70 })]);
    expect(layout?.scale).toBeLessThan(1);
    expect(layout?.overflow).toBe(false);
    expect(layout?.lines).toHaveLength(1);
  });

  it("says when the text overflows even at the smallest size", () => {
    const font = draw();
    const layout = layOut(
      "a very long translation that cannot fit at all",
      styles,
      [[font], [font]],
      [frame({ right: 30 })],
    );
    expect(layout?.overflow).toBe(true);
  });

  it("centres, aligns right, and justifies every line but the last", () => {
    const font = draw();
    const centred = layOut("ab", styles, [[font], [font]], [frame({ align: "center" })]);
    expect(centred?.lines[0]?.x).toBe(45);
    const right = layOut("ab", styles, [[font], [font]], [frame({ align: "right" })]);
    expect(right?.lines[0]?.x).toBe(90);
    const justified = layOut(
      "aa bb cc dd ee ff",
      styles,
      [[font], [font]],
      [frame({ align: "justify", right: 42, limit: 0 })],
    );
    expect(justified?.lines[0]?.spaceExtra).toBeGreaterThan(0);
    expect(justified?.lines[justified.lines.length - 1]?.spaceExtra).toBe(0);
  });

  it("draws tagged text in its own style, and records the glyphs to embed", () => {
    const font = draw();
    const layout = layOut("a <g1>b</g1>", styles, [[font], [font]], [frame()]);
    expect(layout?.lines[0]?.pieces.map((piece) => piece.style)).toEqual([0, 1]);
    expect([...font.used.values()].sort()).toEqual([" ", "a", "b"]);
  });

  it("fills a dot leader up to the page number", () => {
    const font = draw();
    const layout = layOut("Title", styles, [[font], [font]], [frame({ leader: 80, right: 65 })]);
    expect(lineTexts(layout)?.[0]).toMatch(/^Title \.+$/);
  });
});
