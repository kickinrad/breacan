// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The core's roles: the neutral base gives each one a value that reads, a chain must cover them all, a base's
// mapping table must match what it sets, and theme.toml's [platform] tables are checked as [roles] is.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineBase, type BasePart } from "../src/addon.ts";
import { builtins } from "../src/builtins.ts";
import { cssValue } from "../src/css.ts";
import { ROLES } from "../src/roles.ts";
import scheme from "../src/scheme.ts";
import { apply, compile, loadBases, readTheme, type Theme, permutationsOf } from "../src/theme.ts";
import { contrastFailures, countRows, mappingGaps } from "./coverage.ts";

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const neutral = builtins.parts.filter((part): part is BasePart => part.kind === "base");
const theme = (base = "neutral"): Theme => ({ file: "theme.toml", name: "t", base, palette: {}, roles: {}, platform: {} });
const context = { scheme: "light" as const, read: async () => "", log() {}, warn() {} };
const load = (each: Theme, extra: BasePart[] = []) => loadBases(each, [...neutral, ...extra], (base, mode) => base.tokens({ options: {}, ...context, scheme: mode.scheme }));
const toml = (text: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-roles-"));
  dirs.push(dir);
  writeFileSync(join(dir, "theme.toml"), text);
  return readTheme(dir, "theme.toml");
};

test("neutral gives every core role a value of its type, a mapping row, and meets each role's contrast", async () => {
  const tokens = permutationsOf(theme(), await load(theme()))[0].tokens;
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  for (const role of ROLES) expect(byPath.get(role.path)?.type, role.path).toBe(role.type);
  expect(contrastFailures(tokens)).toEqual([]);
  expect(mappingGaps((await neutral[0].tokens({ options: {}, ...context })).mapping)).toEqual([]);
});

test("neutral's dark scheme gives every role a value too, and meets each role's contrast", async () => {
  const dark = { ...theme(), modes: { night: { scheme: "dark" as const, palette: {}, roles: {}, platform: {} } } };
  const [night] = permutationsOf(dark, await load(dark));
  expect(night.mode).toEqual({ name: "night", scheme: "dark" });
  for (const role of ROLES) expect(night.tokens.find((token) => token.path === role.path)?.type, role.path).toBe(role.type);
  expect(contrastFailures(night.tokens)).toEqual([]);
  // Dark is not light: the surfaces are darker than the text on them.
  const hex = (path: string) => cssValue(night.tokens.find((token) => token.path === path)!);
  expect(hex("color.surface.default")).toBe("#0d1117");
  expect(hex("color.text.default")).toBe("#f0f6fc");
});

test("the scheme base maps every core role, from a seed or a file", async () => {
  const [base] = scheme.parts as BasePart[];
  const seeded = await base.tokens({ options: { seed: "#3b5bdb", dark: false }, ...context });
  const filed = await base.tokens({ options: { file: "night.yaml", dark: false }, ...context, read: async () => Bun.file(join(import.meta.dir, "fixtures/seed/schemes/tokyo-mono-night.yaml")).text() });
  for (const { mapping } of [seeded, filed]) expect(mappingGaps(mapping)).toEqual([]);
});

test("an optional family follows color.accent.* until something sets it", async () => {
  const each = { ...theme(), palette: { rust: "#b4441c" }, roles: { "color.accent.default": "rust" } };
  const tokens = permutationsOf(each, await load(each))[0].tokens;
  expect(cssValue(tokens.find((token) => token.path === "color.accent-2.default")!)).toBe("#b4441c");
});

test("a chain that leaves a core role unset, or a base that gives one the wrong type, fails naming it", async () => {
  const root = defineBase({ name: "bare", modes: { default: "light" }, tokens: () => ({ tokens: { color: { $type: "color", focus: { $value: "#000000" } } } }) });
  await expect(load(theme("bare"), [root])).rejects.toThrow("the base chain bare gives no value to color.surface.default, ");
  const wrong = defineBase({ name: "wrong", base: "neutral", tokens: () => ({ tokens: { corner: { control: { $type: "color", $value: "#000000" } } } }) });
  await expect(load(theme("wrong"), [wrong])).rejects.toThrow("base wrong: corner.control is a dimension role, not a color");
});

test("a base's mapping must name core roles, with a source that matches what the base sets", async () => {
  const mapped = (mapping: object) => [defineBase({
    name: "mapped", base: "neutral", tokens: () => ({ tokens: { color: { focus: { $type: "color", $value: "#000000" } } }, mapping: mapping as any }),
  })];
  await expect(load(theme("mapped"), mapped({ "color.focus": { source: "published" }, "font.mono": { source: "kept" } }))).resolves.toHaveProperty("modes");
  await expect(load(theme("mapped"), mapped({ "color.focus": { source: "kept" } }))).rejects.toThrow("its mapping says color.focus is kept, but the base sets it");
  await expect(load(theme("mapped"), mapped({ "font.mono": { source: "derived" } }))).rejects.toThrow("its mapping says font.mono is derived, but the base does not set it");
  await expect(load(theme("mapped"), mapped({ "color.focuss": { source: "kept" } }))).rejects.toThrow("its mapping names color.focuss, which is neither a core role nor one of the base's tokens");
  await expect(load(theme("mapped"), mapped({ "color.focus": { source: "own" } }))).rejects.toThrow('gives color.focus the source "own"');
  await expect(load(theme("mapped"), mapped({ "color.focus": { source: "judged", token: "x.y" }, "font.mono": { source: "kept", token: "x.y" } })))
    .rejects.toThrow("gives color.focus and font.mono the same token x.y; alias one role to the other instead");
});

test("a mapping row may be resolved: published, named by the platform, with a note; coverage counts it apart", async () => {
  const row = (extra: object) => ({ "color.focus": { source: "published", ...extra } });
  const base = (mapping: object) => [defineBase({ name: "named", base: "neutral", tokens: () => ({ tokens: { color: { focus: { $type: "color", $value: "#000000" } } }, mapping: mapping as any }) })];
  await expect(load(theme("named"), base(row({ resolved: true, note: "the system colour, resolved by the OS", symbols: { swiftui: "Color.accentColor" } })))).resolves.toHaveProperty("modes");
  const said = "its mapping gives color.focus resolved, which is `resolved: true` on a published row with a note saying what the platform resolves it to";
  await expect(load(theme("named"), base(row({ resolved: true })))).rejects.toThrow(said);
  await expect(load(theme("named"), base({ "color.focus": { source: "judged", resolved: true, note: "x" } }))).rejects.toThrow(said);
  await expect(load(theme("named"), base(row({ resolved: "yes", note: "x" })))).rejects.toThrow(said);
  const counts = countRows({ "color.focus": { source: "published", resolved: true, note: "n" }, "color.scrim": { source: "published", cite: "c" }, "color.surface.default": { source: "derived", note: "n" } });
  expect(counts).toEqual({ published: 1, resolved: 1, derived: 1, judged: 0, kept: 0 });
});

test("theme.toml reads [platform.<name>.roles] and refuses any other key there", async () => {
  const read = await toml('[platform.material.roles]\nmd.sys.color.surface-dim = "#101010"\n');
  expect(read.platform).toEqual({ material: { "md.sys.color.surface-dim": "#101010" } });
  await expect(toml('[platform.material]\ndial = "native"\n')).rejects.toThrow('[platform.material] has an unknown key "dial" (expected roles, components)');
  await expect(toml('[roles]\n"md.sys.x" = 1\n').then((each) => load(each).then((loaded) => compile(each, loaded)))).rejects.toThrow("[roles] md.sys.x is not a role");
});
