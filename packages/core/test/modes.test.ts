// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Modes: [modes] and each mode's tables in theme.toml, one resolver document with the modes as its modifier, and the
// css and dtcg outputs writing every mode, all through the real CLI on a fixture.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig as terrazzoConfig, parse } from "@terrazzo/parser";
import { builtins } from "../src/builtins.ts";
import { defineBase, type BasePart } from "../src/addon.ts";
import { apply, compile, loadBases, readTheme } from "../src/theme.ts";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// Night is the theme's own tables; day adds its colours, a role of its own, and reads night's ground as `night.ground`.
const THEME = `name = "two"

[modes]
default = "night"
scheme = "dark"

[modes.day]
media = "(prefers-color-scheme: light)"
scheme = "light"

[palette]
rust = "#b4441c"
ground = "#0b0b0b"

[roles]
color.surface.default = "ground"
color.accent.default = "rust"
color.surface.inverse = "day.ground"

[modes.day.palette]
ground = "#f5f2ed"

[modes.day.roles]
color.accent.default = "#275d83"
`;
const CONFIG = `import { defineConfig } from "breacan";\nimport dtcg from "breacan/dtcg";\nexport default defineConfig({ addons: [dtcg], options: { dtcg: { path: "tokens-out" } } });\n`;
const project = (theme: string, config = CONFIG) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-modes-"));
  dirs.push(dir);
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  writeFileSync(join(dir, "theme.toml"), theme);
  writeFileSync(join(dir, "breacan.config.ts"), config);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const read = (dir: string, path: string) => readFileSync(join(dir, path), "utf8");
const bases = builtins.parts.filter((part): part is BasePart => part.kind === "base");
const tokensOf = (base: BasePart, mode: { name: string; scheme: "light" | "dark" }) => base.tokens({ options: {}, mode: mode.name, scheme: mode.scheme, read: async () => "", log() {}, warn() {} });

test("a build writes the default mode as :root and each other mode as a @media block of what differs, and checks", () => {
  const dir = project(THEME);
  const built = breacan(dir, "build");
  expect(built.stderr).toBe("");
  const css = read(dir, "src/styles/tokens.css");
  expect(css).toContain(":root {\n  --color-surface-default: #0b0b0b;");
  const media = css.slice(css.indexOf("@media (prefers-color-scheme: light) {"));
  expect(media).toContain("  :root {\n    --color-surface-default: #f5f2ed;");
  expect(media).toContain("--color-accent-default: #275d83;");
  // Night's own `day.ground` is day's ground, as a colour; it does not change from mode to mode.
  expect(css).toContain("--color-surface-inverse: #f5f2ed;");
  expect(media).not.toContain("--color-surface-inverse");
  expect(media).not.toContain("--corner-control");
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0, stderr: "" });
});

test("the dtcg output writes the default mode, a file of what each other mode changes, and a resolver with the modes as its modifier", () => {
  const dir = project(THEME);
  expect(breacan(dir, "build").stdout).toContain("wrote tokens-out/two.day.tokens.json");
  const day = JSON.parse(read(dir, "tokens-out/two.day.tokens.json"));
  expect(day.color.surface.default.$value.hex).toBe("#f5f2ed");
  expect(day.color.accent.default.$value.hex).toBe("#275d83");
  expect(day.corner).toBeUndefined();
  const resolver = JSON.parse(read(dir, "tokens-out/two.resolver.json"));
  expect(resolver.modifiers.mode.default).toBe("night");
  expect(resolver.modifiers.mode.contexts).toEqual({ night: [], day: [{ $ref: "two.day.tokens.json" }] });
  expect(resolver.modifiers.mode.$extensions["com.kickinrad.breacan"]).toEqual({
    scheme: { night: "dark", day: "light" }, media: { day: "(prefers-color-scheme: light)" },
  });
});

test("compile writes one document: the modes are a modifier whose contexts are the whole stack, and Terrazzo reads it to each mode's values", async () => {
  const theme = await readTheme(project(THEME), "theme.toml");
  const loaded = await loadBases(theme, bases, tokensOf);
  expect(loaded.modes).toEqual([{ name: "night", scheme: "dark" }, { name: "day", scheme: "light", media: "(prefers-color-scheme: light)" }]);
  const document = compile(theme, loaded);
  expect(document.resolutionOrder).toEqual([{ $ref: "#/modifiers/mode" }]);
  expect(document.modifiers!.mode.default).toBe("night");
  expect(document.modifiers!.mode.contexts.night.map(({ $ref }) => $ref)).toEqual(["#/sets/comp", "#/sets/neutral", "#/sets/theme"]);
  expect(document.modifiers!.mode.contexts.day.map(({ $ref }) => $ref)).toEqual(["#/sets/comp", "#/sets/neutral", "#/sets/theme", "#/sets/theme.day"]);
  const dir = mkdtempSync(join(tmpdir(), "breacan-resolver-"));
  dirs.push(dir);
  const file = join(dir, "two.resolver.json");
  writeFileSync(file, JSON.stringify(document));
  const permutations = apply(document);
  expect(permutations.map(({ input }) => input)).toEqual([{ mode: "night" }, { mode: "day" }]);
  const url = pathToFileURL(file);
  const { resolver } = await parse([{ filename: url, src: readFileSync(file, "utf8") }], { config: terrazzoConfig({}, { cwd: new URL("./", url) }) });
  for (const { input, tokens: own, components } of permutations) {
    const tokens = [...own, ...components];
    const theirs = resolver.apply(input);
    expect(Object.keys(theirs).sort()).toEqual(tokens.map((token) => token.path).sort());
    for (const token of tokens) if (token.type === "color") expect(theirs[token.path].$value.components, `${input.mode} ${token.path}`).toEqual(token.value.components);
  }
});

