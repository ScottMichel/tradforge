import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { recordBuildInHistory } from "../../src/formats/project/history.js";
import { HistoryFileError, historyFilePath, loadHistory } from "../../src/storage/history.js";

let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(path.join(tmpdir(), "tradforge-history-"));
});

afterEach(async () => {
  await rm(folder, { recursive: true, force: true });
});

describe("historyFilePath", () => {
  it("keeps the history where each system keeps application data, or in TRADFORGE_HOME", () => {
    expect(historyFilePath({ APPDATA: "C:\\Users\\a\\AppData\\Roaming" }, "win32", "C:\\Users\\a")).toBe(
      path.join("C:\\Users\\a\\AppData\\Roaming", "tradforge", "history.json"),
    );
    expect(historyFilePath({}, "darwin", "/Users/a")).toBe(
      path.join("/Users/a", "Library", "Application Support", "tradforge", "history.json"),
    );
    expect(historyFilePath({}, "linux", "/home/a")).toBe(
      path.join("/home/a", ".local", "share", "tradforge", "history.json"),
    );
    expect(historyFilePath({ XDG_DATA_HOME: "/data" }, "linux", "/home/a")).toBe(
      path.join("/data", "tradforge", "history.json"),
    );
    expect(historyFilePath({ TRADFORGE_HOME: "/custom", APPDATA: "x" }, "win32", "/home/a")).toBe(
      path.join("/custom", "history.json"),
    );
  });
});

describe("history file", () => {
  const built = [
    {
      source: "locales/en/ui.json",
      format: "json" as const,
      output: "locales/fr/ui.json",
      translated: 3,
      untranslated: 1,
      written: true,
    },
  ];

  it("is empty before the first build, then records builds and reads them back", async () => {
    const file = path.join(folder, "nested", "history.json");
    expect(await loadHistory(file)).toEqual([]);
    await recordBuildInHistory(
      file,
      path.join(folder, "game"),
      { sourceLanguage: "en", targetLanguage: "fr" },
      built,
      new Date("2026-11-30T08:00:00Z"),
    );
    const history = await loadHistory(file);
    expect(history).toEqual([
      {
        root: path.join(folder, "game"),
        sourceLanguage: "en",
        targetLanguage: "fr",
        category: "apps",
        firstBuilt: "2026-11-30T08:00:00.000Z",
        lastBuilt: "2026-11-30T08:00:00.000Z",
        files: [
          {
            source: "locales/en/ui.json",
            output: "locales/fr/ui.json",
            format: "json",
            translated: 3,
            untranslated: 1,
          },
        ],
      },
    ]);
    expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({ version: 1 });
  });

  it("leaves out a build that translated nothing yet", async () => {
    const file = path.join(folder, "history.json");
    const nothing = [{ ...built[0], translated: 0, untranslated: 4 }] as typeof built;
    await recordBuildInHistory(file, folder, { sourceLanguage: "en", targetLanguage: "fr" }, nothing);
    expect(await loadHistory(file)).toEqual([]);
  });

  it("refuses a damaged file rather than replacing it", async () => {
    const file = path.join(folder, "history.json");
    await writeFile(file, "{ not json");
    await expect(loadHistory(file)).rejects.toThrow(HistoryFileError);
    await writeFile(file, JSON.stringify({ version: 1, projects: [{ root: 3 }] }));
    await expect(loadHistory(file)).rejects.toThrow(/damaged/);
  });
});
