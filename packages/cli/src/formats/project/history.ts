import path from "node:path";
import type { TradforgeConfig } from "../../core/config.js";
import { type HistoryProject, recordBuild } from "../../core/history.js";
import { loadHistory, saveHistory } from "../../storage/history.js";
import { categoryOf } from "../registry.js";
import type { BuiltFile } from "./build.js";

/**
 * Adds a build to the history kept in a file: the files it wrote or found up to date. A build that translated nothing
 * yet leaves the history as it is: it lists what was translated. Returns the history.
 */
export async function recordBuildInHistory(
  file: string,
  root: string,
  config: Pick<TradforgeConfig, "sourceLanguage" | "targetLanguage">,
  built: readonly BuiltFile[],
  at: Date = new Date(),
): Promise<HistoryProject[]> {
  const history = await loadHistory(file);
  if (built.every((item) => item.translated === 0)) return history;
  const projects = recordBuild(history, {
    root: path.resolve(root),
    sourceLanguage: config.sourceLanguage,
    targetLanguage: config.targetLanguage,
    at,
    files: built.map(({ source, output, format, translated, untranslated }) => ({
      source,
      output,
      format,
      translated,
      untranslated,
    })),
    categoryOf,
  });
  await saveHistory(file, projects);
  return projects;
}