test("a theme with no [modes] takes its base's modes, and neutral's one mode needs no modifier", async () => {
  const theme = await readTheme(project('name = "one"\n'), "theme.toml");
  const loaded = await loadBases(theme, bases, tokensOf);
  expect(loaded.modes).toEqual([{ name: "default", scheme: "light" }]);
  const document = compile(theme, loaded);
  expect(document.modifiers).toBeUndefined();
  expect(apply(document).map(({ input }) => input)).toEqual([{}]);
});

test("a mode with no scheme fails naming the theme's modes and the chain's", async () => {
  const theme = await readTheme(project(THEME.replace('scheme = "light"\n', "")), "theme.toml");
  await expect(loadBases(theme, bases, tokensOf)).rejects.toThrow('the mode "day" has no scheme: give it scheme = "light" or "dark", or name one of the modes the base chain declares (theme modes: night, day; chain modes: default)');
});

test("a mode that is misdeclared fails, naming it", async () => {
  const fails = (theme: string) => readTheme(project(theme), "theme.toml").then(() => "", (error) => (error as Error).message);
  expect(await fails('[modes]\nscheme = "dark"\n')).toContain('[modes] needs default = "<mode name>"');
  expect(await fails('[modes]\ndefault = "default"\n')).toContain('"default" itself is not a mode name');
  expect(await fails('[modes]\ndefault = "night"\nmedia = "(x)"\n')).toContain('[modes] media must be a table');
  expect(await fails('[modes.default]\nmedia = "(x)"\n')).toContain('a mode is never named "default"');
  expect(await fails('[modes]\ndefault = "night"\n[modes.day]\nscheme = "light"\n')).toContain("[modes.day] needs media");
  expect(await fails('[modes]\ndefault = "night"\n[modes.day]\nmedia = "(x)"\nscheme = "pink"\n')).toContain('[modes.day] scheme must be "light" or "dark"');
  expect(await fails('[modes]\ndefault = "night"\n[modes.day]\nmedia = "(x)"\ncolors = 1\n')).toContain('[modes.day] has an unknown key "colors"');
  expect(await fails('[modes]\ndefault = "night"\nscheme = "pink"\n')).toContain('[modes] scheme must be "light" or "dark"');
  expect(await fails('[modes]\ndefault = "night"\n[modes.night]\nmedia = "(x)"\n')).toContain("[modes] night is the default mode");
  expect(await fails('[palette.day]\nrust = "#b4441c"\n')).toContain("[palette] day must be a hex");
});

test("a role in a mode is checked against that mode's tables: a colour the mode lacks, or a role no base has, fails naming the table", async () => {
  const run = (text: string) => breacan(project(text), "build").stderr;
  expect(run(THEME.replace('"#275d83"', '"nowhere"'))).toContain("[modes.day.roles] color.accent.default");
  expect(run(THEME.replace('"day.ground"', '"night.nothing"'))).toContain("the mode night has no palette colour nothing");
  expect(run(`${THEME}\n[modes.day.platform.material.roles]\n"md.sys.color.surface-bright" = "ground"\n`)).toContain("[modes.day.platform.material] names a base this theme does not start from");
});

test("a decimal length is a length even when a mode has a number for a name", async () => {
  const text = THEME.replaceAll("day", "1a").replace('color.surface.inverse = "1a.ground"', 'color.surface.inverse = "1a.ground"\ncorner.control = "1.5rem"');
  const theme = await readTheme(project(text), "theme.toml");
  const [night, one] = apply(compile(theme, await loadBases(theme, bases, tokensOf)));
  expect(night.tokens.find((token) => token.path === "corner.control")!.value).toEqual({ value: 1.5, unit: "rem" });
  expect(one.input).toEqual({ mode: "1a" });
  expect(night.tokens.find((token) => token.path === "color.surface.inverse")!.value).toMatchObject({ hex: "#f5f2ed" });
});

test("a mode named with a whole number is refused, since an object would list it before the default", async () => {
  await expect(readTheme(project(THEME.replaceAll("day", "1")), "theme.toml")).rejects.toThrow('the mode name "1" is a whole number');
});

test("a part whose set name a mode would take fails naming the set, rather than being replaced", async () => {
  const theme = await readTheme(project(THEME), "theme.toml");
  const clash = defineBase({ name: "theme.day", base: "neutral", tokens: () => ({ tokens: {} }) });
  const loaded = await loadBases({ ...theme, base: "theme.day" }, [...bases, clash], tokensOf);
  expect(() => compile({ ...theme, base: "theme.day" }, loaded)).toThrow('two parts of the build make a set named "theme.day"');
});

test("breacan/css gives a text style's fields as CSS, and fails on a missing one", async () => {
  const { cssTypography } = await import("../src/css.ts");
  const theme = await readTheme(project('name = "one"\n'), "theme.toml");
  const [{ tokens }] = apply(compile(theme, await loadBases(theme, bases, tokensOf)));
  const body = tokens.find((token) => token.path === "type.body")!;
  expect(cssTypography(body.value as never)).toEqual({ fontFamily: "system-ui, sans-serif", fontSize: "16px", fontWeight: 400, lineHeight: 1.5, letterSpacing: "0px" });
  expect(() => cssTypography({ fontSize: "16px" })).toThrow("Typography is missing fontFamily");
});
