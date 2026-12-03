// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The snapshot studio serves from: values and sources come from one read of theme.toml, and a check that cannot give
// sources keeps its own reason. A stand-in context reads and edits a real theme.toml.
import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CommandContext } from "breacan";
import { openLive } from "../src/live.ts";

const project = () => {
  const root = mkdtempSync(join(tmpdir(), "breacan-live-"));
  writeFileSync(join(root, "theme.toml"), 'name = "one"\n');
  return root;
};
const context = (root: string, report: () => Promise<unknown>) => ({
  root,
  theme: async () => ({ file: "theme.toml", statesModes: false, bases: [], platformBases: {}, kits: [], foundation: "breacan" }),
  tokens: async () => [],
  problems: async () => [],
  platforms: async () => ({}),
  mappings: async () => ({}),
  reload: async () => {},
  report,
}) as unknown as CommandContext<Record<string, never>>;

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
