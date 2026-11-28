// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Modes: a theme's [modes], its per-mode palette and roles, and one resolution per mode through a real build.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineBase, type BasePart } from "../src/addon.ts";
import { builtins } from "../src/builtins.ts";
import { cssValue } from "../src/css.ts";
import { permutationsOf, readTheme } from "../src/theme.ts";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const THEME = `name = "two"

[modes]
default = "night"
day = "(prefers-color-scheme: light)"

[palette]
rust = "#b4441c"

[palette.night]
ground = "#0b0b0b"

[palette.day]
ground = "#f5f2ed"

[roles]
color.surface.default = "ground"
color.accent.default = "rust"

[roles.day]
color.accent.default = "#275d83"
`;
const project = (theme: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-modes-"));
  dirs.push(dir);
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  writeFileSync(join(dir, "theme.toml"), theme);
  return dir;
};
const bases = builtins.parts.filter((part): part is BasePart => part.kind === "base");
const tokensOf = (mode: string[]) => (base: BasePart, each: string) => { mode.push(each); return base.tokens({ options: {}, mode: each, read: async () => "", log() {}, warn() {} }); };
const hex = (tokens: { path: string }[], path: string) => cssValue(tokens.find((token) => token.path === path) as never);

test("a theme with modes resolves once per mode, the default first, each with its own palette and roles", async () => {
  const seen: string[] = [];
  const permutations = await permutationsOf(await readTheme(project(THEME), "theme.toml"), tokensOf(seen), bases, []);
  expect(permutations.map(({ input }) => input)).toEqual([{ mode: "night" }, { mode: "day" }]);
  expect(seen).toEqual(["night", "day"]);
  expect(hex(permutations[0].tokens, "color.surface.default")).toBe("#0b0b0b");
  expect(hex(permutations[1].tokens, "color.surface.default")).toBe("#f5f2ed");
  expect(hex(permutations[0].tokens, "color.accent.default")).toBe("#b4441c");
  expect(hex(permutations[1].tokens, "color.accent.default")).toBe("#275d83");
});

test("a base is asked for each mode by name, so a base can answer one differently", async () => {
  const dark = defineBase({ name: "mood", base: "neutral", tokens: ({ mode }) => ({ tokens: { color: { text: { default: { $type: "color", $value: mode === "night" ? "#ffffff" : "#000000" } } } } }) });
  const theme = await readTheme(project(THEME.replace('name = "two"', 'name = "two"\nbase = "mood"')), "theme.toml");
  const [night, day] = await permutationsOf(theme, tokensOf([]), [...bases, dark], []);
  expect(hex(night.tokens, "color.text.default")).toBe("#ffffff");
  expect(hex(day.tokens, "color.text.default")).toBe("#000000");
});

test("a theme with no modes resolves once, with no mode input", async () => {
  const permutations = await permutationsOf(await readTheme(project('name = "one"\n'), "theme.toml"), tokensOf([]), bases, []);
  expect(permutations.map(({ input }) => input)).toEqual([{}]);
});

test("a mode that is misdeclared fails, naming it", async () => {
  const fails = async (theme: string) => readTheme(project(theme), "theme.toml").then(() => "", (error) => (error as Error).message);
  expect(await fails('[modes]\nday = "(x)"\n')).toContain('[modes] needs default = "<mode name>"');
  expect(await fails('[modes]\ndefault = "night"\nday = 3\n')).toContain("[modes] day must be the media query");
  expect(await fails('[modes]\ndefault = "night"\n[palette.day]\nrust = "#b4441c"\n')).toContain("[palette.day] names a mode [modes] does not have (modes: night)");
  expect(await fails('[palette.night]\nrust = "#b4441c"\n')).toContain("[palette.night] names a mode [modes] does not have (modes: none)");
  expect(await fails('[modes]\ndefault = "color"\n')).toContain("[modes] color is the name of a role group");
});

test("a build with modes writes the default mode's stylesheet and checks", () => {
  const dir = project(THEME);
  const run = (verb: string) => Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), verb], { cwd: dir });
  expect(run("build").stderr.toString()).toBe("");
  expect(readFileSync(join(dir, "src/styles/tokens.css"), "utf8")).toContain("--color-surface-default: #0b0b0b;");
  expect(run("check").exitCode).toBe(0);
});
