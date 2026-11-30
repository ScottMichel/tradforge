import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { SOURCE_FORMATS, type SourceFormat } from "../core/config.js";
import { FORMAT_CATEGORIES, type FormatCategory, type HistoryFile, type HistoryProject } from "../core/history.js";
import { isObject } from "../core/json.js";
import { writeFileAtomic } from "./atomic.js";
import { readFileIfExists } from "./read.js";

/**
 * The history of translations, kept for the user rather than for a project: the command line and the desktop
 * application write the same file, in the folder where the system keeps application data.
 */

const HISTORY_FILE = "history.json";
const VERSION = 1;

export class HistoryFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "HistoryFileError";
  }
}

/**
 * Where the history is kept: $TRADFORGE_HOME if set, otherwise %APPDATA%\tradforge (Windows),
 * ~/Library/Application Support/tradforge (macOS), $XDG_DATA_HOME/tradforge or ~/.local/share/tradforge (others).
 */
export function historyFilePath(
  env: Readonly<Record<string, string | undefined>> = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
): string {
  const set = (name: string) => (env[name] !== undefined && env[name] !== "" ? env[name] : undefined);
  const custom = set("TRADFORGE_HOME");
  if (custom !== undefined) return path.join(custom, HISTORY_FILE);
  const data =
    platform === "win32"
      ? (set("APPDATA") ?? path.join(home, "AppData", "Roaming"))
      : platform === "darwin"
        ? path.join(home, "Library", "Application Support")
        : (set("XDG_DATA_HOME") ?? path.join(home, ".local", "share"));
  return path.join(data, "tradforge", HISTORY_FILE);
}

const isFormat = (value: unknown): value is SourceFormat =>
  typeof value === "string" && (SOURCE_FORMATS as readonly string[]).includes(value);
const isCategory = (value: unknown): value is FormatCategory =>
  typeof value === "string" && (FORMAT_CATEGORIES as readonly string[]).includes(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 0;

function parseFile(value: unknown): HistoryFile | undefined {
  if (!isObject(value)) return undefined;
  const { source, output, format, translated, untranslated } = value;
  if (typeof source !== "string" || typeof output !== "string" || !isFormat(format)) return undefined;
  if (!isCount(translated) || !isCount(untranslated)) return undefined;
  return { source, output, format, translated, untranslated };
}

function parseProject(value: unknown): HistoryProject | undefined {
  if (!isObject(value) || !Array.isArray(value.files)) return undefined;
  const { root, sourceLanguage, targetLanguage, category, firstBuilt, lastBuilt } = value;
  if (typeof root !== "string" || typeof sourceLanguage !== "string" || typeof targetLanguage !== "string") {
    return undefined;
  }
  if (!isCategory(category) || typeof firstBuilt !== "string" || typeof lastBuilt !== "string") return undefined;
  const files = value.files.map(parseFile);
  if (files.some((file) => file === undefined)) return undefined;
  return {
    root,
    sourceLanguage,
    targetLanguage,
    category,
    firstBuilt,
    lastBuilt,
    files: files as HistoryFile[],
  };
}

/** The projects of the history, newest first (none when the file does not exist yet). */
export async function loadHistory(file: string): Promise<HistoryProject[]> {
  const content = await readFileIfExists(file);
  if (content === undefined) return [];
  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch {
    throw new HistoryFileError(`${file}: not valid JSON`);
  }
  if (!isObject(data) || data.version !== VERSION || !Array.isArray(data.projects)) {
    throw new HistoryFileError(`${file}: unknown format`);
  }
  const projects = data.projects.map(parseProject);
  if (projects.some((project) => project === undefined)) throw new HistoryFileError(`${file}: a project is damaged`);
  return projects as HistoryProject[];
}

export async function saveHistory(file: string, projects: readonly HistoryProject[]): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFileAtomic(file, `${JSON.stringify({ version: VERSION, projects }, null, 2)}\n`);
}
