// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The snapshot studio serves from: values and sources come from one read of theme.toml, and a check that cannot give
// sources keeps its own reason. A stand-in context reads and edits a real theme.toml; the real one, on a copy of the
// fixture, counts the reads of the kit.
import { expect, spyOn, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import * as files from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { CommandContext } from "breacan";
import { commandContext } from "../../core/src/build.ts";
import { loadProject } from "../../core/src/project.ts";
import { openLive } from "../src/live.ts";
import { breacan, project as fixture } from "./harness.ts";

const project = () => {
  const root = mkdtempSync(join(tmpdir(), "breacan-live-"));
  writeFileSync(join(root, "theme.toml"), 'name = "one"\n');
  return root;
};
const theme = { file: "theme.toml", statesModes: false, bases: [], platformBases: {}, kits: [], foundation: "breacan" };
const context = (root: string, report: () => Promise<unknown>) => ({
  root,
  theme: async () => theme,
  snapshot: async () => ({
    theme,
    resolved: { permutations: [], platforms: {}, mappings: {} },
    problems: [],
    report: await report().catch((error: Error) => ({ error: error.message })),
  }),
  reload: async () => {},
}) as unknown as CommandContext<Record<string, never>>;

test("a studio refresh reads the kit once, and takes every part it shows from that read", async () => {
  const root = fixture();
  // The fixture's theme as a kit that the project's theme.toml starts from.
  mkdirSync(join(root, "kit"));
  renameSync(join(root, "theme.toml"), join(root, "kit/theme.toml"));
  writeFileSync(join(root, "theme.toml"), 'name = "app"\ntheme = "./kit/theme.toml"\n');
  expect(breacan(root, "build").exitCode).toBe(0);
  // A command runs with the cwd at the project root, as the CLI starts it.
  const cwd = process.cwd();
  process.chdir(root);
  const reads = spyOn(files, "readFile");
  try {
    const loaded = await loadProject(root);
    const live = await openLive(commandContext(loaded, loaded.addons[0]!.parts[0]!, []) as CommandContext<Record<string, never>>);
    reads.mockClear();
    await live.refresh();
    // A read of the kit is a read of its text; the check also hashes its bytes, as it hashes every input, to hold the
    // tree to the receipt.
    const kit = join(root, "kit/theme.toml");
    expect(reads.mock.calls.filter(([path, encoding]) => resolve(String(path)) === kit && encoding === "utf8")).toHaveLength(1);
    const now = live.current();
    expect(now.unbuilt).toBeUndefined();
    expect(now.kits).toEqual([{ file: "kit/theme.toml", name: "harbour" }]);
    expect(now.permutations.map((each) => each.mode.name)).toEqual(["day", "night"]);
    expect(now.report?.theme?.sources).toBeDefined();
    expect(Object.keys(now.mappings).length).toBeGreaterThan(0);
  } finally {
    reads.mockRestore();
    process.chdir(cwd);
    rmSync(root, { recursive: true, force: true });
  }
});

test("a theme.toml that changes while the check reads it is read again, so the report is the new text's", async () => {
  const root = project();
  let reads = 0;
  const live = await openLive(context(root, async () => {
    // The first read of the check finds the file edited under it.
    if (++reads === 1) writeFileSync(join(root, "theme.toml"), 'name = "two"\n');
    return { ok: true, problems: [], theme: { foundation: "breacan", kits: [], sources: { day: { read: reads } } } };
  }));
  expect(reads).toBe(2);
  expect(live.current().name).toBe("two");
  expect<unknown>(live.current().report?.theme?.sources).toEqual({ day: { read: 2 } });
});

test("a theme.toml that keeps changing opens with no tokens and says why", async () => {
  const root = project();
  let edits = 0;
  const live = await openLive(context(root, async () => {
    writeFileSync(join(root, "theme.toml"), `name = "edit${++edits}"\n`);
    return { ok: true, problems: [], theme: { foundation: "breacan", kits: [], sources: {} } };
  }));
  expect(live.current().unbuilt).toContain("kept changing");
  expect(readFileSync(join(root, "theme.toml"), "utf8")).toContain("edit");
});

test("a check that cannot give sources keeps its reason in the snapshot", async () => {
  const root = project();
  const live = await openLive(context(root, async () => { throw new Error("the check ran out of memory"); }));
  expect(live.current().report).toBeUndefined();
  expect(live.current().reportError).toBe("the check ran out of memory");
});
