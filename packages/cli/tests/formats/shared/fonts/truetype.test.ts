import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { buildTestFont, readFontNames, TrueTypeFont } from "../../../../src/formats/shared/fonts/truetype.js";
import { folderFonts, fontKey } from "../../../../src/storage/fonts.js";

const sans = buildTestFont({ postScriptName: "ForgeSans", family: "Forge Sans", characters: "abc é" });
const bold = buildTestFont({ postScriptName: "ForgeSans-Bold", family: "Forge Sans", characters: "abc", bold: true });

describe("TrueTypeFont", () => {
  it("reads names, metrics, the character map and the widths", () => {
    const font = new TrueTypeFont(sans);
    expect(font.names).toEqual({ postScriptName: "ForgeSans", family: "Forge Sans", subfamily: "Regular" });
    expect(font.unitsPerEm).toBe(1000);
    expect(font.ascent).toBe(800);
    expect(font.glyph("é".codePointAt(0) as number)).toBeGreaterThan(0);
    expect(font.glyph("z".codePointAt(0) as number)).toBe(0);
    expect(font.advance(font.glyph(97))).toBe(500);
    expect(font.embeddable).toBe(true);
    expect(new TrueTypeFont(bold).bold).toBe(true);
  });

  it("subsets a font: same glyph numbers, only the glyphs asked for drawn", () => {
    const font = new TrueTypeFont(sans);
    const a = font.glyph(97);
    const subset = new TrueTypeFont(font.subset([a]));
    expect(subset.numGlyphs).toBe(font.numGlyphs);
    expect(subset.advance(a)).toBe(500);
    expect(subset.bytes.length).toBeLessThan(sans.length);
  });

  it("reads only the names, as the font index of a computer does", () => {
    expect(readFontNames(bold)).toEqual([
      { postScriptName: "ForgeSans-Bold", family: "Forge Sans", subfamily: "Bold" },
    ]);
  });
});

describe("folderFonts", () => {
  let folder = "";
  afterEach(() => rmSync(folder, { recursive: true, force: true }));

  it("finds a font by PostScript name, then by family and style", () => {
    folder = mkdtempSync(path.join(os.tmpdir(), "tradforge-fonts-"));
    writeFileSync(path.join(folder, "forge.ttf"), sans);
    writeFileSync(path.join(folder, "forge-bold.ttf"), bold);
    writeFileSync(path.join(folder, "broken.ttf"), "not a font");
    const fonts = folderFonts([folder]);
    expect(fonts.find({ postScriptName: "ForgeSans-Bold", family: "x", bold: true, italic: false })?.bytes.length).toBe(
      bold.length,
    );
    const byFamily = fonts.find({ postScriptName: "ForgeSans-Black", family: "ForgeSans", bold: true, italic: false });
    expect(byFamily?.bytes.length).toBe(bold.length);
    expect(fonts.find({ postScriptName: "Missing", family: "Missing", bold: false, italic: false })).toBeUndefined();
  });

  it("ignores spaces, hyphens and case in names", () => {
    expect(fontKey("Segoe UI")).toBe(fontKey("SegoeUI"));
  });
});
