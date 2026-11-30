import type { HistoryFolderView, HistoryProjectView } from "../../shared/bridge.js";
import { api } from "../api.js";
import { busy, byId, h, showError } from "../dom.js";
import { day, languageName } from "../i18n/format.js";
import { t } from "../i18n/index.js";
import { folderName, historyGroups } from "../view.js";
import { openProject } from "./project.js";

/**
 * What was already translated on this computer, by kind of project: one line per project folder, and its files
 * as a tree for those who unfold it.
 */

/** The last history read, drawn again when the language of the interface changes. */
let shown: readonly HistoryProjectView[] | undefined;

export async function enterHistory(): Promise<void> {
  const error = byId("history-error");
  showError(error, undefined);
  try {
    shown = await api.history();
    translateHistory();
  } catch (failure) {
    showError(error, failure);
  }
}

export function translateHistory(): void {
  if (shown === undefined) return;
  const messages = t();
  const list = byId("history-list");
  if (shown.length === 0) {
    list.replaceChildren(h("p", { class: "muted" }, messages.historyEmpty));
    return;
  }
  list.replaceChildren(
    ...historyGroups(shown).map(([category, projects]) =>
      h(
        "section",
        { class: "history-group" },
        h("h2", { class: "subtitle" }, messages.historyCategories[category]),
        h("ul", { class: "card history-projects" }, ...projects.map(projectItem)),
      ),
    ),
  );
}

function projectItem(project: HistoryProjectView): HTMLElement {
  const messages = t();
  const open = h("button", { type: "button", class: "button" }, messages.historyOpen);
  open.addEventListener("click", () =>
    busy(open, async () => {
      await openProject(project.root);
      window.location.hash = "#project";
    }),
  );
  return h(
    "li",
    { class: "history-project" },
    h(
      "div",
      { class: "history-head" },
      h(
        "div",
        { class: "history-name" },
        h("span", { class: `status-dot ${project.complete ? "ready" : "partial"}`, "aria-hidden": "true" }),
        h("strong", {}, folderName(project.root)),
        h(
          "span",
          { class: "muted" },
          `${languageName(project.sourceLanguage)} → ${languageName(project.targetLanguage)}`,
        ),
      ),
      open,
    ),
    h("p", { class: "mono muted history-path" }, project.root),
    h(
      "p",
      { class: "history-counts" },
      `${messages.historyCounts(project.files, project.translated, project.total, project.complete)} · ${messages.historyWhen(day(project.lastBuilt))}`,
    ),
    h("details", { class: "history-files" }, h("summary", {}, messages.historyFiles), folderList(project.tree)),
  );
}

/** A folder: its folders, each unfolded on demand, then its files with what is translated in them. */
function folderList(folder: HistoryFolderView): HTMLElement {
  return h(
    "ul",
    { class: "tree" },
    ...folder.folders.map((child) =>
      h("li", {}, h("details", {}, h("summary", { class: "mono" }, `${child.name}/`), folderList(child))),
    ),
    ...folder.files.map((file) =>
      h(
        "li",
        { class: "tree-file" },
        h("span", { class: "mono" }, file.source.split("/").pop() ?? file.source),
        h("span", { class: "muted mono" }, `→ ${file.output}`),
        h("span", { class: "muted" }, t().builtFile(file.translated, file.translated + file.untranslated)),
      ),
    ),
  );
}
