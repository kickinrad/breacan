// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The snapshot studio serves from: one read of theme.toml and its kits gives the text, the values, the sources and the
// problems, and a check that cannot give sources keeps its own reason. A stand-in context gives the snapshot as the
// core would; the real one, on a copy of the fixture, counts the reads of theme.toml and its kit.
import { expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import * as files from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { CommandContext, Snapshot } from "breacan";
import { commandContext } from "../../core/src/build.ts";
import { loadProject } from "../../core/src/project.ts";
import { openLive } from "../src/live.ts";
import { serve } from "../src/server.ts";
import inspector from "../src/views/inspector/server.ts";
import { frames as panelsView } from "../src/views/project/frames.ts";
import themeView from "../src/views/theme/server.ts";
import { breacan, project as fixture } from "./harness.ts";

const project = () => {
  const root = mkdtempSync(join(tmpdir(), "breacan-live-"));
  writeFileSync(join(root, "theme.toml"), 'name = "disk"\n');
  return root;
};
const theme = { file: "theme.toml", statesModes: false, bases: [], systemBases: {}, kits: [], foundation: "tartan", exceptions: [] };
// A stand-in core whose snapshot read `text`, and whose check gives `report`.
const context = (root: string, report: () => Promise<unknown>, text: Snapshot["text"] = 'name = "read"\n') => ({
  root,
  snapshot: async () => ({
    file: "theme.toml",
    text,
    parsed: typeof text === "string" ? { tables: Bun.TOML.parse(text) } : text,
    theme,
    resolved: { permutations: [], platforms: {}, mappings: {} },
    problems: [],
    report: await report().catch((error: Error) => ({ error: error.message })),
  }),
  reload: async () => {},
}) as unknown as CommandContext<Record<string, never>>;
const passes = async () => ({ ok: true, problems: [], theme: { name: "read", foundation: "tartan", kits: [], sources: {} } });

// A copy of the fixture whose theme.toml starts from the fixture's theme as a kit, built, with the cwd at its root as
// the CLI starts a command; `run` gets its command context, and the folder goes after.
// The fixture's config with a local addon: an input that, while EDIT_KIT is set, edits the kit after the core has read
// it, as a person saving it mid-check would; and a panel that draws nothing of the theme.
const LOCAL = `import { appendFileSync } from "node:fs";
import { defineAddon, defineConfig, defineInput, defineOutput } from "breacan";
import web from "breacan/web";
import material from "@breacan/material";
import apple from "@breacan/apple";
import studio from "@breacan/studio";

const local = defineAddon({ name: "local", parts: [
  defineInput({ name: "saver", load: () => { if (process.env.EDIT_KIT) appendFileSync(import.meta.dir + "/kit/theme.toml", "# saved\\n"); return {}; } }),
  defineOutput({ name: "counted", write: () => [], panel: { title: "Counted", page: () => ({ html: "<!doctype html><body><p>counted</p></body>" }) } }),
] });

export default defineConfig({
  addons: [web, material, apple, studio, local],
  options: { breacan: { path: "styles/tokens.css" } },
  platforms: { web: { follows: "material", setting: "branded" } },
});
`;

const onKit = async (run: (context: CommandContext<Record<string, never>>, root: string) => Promise<void>, config?: string) => {
  const root = fixture(config);
  mkdirSync(join(root, "kit"));
  renameSync(join(root, "theme.toml"), join(root, "kit/theme.toml"));
  writeFileSync(join(root, "theme.toml"), 'name = "app"\ntheme = "./kit/theme.toml"\n');
  expect(breacan(root, "build").exitCode).toBe(0);
  const cwd = process.cwd();
  process.chdir(root);
  try {
    const loaded = await loadProject(root);
    await run(commandContext(loaded, loaded.addons[0]!.parts[0]!, []) as CommandContext<Record<string, never>>, root);
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true });
  }
};

