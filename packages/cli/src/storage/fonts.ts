import { closeSync, openSync, readdirSync, readFileSync, readSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import type { FontFile, FontRequest, FontSource } from "../core/writer.js";
import { readFontNamesFrom } from "../formats/shared/fonts/truetype.js";

/**
 * The fonts installed on the computer, for the PDF writer: it draws translations with the fonts of the document
 * (Segoe UI, Calibri...), which documents only embed in part. The folders are indexed on first use, reading only the
 * names of each font; a font file is read whole only when a document needs it.
 */

interface Entry {
  readonly file: string;
  readonly index: number;
  readonly postScriptName: string;
  readonly family: string;
  readonly subfamily: string;
}

const EXTENSIONS = new Set([".ttf", ".otf", ".ttc", ".otc"]);

/** "Segoe UI" and "SegoeUI" are the same family. */
export function fontKey(name: string): string {
  return name.toLowerCase().replace(/[\s_-]/g, "");
}

/** Where systems keep their fonts, the user's own first. */
export function systemFontFolders(env: NodeJS.ProcessEnv = process.env, platform = process.platform): string[] {
  const home = os.homedir();
  if (platform === "win32") {
    return [
      ...(env.LOCALAPPDATA !== undefined ? [path.join(env.LOCALAPPDATA, "Microsoft", "Windows", "Fonts")] : []),
      path.join(env.WINDIR ?? env.SystemRoot ?? "C:\\Windows", "Fonts"),
    ];
  }
  if (platform === "darwin") {
    return [
      path.join(home, "Library", "Fonts"),
      "/Library/Fonts",
      "/System/Library/Fonts",
      "/System/Library/Fonts/Supplemental",
    ];
  }
  return [
    path.join(home, ".local", "share", "fonts"),
    path.join(home, ".fonts"),
    "/usr/local/share/fonts",
    "/usr/share/fonts",
  ];
}

function listFonts(folder: string, depth = 0): string[] {
  let names: string[];
  try {
    names = readdirSync(folder, { withFileTypes: true }).map((entry) =>
      entry.isDirectory() ? `${entry.name}/` : entry.name,
    );
  } catch {
    return [];
  }
  return names.flatMap((name) => {
    if (name.endsWith("/")) return depth < 4 ? listFonts(path.join(folder, name), depth + 1) : [];
    return EXTENSIONS.has(path.extname(name).toLowerCase()) ? [path.join(folder, name)] : [];
  });
}

function indexFile(file: string): Entry[] {
  let handle: number | undefined;
  try {
    handle = openSync(file, "r");
    const fd = handle;
    const names = readFontNamesFrom((offset, length) => {
      const buffer = Buffer.alloc(length);
      const read = readSync(fd, buffer, 0, length, offset);
      return buffer.subarray(0, read);
    });
    return names.map((names, index) => ({ file, index, ...names }));
  } catch {
    return []; // a damaged or unreadable font is not offered
  } finally {
    if (handle !== undefined) closeSync(handle);
  }
}

function styleScore(subfamily: string, request: FontRequest): number {
  const bold = /bold|black|heavy|semibold|demi/i.test(subfamily);
  const italic = /italic|oblique/i.test(subfamily);
  const plain = /^(regular|normal|book|roman)$/i.test(subfamily.trim());
  return (bold === request.bold ? 2 : 0) + (italic === request.italic ? 2 : 0) + (plain ? 1 : 0);
}

/** The fonts of these folders, the first folders first (a font of the project wins over a system font). */
export function folderFonts(folders: readonly string[]): FontSource {
  let entries: Entry[] | undefined;
  const files = new Map<string, Uint8Array>();
  const load = () => {
    entries ??= folders.flatMap((folder) => listFonts(folder)).flatMap(indexFile);
    return entries;
  };
  const fileOf = (entry: Entry): FontFile => {
    let bytes = files.get(entry.file);
    if (bytes === undefined) {
      bytes = readFileSync(entry.file);
      files.set(entry.file, bytes);
    }
    return { bytes, index: entry.index };
  };
  return {
    find(request) {
      const all = load();
      const postScript = fontKey(request.postScriptName);
      const exact = all.find((entry) => fontKey(entry.postScriptName) === postScript);
      if (exact !== undefined) return fileOf(exact);
      // "ArialMT", "TimesNewRomanPSMT": the family without the vendor suffix of its PostScript name
      const families = new Set([fontKey(request.family), fontKey(request.family).replace(/(?:psmt|mt|ps)$/, "")]);
      const candidates = all.filter((entry) => families.has(fontKey(entry.family)));
      const best = candidates.sort((a, b) => styleScore(b.subfamily, request) - styleScore(a.subfamily, request))[0];
      return best === undefined ? undefined : fileOf(best);
    },
  };
}

/** The fonts of the computer, after those of the given folders. */
export function systemFonts(extraFolders: readonly string[] = []): FontSource {
  return folderFonts([...extraFolders, ...systemFontFolders()]);
}
