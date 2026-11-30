import type { PixelBox, Raster } from "./pictures.js";

/** Small tools on the pixels of a picture, shared by the reading of its text and the writing of its translation. */

export type Color = readonly number[];

export function pixelAt(raster: Raster, x: number, y: number): Color {
  const at = (y * raster.width + x) * raster.channels;
  return Array.from(raster.pixels.subarray(at, at + raster.channels));
}

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)] as number;
}

export function medianColor(colors: readonly Color[], channels: number): Color {
  return Array.from({ length: channels }, (_, channel) => median(colors.map((color) => color[channel] ?? 0)));
}

/** A box grown by a margin, in whole pixels inside the picture. */
export function clampBox(box: PixelBox, raster: Raster, margin: number): PixelBox {
  return {
    x0: Math.max(0, Math.floor(box.x0 - margin)),
    y0: Math.max(0, Math.floor(box.y0 - margin)),
    x1: Math.min(raster.width, Math.ceil(box.x1 + margin)),
    y1: Math.min(raster.height, Math.ceil(box.y1 + margin)),
  };
}

/** The colour around a box: the ring of pixels just outside it. */
export function backgroundOf(raster: Raster, box: PixelBox): Color {
  const outer = clampBox(box, raster, 4);
  const inner = clampBox(box, raster, 1);
  const colors: Color[] = [];
  for (let y = outer.y0; y < outer.y1; y++) {
    for (let x = outer.x0; x < outer.x1; x++) {
      if (x >= inner.x0 && x < inner.x1 && y >= inner.y0 && y < inner.y1) continue;
      colors.push(pixelAt(raster, x, y));
    }
  }
  return medianColor(colors, raster.channels);
}

/** How far apart two colours are, 0 to 255. */
export const colorDistance = (a: Color, b: Color): number =>
  a.reduce((total, value, index) => total + Math.abs(value - (b[index] ?? 0)), 0) / a.length;

/** A pixel this far from the background is ink. */
const INK = 60;

/**
 * A box narrowed, top and bottom, to the rows that hold ink: a recognizer often gives words a box much higher than
 * their letters.
 */
export function tighten(raster: Raster, box: PixelBox): PixelBox {
  const background = backgroundOf(raster, box);
  const area = clampBox(box, raster, 0);
  const inked = (y: number) => {
    for (let x = area.x0; x < area.x1; x++) if (colorDistance(pixelAt(raster, x, y), background) > INK) return true;
    return false;
  };
  let y0 = area.y0;
  let y1 = area.y1;
  while (y0 < y1 - 1 && !inked(y0)) y0++;
  while (y1 - 1 > y0 && !inked(y1 - 1)) y1--;
  return y1 - y0 >= 0.3 * (area.y1 - area.y0) ? { ...box, y0, y1 } : box;
}

/** The colour most of a picture is painted with, from a sample of its pixels. */
export function paperOf(raster: Raster): Color {
  const colors: Color[] = [];
  const step = Math.max(1, Math.floor((raster.width * raster.height) / 4000));
  for (let index = 0; index < raster.width * raster.height; index += step) {
    colors.push(pixelAt(raster, index % raster.width, Math.floor(index / raster.width)));
  }
  return medianColor(colors, raster.channels);
}

/**
 * A copy of a picture without what was already read and without its long strokes: each box painted with the colour
 * around it, and every horizontal or vertical run of ink at least `ruleLength` pixels long (the lines and arrows of a
 * diagram) painted with the paper. What is left are the words a first reading missed, apart from the lines that
 * touched them.
 */
export function withoutText(raster: Raster, boxes: readonly PixelBox[], ruleLength: number): Raster {
  const pixels = Uint8Array.from(raster.pixels);
  const paint = (x: number, y: number, color: Color) => {
    const at = (y * raster.width + x) * raster.channels;
    for (let channel = 0; channel < raster.channels; channel++) pixels[at + channel] = color[channel] ?? 0;
  };
  for (const box of boxes) {
    const color = backgroundOf(raster, box);
    const area = clampBox(box, raster, 1);
    for (let y = area.y0; y < area.y1; y++) for (let x = area.x0; x < area.x1; x++) paint(x, y, color);
  }
  const paper = paperOf(raster);
  const copy: Raster = { ...raster, pixels: Uint8Array.from(pixels) };
  const inked = (x: number, y: number) => colorDistance(pixelAt(copy, x, y), paper) > INK;
  const runs = (length: number, across: number, at: (along: number, line: number) => [number, number]) => {
    for (let line = 0; line < across; line++) {
      let start = -1;
      for (let along = 0; along <= length; along++) {
        const ink = along < length && inked(...at(along, line));
        if (ink && start < 0) start = along;
        if (!ink && start >= 0) {
          if (along - start >= ruleLength) for (let k = start; k < along; k++) paint(...at(k, line), paper);
          start = -1;
        }
      }
    }
  };
  runs(raster.width, raster.height, (x, y) => [x, y]);
  runs(raster.height, raster.width, (y, x) => [x, y]);
  return { ...raster, pixels };
}