test("a studio refresh reads theme.toml and its kit once each, and the inspector answers from that read", async () => {
  await onKit(async (context, root) => {
    const live = await openLive(context);
    const view = inspector({ context, live } as never);
    const ask = async (path: string) => (await view.route!(new Request(`http://127.0.0.1${path}`), new URL(`http://127.0.0.1${path}`)))!.json();
    const [frame] = context.renderers();
    // Each renderer's anatomy is read once, as the view starts; that read is not the refresh's.
    for (const name of context.renderers()) await ask(`/api/anatomy?renderer=${name}`);
    const reads = spyOn(files, "readFile");
    try {
      await live.refresh();
      const answer = await ask(`/api/inspect?part=button.root&mode=day&frame=${frame}`);
      expect(answer.error).toBeUndefined();
      // Every read, as text or as bytes: the check hashes the bytes the core parsed, not a second read.
      const of = (path: string) => reads.mock.calls.filter(([each]) => resolve(String(each)) === join(root, path)).length;
      expect([of("theme.toml"), of("kit/theme.toml")]).toEqual([1, 1]);
    } finally {
      reads.mockRestore();
    }
    const now = live.current();
    expect(now.unbuilt).toBeUndefined();
    expect(now.kits).toEqual([{ file: "kit/theme.toml", name: "harbour" }]);
    expect(now.permutations.map((each) => each.mode.name)).toEqual(["day", "night"]);
    expect(now.report?.theme?.sources).toBeDefined();
    expect(Object.keys(now.mappings).length).toBeGreaterThan(0);
  });
});

test("on Web, iOS and Android, the state reads theme.toml only for its fresh check: each column's drawer comes from the snapshot", async () => {
  const root = fixture();
  expect(breacan(root, "build").exitCode).toBe(0);
  const cwd = process.cwd();
  process.chdir(root);
  try {
    const loaded = await loadProject(root);
    const context = commandContext(loaded, loaded.addons[0]!.parts[0]!, []) as CommandContext<Record<string, never>>;
    const server = await serve(context, { port: 0 });
    const reads = spyOn(files, "readFile");
    const of = () => reads.mock.calls.filter(([each]) => resolve(String(each)) === join(root, "theme.toml")).length;
    try {
      // The fresh check alone: it parses theme.toml, and holds the tree to the receipt by reading it again.
      await context.problems();
      const check = of();
      expect(check).toBe(2);
      reads.mockClear();
      const state = await (await fetch(`http://127.0.0.1:${server.port}/api/state`)).json() as { columns: { platform: string; drawer?: string }[] };
      expect(state.columns.map((each) => [each.platform, each.drawer])).toEqual([["web", "tartan"], ["ios", "apple"], ["android", "material"]]);
      // No column reads theme.toml to find what draws it.
      expect(of()).toBe(check);
      // A refresh is the snapshot's one read.
      const live = await openLive(context);
      reads.mockClear();
      await live.refresh();
      expect(of()).toBe(1);
    } finally {
      reads.mockRestore();
      server.stop(true);
    }
  } finally {
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true });
  }
});

test("after only a kit stops parsing, the Theme page's guidance and sources say why, as a fresh read does", async () => {
  await onKit(async (context, root) => {
    const live = await openLive(context);
    const view = themeView({ context, live } as never);
    writeFileSync(join(root, "kit/theme.toml"), "name = \n");
    const answer = await (await view.route!(new Request("http://127.0.0.1/api/theme"), new URL("http://127.0.0.1/api/theme")))!.json();
    const why = await context.theme().then(() => "read", (error: Error) => error.message);
    expect(why).toContain("kit/theme.toml");
    expect(answer.guidance).toEqual({ error: why });
    expect(answer.specimen.sourcesError).toBeString();
    expect(answer.specimen.sources).toBeUndefined();
  });
});

