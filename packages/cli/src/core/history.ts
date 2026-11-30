import { compareCodeUnits } from "./compare.js";
import type { SourceFormat } from "./config.js";

/**
 * The history of what was translated: one entry per project folder and target language, updated each time its
 * translated files are written. It answers "what have I already translated?" across every project of a computer,
 * sorted by kind of project. Pure functions: the file that keeps it is in storage/history.ts.
 */

export const FORMAT_CATEGORIES = ["games", "apps", "documents", "subtitles"] as const;
export type FormatCategory = (typeof FORMAT_CATEGORIES)[number];

/** One source file of a project and its translation, as written by the last build. */
export interface HistoryFile {
  /** Relative to the project folder, with "/" separators. */
  readonly source: string;
  readonly output: string;
  readonly format: SourceFormat;
  readonly translated: number;
  readonly untranslated: number;
}

export interface HistoryProject {
  /** The project folder. */
  readonly root: string;
  readonly sourceLanguage: string;
  readonly targetLanguage: string;
  readonly category: FormatCategory;
  /** ISO dates of the first and the last build. */
  readonly firstBuilt: string;
  readonly lastBuilt: string;
  readonly files: readonly HistoryFile[];
}

export interface BuildRecord {
  readonly root: string;
  readonly sourceLanguage: string;
  readonly targetLanguage: string;
  readonly at: Date;
  readonly files: readonly HistoryFile[];
  /** The category of a format (formats/registry.ts): the core names no format. */
  readonly categoryOf: (format: SourceFormat) => FormatCategory;
}

/** Folders compared as the system does: "C:\Mods" and "c:/mods/" are one folder on Windows. */
function samePlace(a: string, b: string): boolean {
  const normal = (value: string) => {
    const slashes = value.replace(/\\/g, "/").replace(/(.)\/+$/, "$1");
    return /^[a-z]:/i.test(slashes) ? slashes.toLowerCase() : slashes;
  };
  return normal(a) === normal(b);
}

/** The category most files belong to; a tie goes to the first in FORMAT_CATEGORIES. */
function mainCategory(files: readonly HistoryFile[], categoryOf: BuildRecord["categoryOf"]): FormatCategory {
  const counts = new Map<FormatCategory, number>();
  for (const file of files) {
    const category = categoryOf(file.format);
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  let best: FormatCategory = FORMAT_CATEGORIES[0];
  for (const category of FORMAT_CATEGORIES) {
    if ((counts.get(category) ?? 0) > (counts.get(best) ?? 0)) best = category;
  }
  return best;
}

/**
 * The history after a build: the project (folder and target language) is added, or updated with the files of this
 * build, which writes every file of the project. Newest first.
 */
export function recordBuild(history: readonly HistoryProject[], record: BuildRecord): HistoryProject[] {
  const at = record.at.toISOString();
  const previous = history.find(
    (project) => samePlace(project.root, record.root) && project.targetLanguage === record.targetLanguage,
  );
  const files = [...record.files].sort((a, b) => compareCodeUnits(a.source, b.source));
  const project: HistoryProject = {
    root: record.root,
    sourceLanguage: record.sourceLanguage,
    targetLanguage: record.targetLanguage,
    category: mainCategory(files, record.categoryOf),
    firstBuilt: previous?.firstBuilt ?? at,
    lastBuilt: at,
    files,
  };
  return [project, ...history.filter((item) => item !== previous)].sort((a, b) =>
    compareCodeUnits(b.lastBuilt, a.lastBuilt),
  );
}

export interface HistorySummary {
  readonly files: number;
  readonly translated: number;
  /** Texts in the files, translated or not. */
  readonly total: number;
  /** Every text of every file is translated. */
  readonly complete: boolean;
}

export function summarize(project: HistoryProject): HistorySummary {
  let translated = 0;
  let total = 0;
  for (const file of project.files) {
    translated += file.translated;
    total += file.translated + file.untranslated;
  }
  return { files: project.files.length, translated, total, complete: translated === total };
}

/** The projects of each category, in the order of FORMAT_CATEGORIES; empty categories are left out. */
export function byCategory(projects: readonly HistoryProject[]): [FormatCategory, HistoryProject[]][] {
  return FORMAT_CATEGORIES.flatMap((category): [FormatCategory, HistoryProject[]][] => {
    const found = projects.filter((project) => project.category === category);
    return found.length > 0 ? [[category, found]] : [];
  });
}

/** A folder of a project, to show its files as a tree that can be unfolded. */
export interface FolderNode {
  /** Relative to the parent folder; "lua/shared/Translate" when folders hold nothing but one folder. */
  readonly name: string;
  readonly folders: readonly FolderNode[];
  readonly files: readonly HistoryFile[];
}

interface MutableFolder {
  readonly folders: Map<string, MutableFolder>;
  readonly files: HistoryFile[];
}

function freeze(name: string, folder: MutableFolder): FolderNode {
  // a folder that holds nothing but one folder is shown with it: "lua/shared/Translate/EN"
  if (name !== "" && folder.files.length === 0 && folder.folders.size === 1) {
    const [[childName, child]] = [...folder.folders] as [[string, MutableFolder]];
    return freeze(`${name}/${childName}`, child);
  }
  return {
    name,
    folders: [...folder.folders]
      .sort(([a], [b]) => compareCodeUnits(a, b))
      .map(([childName, child]) => freeze(childName, child)),
    files: [...folder.files].sort((a, b) => compareCodeUnits(a.source, b.source)),
  };
}

/** The files of a project as a tree of folders (the root has an empty name). */
export function fileTree(files: readonly HistoryFile[]): FolderNode {
  const root: MutableFolder = { folders: new Map(), files: [] };
  for (const file of files) {
    let folder = root;
    for (const part of file.source.split("/").slice(0, -1)) {
      let next = folder.folders.get(part);
      if (next === undefined) {
        next = { folders: new Map(), files: [] };
        folder.folders.set(part, next);
      }
      folder = next;
    }
    folder.files.push(file);
  }
  return freeze("", root);
}
