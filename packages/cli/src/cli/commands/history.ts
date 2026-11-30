import {
  byCategory,
  type FolderNode,
  type FormatCategory,
  fileTree,
  type HistoryProject,
  summarize,
} from "../../core/history.js";
import { historyFilePath, loadHistory } from "../../storage/history.js";
import { type Command, EXIT } from "../command.js";
import { formatCount, plural } from "../format.js";

const CATEGORY_NAMES: Readonly<Record<FormatCategory, string>> = {
  games: "Games",
  apps: "Applications",
  documents: "Documents",
  subtitles: "Subtitles",
};

/** The local day of a date, as 2026-11-30. */
export function localDay(iso: string): string {
  const date = new Date(iso);
  const two = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** The last folder of a path, whatever its separators. */
function folderName(root: string): string {
  return root.split(/[\\/]/).filter(Boolean).pop() ?? root;
}

function projectLines(project: HistoryProject, withFiles: boolean): string[] {
  const summary = summarize(project);
  const texts = summary.complete
    ? `${plural(summary.total, "text")}, all translated`
    : `${formatCount(summary.translated)}/${formatCount(summary.total)} texts translated`;
  const lines = [
    `  ${folderName(project.root)} (${project.sourceLanguage} → ${project.targetLanguage}): ${plural(summary.files, "file")}, ${texts}, last written ${localDay(project.lastBuilt)}`,
    `    ${project.root}`,
  ];
  if (withFiles) lines.push(...treeLines(fileTree(project.files), "      "));
  return lines;
}

function treeLines(folder: FolderNode, indent: string): string[] {
  return [
    ...folder.folders.flatMap((child) => [`${indent}${child.name}/`, ...treeLines(child, `${indent}  `)]),
    ...folder.files.map((file) => {
      const name = file.source.split("/").pop() ?? file.source;
      const total = file.translated + file.untranslated;
      return `${indent}${name} → ${file.output}  ${formatCount(file.translated)}/${formatCount(total)}`;
    }),
  ];
}

export const historyCommand: Command = {
  name: "history",
  summary: "Show what was already translated on this computer, by kind of project",
  usage: "history [--files] [--json]",
  options: ["files", "json"],
  maxArgs: 0,
  async run(context) {
    const { io, options } = context;
    const file = io.historyFile ?? historyFilePath();
    const projects = await loadHistory(file);
    if (options.json === true) {
      io.out(JSON.stringify(projects, null, 2));
      return EXIT.ok;
    }
    if (projects.length === 0) {
      io.out('Nothing translated yet: each "tradforge build" records its project here.');
      return EXIT.ok;
    }
    const groups = byCategory(projects);
    groups.forEach(([category, found], index) => {
      if (index > 0) io.out("");
      io.out(CATEGORY_NAMES[category]);
      for (const project of found) for (const line of projectLines(project, options.files === true)) io.out(line);
    });
    if (options.files !== true) {
      io.out("");
      io.out('Run "tradforge history --files" to see the files of each project.');
    }
    return EXIT.ok;
  },
};