test("a panel drawn before the theme named a new kit draws again once that kit breaks, though no refresh ran", async () => {
  await onKit(async (context, root) => {
    // The refresh last saw the old kit; theme.toml now names another, which no build has read yet.
    const build = { kits: [{ file: "kit/theme.toml", name: "harbour" }] };
    const live = { current: () => build, file: "theme.toml" };
    const view = panelsView({ context, live } as never);
    const page = async () => (await view.route!(new Request("http://127.0.0.1/panel/counted/"), new URL("http://127.0.0.1/panel/counted/")))!.text();
    mkdirSync(join(root, "other"));
    writeFileSync(join(root, "other/theme.toml"), readFileSync(join(root, "kit/theme.toml"), "utf8"));
    writeFileSync(join(root, "theme.toml"), 'name = "app"\ntheme = "./other/theme.toml"\n');
    expect(await page()).toContain("<p>counted</p>");
    writeFileSync(join(root, "other/theme.toml"), "name = \n");
    const broken = await page();
    expect(broken).toContain('data-error="counted"');
    expect(broken).toContain("other/theme.toml");
  }, LOCAL);
});

test("a kit saved while a check runs is a change to problems(), and only the snapshot holds the tree to the bytes it read", async () => {
  await onKit(async (context, root) => {
    const kit = join(root, "kit/theme.toml");
    const built = readFileSync(kit, "utf8");
    process.env.EDIT_KIT = "1";
    try {
      expect((await context.problems()).map((each) => each.message)).toEqual(["kit/theme.toml changed since the last build; run breacan build"]);
      // The kit as built again, saved once more mid-read: the snapshot's problems are those of the theme it read, so they pair with its values.
      writeFileSync(kit, built);
      expect((await context.snapshot()).problems).toEqual([]);
      expect(readFileSync(kit, "utf8")).not.toBe(built);
    } finally {
      delete process.env.EDIT_KIT;
    }
  }, LOCAL);
});

test("an edit that lands after the core reads theme.toml leaves the snapshot whole: its text, values, sources and problems are the read's", async () => {
  await onKit(async (context, root) => {
    const real = files.readFile;
    const reads = spyOn(files, "readFile").mockImplementation((async (...args: Parameters<typeof real>) => {
      const bytes = await real(...args);
      // The edit lands just after theme.toml is read, before anything else reads it.
      if (resolve(String(args[0])) === join(root, "theme.toml")) writeFileSync(join(root, "theme.toml"), 'name = "edited"\ntheme = "./kit/theme.toml"\n');
      return bytes;
    }) as typeof real);
    let snapshot: Snapshot;
    try { snapshot = await context.snapshot(); } finally { reads.mockRestore(); }
    expect(snapshot.text).toBe('name = "app"\ntheme = "./kit/theme.toml"\n');
    expect(snapshot.parsed).toEqual({ tables: { name: "app", theme: "./kit/theme.toml" } });
    expect(snapshot.theme).toMatchObject({ name: "app" });
    expect(snapshot.report).toMatchObject({ ok: true, theme: { name: "app" } });
    // The check holds the tree to the bytes it parsed, which the receipt names, not to the edit on disk.
    expect(snapshot.problems).toEqual([]);
  });
});

test("studio takes theme.toml's text and name from the core's read, not from the file as it is now", async () => {
  const root = project();
  const live = await openLive(context(root, passes));
  expect(live.current().text).toBe('name = "read"\n');
  expect(live.current().name).toBe("read");
  expect(live.current().report?.theme?.name).toBe("read");
});

test("a theme.toml the core cannot read fails the refresh, naming it, and the last snapshot stands", async () => {
  const root = project();
  let text: Snapshot["text"] = 'name = "read"\n';
  const live = await openLive({ ...context(root, passes), snapshot: async () => ({ ...(await context(root, passes, text).snapshot()) }) } as CommandContext<Record<string, never>>);
  text = { error: "theme.toml: not found; run breacan init" };
  await expect(live.refresh()).rejects.toThrow("theme.toml: not found; run breacan init");
  expect(live.current().name).toBe("read");
});

test("a check that cannot give sources keeps its reason in the snapshot", async () => {
  const root = project();
  const live = await openLive(context(root, async () => { throw new Error("the check ran out of memory"); }));
  expect(live.current().report).toBeUndefined();
  expect(live.current().reportError).toBe("the check ran out of memory");
});
