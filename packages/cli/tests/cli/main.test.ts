import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CliIo } from "../../src/cli/io.js";
import { EXIT, runCli } from "../../src/cli/main.js";
import type { ProviderConfig } from "../../src/core/config.js";
import { type Provider, ProviderUnavailableError, RateLimitError } from "../../src/core/provider.js";
import { createMockProvider } from "../../src/providers/mock/provider.js";
import { VERSION } from "../../src/version.js";

let root: string;

beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), "tradforge-"));
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

/** Runs the CLI in the temporary project, with the mock provider unless a test gives another one. */
async function cli(command: string, io: Partial<CliIo> = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(command.split(" ").filter(Boolean), {
    cwd: root,
    out: (line) => out.push(line),
    err: (line) => err.push(line),
    createProvider: () => createMockProvider(),
    ...io,
  });
  return { code, out: out.join("\n"), err: err.join("\n") };
}

async function createFile(file: string, content: string): Promise<void> {
  const target = path.join(root, file);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

const read = (file: string) => readFile(path.join(root, file), "utf8");

/** A project created with init, with one small source file. */
async function createProject(): Promise<void> {
  expect((await cli("init")).code).toBe(EXIT.ok);
  await createFile(
    "locales/en/ui.json",
    JSON.stringify({ title: "Welcome", menu: { play: "Play", quit: "Quit game" }, hello: "Hello {name}" }),
  );
}

describe("the command line", () => {
  it("shows the version and the help", async () => {
    expect(await cli("--version")).toMatchObject({ code: EXIT.ok, out: VERSION });
    const help = await cli("--help");
    expect(help.code).toBe(EXIT.ok);
    for (const command of ["init", "status", "extract", "diff", "translate", "build", "import", "export", "history"]) {
      expect(help.out).toContain(command);
    }
    expect((await cli("")).out).toContain("Usage: tradforge <command>");
    expect((await cli("help translate")).out).toContain("--dry-run");
    expect((await cli("translate --help")).out).toContain("--retry");
  });

  it.each([
    ["frobnicate", /unknown command "frobnicate"/],
    ["status --bogus", /Unknown option '--bogus'/],
    ["status --force", /--force is not an option of "status"/],
    ["status extra", /too many arguments/],
    ["translate --limit abc", /--limit must be a positive integer/],
    ["import", /missing the CSV file/],
  ])("rejects %j as a usage error", async (command, message) => {
    const result = await cli(command);
    expect(result.code).toBe(EXIT.usage);
    expect(result.err).toMatch(message);
  });

  it("creates a configuration once, unless forced", async () => {
    expect(await cli("init")).toMatchObject({ code: EXIT.ok });
    expect(await read("tradforge.config.json")).toContain('"targetLanguage": "fr"');
    const again = await cli("init");
    expect(again.code).toBe(EXIT.error);
    expect(again.err).toContain("--force");
    expect((await cli("init --force")).code).toBe(EXIT.ok);
  });

  it("fills the configuration with the text files it finds, and explains what it left out", async () => {
    await createFile("game/locales/EN/ui.json", JSON.stringify({ title: "Welcome" }));
    await createFile("game/data/stats.json", JSON.stringify({ speed: "fast" }));
    const result = await cli("init --to de");
    expect(result.code).toBe(EXIT.ok);
    expect(result.out).toContain("game/locales/EN/*.json (1 file) → game/locales/{LANG}/{name}{ext}");
    expect(result.out).toContain("game/data/stats.json: no language marker");

    const config = await read("tradforge.config.json");
    expect(config).toContain('"targetLanguage": "de"');
    expect(config).toContain('"game/locales/EN/*.json"');
    expect((await cli("status")).out).toMatch(/to translate\s+1/);
  });

  it("explains configuration problems", async () => {
    await createFile("tradforge.config.json", '{ "targetLanguage": 3 }');
    const result = await cli("status");
    expect(result.code).toBe(EXIT.error);
    expect(result.err).toMatch(/sourceLanguage[\s\S]*targetLanguage[\s\S]*sources/);
  });

  it("runs the whole workflow: status, translate, build, export, import", async () => {
    await createProject();
    expect((await cli("status")).out).toMatch(/to translate\s+4/);
    expect((await cli("extract")).out).toContain("Found 4 unique texts (4 occurrences) in 1 file");

    const failingProvider = () => {
      throw new Error("the provider must not be created for a dry run");
    };
    const dryRun = await cli("translate --dry-run", { createProvider: failingProvider });
    expect(dryRun.out).toContain("Would translate 4 texts");

    expect((await cli("translate --limit 3")).out).toContain("Done: 3 translated, 0 failed");
    const rest = await cli("translate");
    expect(rest.out).toContain("Done: 1 translated, 0 failed");
    expect(rest.out).toMatch(/memory\.json/);
    expect((await cli("translate")).out).toContain("Nothing to translate");
    expect((await cli("status")).out).toMatch(/translated\s+4/);

    const build = await cli("build");
    expect(build.code).toBe(EXIT.ok);
    expect(JSON.parse(await read("locales/fr/ui.json"))).toEqual({
      title: "[fr] Welcome",
      menu: { play: "[fr] Play", quit: "[fr] Quit game" },
      hello: "[fr] Hello {name}",
    });

    expect((await cli("export")).code).toBe(EXIT.ok);
    const csv = await read(".tradforge/review.csv");
    await writeFile(path.join(root, "reviewed.csv"), csv.replace("[fr] Play", "Jouer"));
    expect((await cli("import reviewed.csv")).out).toContain("1 updated");
    await cli("build");
    expect(JSON.parse(await read("locales/fr/ui.json")).menu.play).toBe("Jouer");
  });

  it("records each build in the history, and shows it by kind of project, with the files on demand", async () => {
    await createProject();
    const historyFile = path.join(root, "home", "history.json");
    expect((await cli("history", { historyFile })).out).toContain("Nothing translated yet");
    await cli("translate --limit 3");
    expect((await cli("build", { historyFile })).code).toBe(EXIT.ok);

    const history = await cli("history", { historyFile });
    expect(history.out).toMatch(
      /^Applications\n {2}tradforge-\w+ \(en → fr\): 1 file, 3\/4 texts translated, last written \d{4}-\d\d-\d\d\n/,
    );
    expect(history.out).toContain(`    ${root}`);
    expect(history.out).not.toContain("ui.json");

    await cli("translate");
    await cli("build", { historyFile });
    const files = await cli("history --files", { historyFile });
    expect(files.out).toContain("1 file, 4 texts, all translated");
    expect(files.out).toContain("      locales/en/\n        ui.json → locales/fr/ui.json  4/4");
    expect(JSON.parse((await cli("history --json", { historyFile })).out)).toHaveLength(1);
  });

  it("lists new, removed and changed texts", async () => {
    await createProject();
    await cli("translate");
    await createFile(
      "locales/en/ui.json",
      JSON.stringify({ title: "Welcome", menu: { play: "Play", quit: "Quit game." }, more: "Brand new" }),
    );
    const diff = await cli("diff");
    expect(diff.out).toContain("1 new, 1 removed, 1 changed");
    expect(diff.out).toMatch(/"Quit game" → "Quit game."/);
    expect(diff.out).toContain('"Brand new"');
    expect(diff.out).toContain('"Hello {name}"');

    // The changed text reuses its old translation; only the new one goes to the model.
    expect((await cli("translate")).out).toContain("Done: 2 translated (1 reused from slightly changed texts)");
    expect((await cli("export")).code).toBe(EXIT.ok);
    expect(await read(".tradforge/review.csv")).toContain("Quit game.,[fr] Quit game.,machine");
  });

  it("translates only the texts of the given files", async () => {
    await createProject();
    await createFile("locales/en/items.json", JSON.stringify({ axe: "Axe", rope: "Rope" }));
    expect((await cli("translate --only locales/en/items.json")).out).toContain("Done: 2 translated");
    expect((await cli("status")).out).toMatch(/to translate\s+4/);
  });

  it("reports failures and how to deal with them", async () => {
    await createProject();
    const inventing = () => createMockProvider({ translate: (s) => (s === "Play" ? "Jouer {town}" : `[fr] ${s}`) });
    const result = await cli("translate", { createProvider: inventing });
    expect(result.out).toContain("Done: 3 translated, 1 failed");
    expect(result.out).toContain("--retry");
    expect((await cli("status")).out).toMatch(/failed\s+1/);
  });

  it("stops with a clear message when the provider is unavailable", async () => {
    await createProject();
    const down = (): Provider => ({
      model: "m",
      translateBatch: async () => {
        throw new ProviderUnavailableError('cannot reach Ollama: start it with "ollama serve"');
      },
    });
    const result = await cli("translate", { createProvider: down });
    expect(result.code).toBe(EXIT.error);
    expect(result.err).toContain("ollama serve");
  });

  it("estimates the tokens of a dry run, and its cost when the prices are known", async () => {
    await createProject();
    const local = (await cli("translate --dry-run")).out;
    expect(local).toMatch(/Estimated use: about [\d,]+ tokens sent and [\d,]+ received \(1 request/);
    expect(local).toContain("Local model: no cost.");

    const config = await read("tradforge.config.json");
    const remote = (pricing: string) =>
      config.replace(
        /"provider": \{[^}]*\}/,
        `"provider": { "type": "openai-compatible", "model": "gpt-test"${pricing} }`,
      );
    await createFile("tradforge.config.json", remote(""));
    expect((await cli("translate --dry-run")).out).toContain("Add provider.pricing");

    await createFile(
      "tradforge.config.json",
      remote(', "pricing": { "inputPerMillion": 2000, "outputPerMillion": 8000 }'),
    );
    expect((await cli("translate --dry-run")).out).toMatch(
      /Estimated cost: about [\d.,]+ \(2,000 per million tokens sent, 8,000 received\)/,
    );

    await createFile(
      "tradforge.config.json",
      config.replace(
        /"provider": \{[^}]*\}/,
        '"provider": { "type": "deepl", "pricing": { "perMillionCharacters": 25 } }',
      ),
    );
    const deepl = (await cli("translate --dry-run")).out;
    expect(deepl).toContain("Estimated use: about 32 characters (1 request");
    expect(deepl).toMatch(/Estimated cost: about [\d.,]+ \(25 per million characters\)/);
  });

  it("compares engines on a sample of the project, without touching the memory", async () => {
    await createProject();
    const engines = (config: ProviderConfig) =>
      createMockProvider({
        model: config.model,
        translate: (source) =>
          config.model === "sloppy" && source.startsWith("Hello") ? "Salut {ami}" : `[${config.model}] ${source}`,
      });
    const result = await cli("compare --engines ollama:careful,ollama:sloppy --sample 10", { createProvider: engines });
    expect(result.code).toBe(EXIT.ok);
    expect(result.out).toContain("Comparing 2 engines on 4 texts");
    expect(result.out).toMatch(/ollama:careful\s+4\/4\s+0\s/);
    expect(result.out).toMatch(/ollama:sloppy\s+3\/4\s+1\s/);
    expect(result.out).toContain("free (local)");
    expect(result.out).toContain("[careful] Welcome"); // translations side by side

    const file = await read(".tradforge/compare.csv");
    expect(file.charCodeAt(0)).toBe(0xfeff); // byte order mark, so that Excel reads the accents right
    const csv = file.slice(1);
    expect(csv.split(/\r?\n/)[0]).toBe("source,ollama:careful,ollama:sloppy");
    expect(csv).toContain("FAILED: placeholder");
    expect((await cli("status")).out).toMatch(/to translate\s+4/); // the project memory is untouched
  });

  it("keeps the side by side view on one line per engine, even for texts with line breaks", async () => {
    await createProject();
    await createFile("locales/en/ui.json", JSON.stringify({ tip: "Rest.\nEat." }));
    const result = await cli("compare --engines ollama:a,ollama:b", {
      createProvider: (config) => createMockProvider({ translate: (source) => `[${config.model}] ${source}` }),
    });
    expect(result.out).toContain("ollama:a  [a] Rest.\\nEat.");
    expect(await read(".tradforge/compare.csv")).toContain('"[a] Rest.\nEat."');
  });

  it("checks translations by translating them back, and keeps the verdicts for the export", async () => {
    await createProject();
    await cli("translate");
    expect((await cli("verify")).out).toContain("Nothing to check"); // no suspicious translation here

    /** Translates back by removing "[fr] ", and finds a problem in "Play". */
    const judging = (): Provider => ({
      ...createMockProvider({ translate: (source) => source.replace("[fr] ", "") }),
      review: async (request) =>
        new Map(
          request.items.map((item) => [
            item.id,
            item.original === "Play"
              ? { verdict: "different" as const, note: "Not the same game." }
              : { verdict: "same" as const, note: "ok" },
          ]),
        ),
    });
    const result = await cli("verify --all", { createProvider: judging });
    expect(result.code).toBe(EXIT.ok);
    expect(result.out).toContain("Checking 4 translations");
    expect(result.out).toContain("Done: 4 checked: 3 same, 0 nuance, 1 different, 0 failed.");
    expect(result.out).toMatch(/"Play"[\s\S]*back-translation: "Play"[\s\S]*Not the same game\./);

    await cli("export");
    expect(await read(".tradforge/review.csv")).toContain("different,Play,Not the same game.");
    expect((await cli("verify --all", { createProvider: judging })).out).toContain("Nothing to check");
  });

  it("asks for a judge when the engine of the project cannot judge", async () => {
    await createProject();
    await cli("translate");
    const result = await cli("verify --all"); // the mock provider has no review, like DeepL
    expect(result.code).toBe(EXIT.usage);
    expect(result.err).toContain("--judge");
  });

  it("explains how to choose the engines to compare", async () => {
    await createProject();
    const missing = await cli("compare");
    expect(missing.code).toBe(EXIT.usage);
    expect(missing.err).toContain("--engines");
    expect((await cli("compare --engines babelfish")).err).toContain("babelfish");
    expect((await cli("compare --engines ollama --sample 0")).err).toContain("--sample");
  });

  it("says when it waits because of a rate limit", async () => {
    await createProject();
    let refused = false;
    const busy = (): Provider => ({
      model: "m",
      translateBatch: async (request) => {
        if (!refused) {
          refused = true;
          throw new RateLimitError("rate limit reached", 0);
        }
        return new Map(request.items.map((item) => [item.id, `[fr] ${item.source}`]));
      },
    });
    const result = await cli("translate", { createProvider: busy });
    expect(result.out).toContain("Rate limit reached: waiting 0 s");
    expect(result.out).toContain("Done: 4 translated, 0 failed");
  });

  it("stops cleanly when interrupted, keeping what was done", async () => {
    await createProject();
    const controller = new AbortController();
    controller.abort();
    const result = await cli("translate", { signal: controller.signal });
    expect(result.code).toBe(EXIT.interrupted);
    expect(result.out).toContain("Interrupted");
  });

  it("prints the texts as JSON for scripts", async () => {
    await createProject();
    const segments = JSON.parse((await cli("extract --json")).out);
    expect(segments[0]).toMatchObject({
      source: "Welcome",
      locations: [{ file: "locales/en/ui.json", key: "title" }],
    });
  });
});
