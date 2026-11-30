import { describe, expect, it } from "vitest";
import {
  byCategory,
  fileTree,
  type HistoryFile,
  type HistoryProject,
  recordBuild,
  summarize,
} from "../../src/core/history.js";

const file = (
  source: string,
  translated = 10,
  untranslated = 0,
  format: HistoryFile["format"] = "json",
): HistoryFile => ({
  source,
  output: source.replace(/\.(\w+)$/, ".fr.$1"),
  format,
  translated,
  untranslated,
});

const build = (root: string, files: readonly HistoryFile[], at: string, targetLanguage = "fr") => ({
  root,
  sourceLanguage: "en",
  targetLanguage,
  at: new Date(at),
  files,
  categoryOf: (format: HistoryFile["format"]) => (format === "pdf" ? ("documents" as const) : ("apps" as const)),
});

describe("recordBuild", () => {
  it("adds a project the first time it is built, newest first", () => {
    const first = recordBuild([], build("/work/app", [file("ui.json")], "2026-11-01T10:00:00Z"));
    const history = recordBuild(
      first,
      build("/work/manual", [file("manual.pdf", 5, 0, "pdf")], "2026-11-02T10:00:00Z"),
    );
    expect(history.map((project) => [project.root, project.category])).toEqual([
      ["/work/manual", "documents"],
      ["/work/app", "apps"],
    ]);
    expect(history[1]).toMatchObject({ firstBuilt: "2026-11-01T10:00:00.000Z", lastBuilt: "2026-11-01T10:00:00.000Z" });
  });

  it("updates a project built again: its files are the ones of the last build, its first date is kept", () => {
    const first = recordBuild([], build("C:\\Mods\\Forge", [file("a.json", 3, 7)], "2026-11-01T10:00:00Z"));
    const history = recordBuild(
      first,
      build("c:/mods/forge/", [file("a.json"), file("b.json")], "2026-11-03T10:00:00Z"),
    );
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({
      root: "c:/mods/forge/",
      firstBuilt: "2026-11-01T10:00:00.000Z",
      lastBuilt: "2026-11-03T10:00:00.000Z",
    });
    expect(history[0]?.files.map((item) => item.source)).toEqual(["a.json", "b.json"]);
  });

  it("keeps one entry per target language", () => {
    const first = recordBuild([], build("/work/app", [file("ui.json")], "2026-11-01T10:00:00Z"));
    const history = recordBuild(first, build("/work/app", [file("ui.json")], "2026-11-02T10:00:00Z", "de"));
    expect(history.map((project) => project.targetLanguage)).toEqual(["de", "fr"]);
  });

  it("files a project under the category most of its files belong to", () => {
    const history = recordBuild(
      [],
      build("/work/mixed", [file("a.pdf", 1, 0, "pdf"), file("b.json"), file("c.json")], "2026-11-01T10:00:00Z"),
    );
    expect(history[0]?.category).toBe("apps");
  });
});

describe("summaries", () => {
  const project = (category: HistoryProject["category"], root: string, files = [file("ui.json")]): HistoryProject => ({
    root,
    sourceLanguage: "en",
    targetLanguage: "fr",
    category,
    firstBuilt: "2026-11-01T10:00:00.000Z",
    lastBuilt: "2026-11-01T10:00:00.000Z",
    files,
  });

  it("counts the files and texts of a project, and tells whether everything is translated", () => {
    expect(summarize(project("apps", "/a", [file("a.json", 4), file("b.json", 6)]))).toEqual({
      files: 2,
      translated: 10,
      total: 10,
      complete: true,
    });
    expect(summarize(project("apps", "/a", [file("a.json", 4, 1)])).complete).toBe(false);
  });

  it("groups projects by category, in a fixed order, leaving out empty categories", () => {
    const groups = byCategory([project("documents", "/d"), project("games", "/g1"), project("games", "/g2")]);
    expect(groups.map(([category, projects]) => [category, projects.map((item) => item.root)])).toEqual([
      ["games", ["/g1", "/g2"]],
      ["documents", ["/d"]],
    ]);
  });
});

describe("fileTree", () => {
  it("folds files into folders, joins folders that hold a single folder, and sorts them", () => {
    const tree = fileTree([
      file("media/lua/shared/Translate/EN/UI_EN.txt"),
      file("media/lua/shared/Translate/EN/IG_UI_EN.txt"),
      file("media/scripts/items.txt"),
      file("mod.info"),
    ]);
    expect(tree.files.map((item) => item.source)).toEqual(["mod.info"]);
    expect(tree.folders.map((folder) => folder.name)).toEqual(["media"]);
    const media = tree.folders[0];
    expect(media?.folders.map((folder) => folder.name)).toEqual(["lua/shared/Translate/EN", "scripts"]);
    expect(media?.folders[0]?.files.map((item) => item.source)).toEqual([
      "media/lua/shared/Translate/EN/IG_UI_EN.txt",
      "media/lua/shared/Translate/EN/UI_EN.txt",
    ]);
  });
});
