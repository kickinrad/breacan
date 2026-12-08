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
import { apply, compile, loadBases, readTheme, permutationsOf } from "../src/theme.ts";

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
rust = "#e8825a"
ground = "#0b0b0b"

[roles]
color.surface.default = "ground"
color.accent.default = "rust"
color.surface.inverse = "day.ground"

[modes.day.palette]
ground = "#f5f2ed"

[modes.day.roles]
color.accent.default = "#275d83"
color.surface.inverse = "night.ground"
`;
const CONFIG = `import { defineConfig } from "breacan";\nimport dtcg from "breacan/dtcg";\nimport web from "breacan/web";\nexport default defineConfig({ addons: [web, dtcg], options: { web: { components: false }, dtcg: { path: "tokens-out" } } });\n`;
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
const tokensOf = (base: BasePart, mode: { name: string; scheme: "light" | "dark" }) => base.tokens({ options: {}, scheme: mode.scheme, read: async () => "", log() {}, warn() {} });

test("a build writes :root with its color-scheme, a @media block and a [data-theme] pin for each mode, and checks", () => {
  const dir = project(THEME);
  const built = breacan(dir, "build");
  expect(built.stderr).toBe("");
  const css = read(dir, "src/styles/tokens.css");
  expect(css).toContain(":root {\n  color-scheme: dark;\n  --color-surface-default: #0b0b0b;");
  const block = (selector: string) => css.slice(css.indexOf(selector), css.indexOf("\n}\n", css.indexOf(selector)) + 3);
  const media = block("@media (prefers-color-scheme: light) {");
  expect(media).toContain("  :root:not([data-theme]) {\n    color-scheme: light;\n    --color-surface-default: #f5f2ed;");
  expect(media).toContain("--color-accent-default: #275d83;");
  // `day.ground` is day's ground in every mode, and night's inverse surface is it; day's is night's.
  expect(css).toContain("--color-surface-inverse: #f5f2ed;");
  expect(media).toContain("--color-surface-inverse: #0b0b0b;");
  // A block holds what varies between modes, not what never does.
  expect(media).not.toContain("--corner-control");
  expect(block('[data-theme="night"] {')).toContain("color-scheme: dark;\n  --color-surface-default: #0b0b0b;");
  expect(block('[data-theme="day"] {')).toContain("color-scheme: light;\n  --color-surface-default: #f5f2ed;");
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0, stderr: "" });
});

test("two modes whose queries both match leave the later mode whole, not a mix", () => {
  const dir = project(`${THEME}
[modes.dusk]
media = "(min-width: 1px)"
scheme = "dark"

[modes.dusk.roles]
color.surface.inverse = "day.ground"
`.replace('media = "(prefers-color-scheme: light)"', 'media = "(min-width: 1px)"'));
  expect(breacan(dir, "build").stderr).toBe("");
  const css = read(dir, "src/styles/tokens.css");
  const medias = [...css.matchAll(/@media \(min-width: 1px\) \{\n  :root:not\(\[data-theme\]\) \{\n([\s\S]*?)\n  \}\n\}/g)].map((each) => each[1]);
  expect(medias).toHaveLength(2);
  const names = (text: string) => [...text.matchAll(/--([a-z0-9-]+):/g)].map((each) => each[1]);
  // The later block names every token the earlier one does, so it replaces all of them.
  expect(names(medias[1])).toEqual(names(medias[0]));
  expect(medias[1]).toContain("color-scheme: dark;");
  expect(medias[1]).toContain("--color-surface-default: #0b0b0b;");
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
  expect(document.modifiers!.mode.contexts.night.map(({ $ref }) => $ref)).toEqual(["#/sets/comp", "#/sets/tartan.night", "#/sets/theme"]);
  expect(document.modifiers!.mode.contexts.day.map(({ $ref }) => $ref)).toEqual(["#/sets/comp", "#/sets/tartan.day", "#/sets/theme", "#/sets/theme.day"]);
  const dir = mkdtempSync(join(tmpdir(), "breacan-resolver-"));
  dirs.push(dir);
  const file = join(dir, "two.resolver.json");
  writeFileSync(file, JSON.stringify(document));
  const permutations = apply(document, loaded.modes);
  expect(permutations.map(({ input }) => input)).toEqual([{ mode: "night" }, { mode: "day" }]);
  const url = pathToFileURL(file);
  const { resolver } = await parse([{ filename: url, src: readFileSync(file, "utf8") }], { config: terrazzoConfig({}, { cwd: new URL("./", url) }) });
  for (const { input, tokens: own, components } of permutations) {
    const tokens = [...own, ...components];
    const theirs = resolver.apply(input);
    expect(Object.keys(theirs).sort()).toEqual(tokens.map((token) => token.path).sort());
    for (const token of tokens) if (token.type === "color") expect((theirs[token.path].$value as { components: unknown }).components, `${input.mode} ${token.path}`).toEqual(token.value.components);
  }
});

test("a theme with no [modes] takes its base's modes, and tartan's one mode needs no modifier", async () => {
  const theme = await readTheme(project('name = "one"\n'), "theme.toml");
  const loaded = await loadBases(theme, bases, tokensOf);
  expect(loaded.modes).toEqual([{ name: "default", scheme: "light" }]);
  const document = compile(theme, loaded);
  expect(document.modifiers).toBeUndefined();
  expect(apply(document, loaded.modes).map(({ input }) => input)).toEqual([{}]);
});

test("a mode with no scheme fails naming the theme's modes and the chain's", async () => {
  const theme = await readTheme(project(THEME.replace('scheme = "light"\n', "")), "theme.toml");
  await expect(loadBases(theme, bases, tokensOf)).rejects.toThrow('the mode "day" has no scheme: give it scheme = "light" or "dark", or name one of the modes the base chain declares (theme modes: night, day; chain modes: default)');
});

test("a mode that is misdeclared fails, naming it", async () => {
  const fails = (theme: string) => readTheme(project(theme), "theme.toml").then(() => "", (error) => (error as Error).message);
  expect(await fails('[modes]\nscheme = "dark"\n')).toContain('the modes setting needs default = "<mode name>"');
  expect(await fails('[modes]\ndefault = "default"\n')).toContain('"default" itself is not a mode name');
  expect(await fails('[modes]\ndefault = "night"\nmedia = "(x)"\n')).toContain('the mode media must be a table');
  expect(await fails('[modes.default]\nmedia = "(x)"\n')).toContain('a mode is never named "default"');
  expect(await fails('[modes]\ndefault = "night"\n[modes.day]\nscheme = "light"\n')).toContain("the mode day needs media");
  expect(await fails('[modes]\ndefault = "night"\n[modes.day]\nmedia = "(x)"\nscheme = "pink"\n')).toContain('modes.day scheme must be "light" or "dark"');
  expect(await fails('[modes]\ndefault = "night"\n[modes.day]\nmedia = "(x)"\ncolors = 1\n')).toContain('the mode day has an unknown key "colors"');
  expect(await fails('[modes]\ndefault = "night"\nscheme = "pink"\n')).toContain('modes scheme must be "light" or "dark"');
  expect(await fails('[modes]\ndefault = "night"\n[modes.night]\nmedia = "(x)"\n')).toContain("night is the default mode");
  expect(await fails('[palette.day]\nrust = "#e8825a"\n')).toContain("palette day must be a hex");
});

test("a role in a mode is checked against that mode's tables: a colour the mode lacks, or a role no base has, fails naming the table", async () => {
  const run = (text: string) => breacan(project(text), "build").stderr;
  expect(run(THEME.replace('"#275d83"', '"nowhere"'))).toContain("modes.day.roles color.accent.default");
  expect(run(THEME.replace('"day.ground"', '"night.nothing"'))).toContain("the mode night has no palette colour nothing");
  expect(run(`${THEME}\n[modes.day.system.material.roles]\n"md.sys.color.surface-bright" = "ground"\n`)).toContain("the system material names no base this project has (bases: tartan)");
});

test("a decimal length is a length even when a mode has a number for a name", async () => {
  const text = THEME.replaceAll("day", "1a").replace('color.surface.inverse = "1a.ground"', 'color.surface.inverse = "1a.ground"\ncorner.control = "1.5rem"');
  const theme = await readTheme(project(text), "theme.toml");
  const [night, one] = permutationsOf(theme, await loadBases(theme, bases, tokensOf));
  expect(night.tokens.find((token) => token.path === "corner.control")!.value).toEqual({ value: 1.5, unit: "rem" });
  expect(one.input).toEqual({ mode: "1a" });
  expect(night.tokens.find((token) => token.path === "color.surface.inverse")!.value).toMatchObject({ hex: "#f5f2ed" });
});

test("a mode named with a whole number is refused, since an object would list it before the default", async () => {
  await expect(readTheme(project(THEME.replaceAll("day", "1")), "theme.toml")).rejects.toThrow('the mode name "1" is a whole number');
});

test("a part whose set name a mode would take fails naming the set, rather than being replaced", async () => {
  const theme = await readTheme(project(THEME), "theme.toml");
  const clash = defineBase({ name: "theme.day", base: "tartan", tokens: () => ({ tokens: {} }) });
  const loaded = await loadBases({ ...theme, base: "theme.day" }, [...bases, clash], tokensOf);
  expect(() => compile({ ...theme, base: "theme.day" }, loaded)).toThrow('two parts of the build make a set named "theme.day"');
});

test("breacan/css gives a text style's fields as CSS, and fails on a missing one", async () => {
  const { cssTypography } = await import("../src/css.ts");
  const theme = await readTheme(project('name = "one"\n'), "theme.toml");
  const [{ tokens }] = permutationsOf(theme, await loadBases(theme, bases, tokensOf));
  const body = tokens.find((token) => token.path === "type.body")!;
  expect(cssTypography(body.value as never)).toEqual({ fontFamily: "system-ui, sans-serif", fontSize: "16px", fontWeight: 400, lineHeight: 1.5, letterSpacing: "0px" });
  expect(() => cssTypography({ fontSize: "16px" })).toThrow("Typography is missing fontFamily");
});

// What the build says for a theme.toml text, or "" when it builds.
const says = (theme: string, config?: string) => breacan(project(theme, config), "build").stderr;

test("a mode whose scheme the colours contradict fails, naming the mode and the line to add", () => {
  // A dark kit on tartan with no [modes]: tartan's one mode is light.
  const dark = 'name = "k"\n\n[palette]\ncrust = "#141414"\ntext = "#ffffff"\n\n[roles]\ncolor.surface.default = "crust"\ncolor.text.default = "text"\n';
  expect(says(dark)).toContain('the mode "default" does not hold:\nits scheme is light, but color.surface.default (#141414) is darker than color.text.default (#ffffff); state scheme = "dark" for it');
  expect(says(dark.replace('\n[palette]', '\n[modes]\ndefault = "night"\nscheme = "dark"\n\n[palette]'))).toBe("");
  // In a second mode: a light day that says it is dark gets tartan's dark text, which the light ground cannot hold.
  expect(says(THEME.replace('scheme = "light"', 'scheme = "dark"'))).toMatch(/the mode "day" does not hold:\ncolor\.text\.default \(#f0f6fc\) reads 1\.\d\d:1 on color\.surface\.default \(#f5f2ed\)/);
});

test("every role's contrast pair is held in every mode, naming the mode, the pair and the ratio", () => {
  const white = THEME.replace('ground = "#f5f2ed"', 'ground = "#f5f2ed"\nink = "#ffffff"').replace('[modes.day.roles]', '[modes.day.roles]\ncolor.text.default = "ink"');
  const said = says(white);
  expect(said).toContain('the mode "day" does not hold:');
  expect(said).toMatch(/color\.text\.default \(#ffffff\) reads 1\.\d\d:1 on color\.surface\.default \(#f5f2ed\), below the 4\.5:1 it needs/);
  // The rendered components are held too, whether or not their roles are what fails.
  expect(said).toMatch(/comp\.card\.root\.color \(#ffffff\) reads [\d.]+:1 on comp\.card\.root\.background \(#[0-9a-f]{6}\), below the 4\.5:1 that color\.text\.default needs/);
});

test("a media query that is no media query list fails naming the table", () => {
  for (const bad of ["prefers-color-scheme: light", "(prefers-color-scheme: light", "screen and", ""]) {
    expect(says(THEME.replace('"(prefers-color-scheme: light)"', JSON.stringify(bad))), bad).toMatch(/the mode day (needs media|media ".*" is not a media query list)/);
  }
  expect(says(THEME.replace('"(prefers-color-scheme: light)"', '"screen and (min-width: 40rem), print"'))).toBe("");
});

test("a mode-colour reference has two parts, and a mode is never named for a token group or scheme", async () => {
  expect(says(THEME.replace('"day.ground"', '"day.ground.typo"'))).toContain('a colour of another mode is `<mode>.<name>`, two parts');
  for (const group of ["color", "palette", "comp"]) expect(says(THEME.replaceAll("day", group)), group).toMatch(/the mode name "\w+" is a token group/);
  // A group only a base has is found once the base is loaded.
  const platform = defineBase({ name: "platform", base: "tartan", tokens: () => ({ tokens: { md: { sys: { $type: "number", one: { $value: 1 } } } } }) });
  const theme = await readTheme(project(THEME.replaceAll("day", "md")), "theme.toml");
  await expect(loadBases({ ...theme, base: "platform" }, [...bases, platform], tokensOf)).rejects.toThrow('the mode name "md" is a token group the base platform sets');
  expect(says('[modes]\ndefault = "night"\n[modes.scheme]\nmedia = "(x)"\n')).toContain('the modes setting has a table named scheme, which is not a mode: a mode is never named "scheme"');
});

test("a mode named for an Object property builds, since no lookup reads the prototype", () => {
  const dir = project(THEME.replaceAll("day", "constructor"));
  expect(breacan(dir, "build").stderr).toBe("");
  expect(read(dir, "src/styles/tokens.css")).toContain('[data-theme="constructor"] {');
});

test("a part name with a dot is refused, so a set made for a mode cannot meet a part's", () => {
  const config = `import { defineConfig } from "breacan";\nexport default defineConfig({ addons: [{ name: "extra", contract: 2, parts: [{ kind: "input", name: "tartan.night", load: () => ({ tokens: { x: { $type: "number", one: { $value: 1 } } } }) }] }] });\n`;
  expect(says(THEME, config)).toContain('extra: a part\'s name cannot hold a "." ("tartan.night")');
});

test("a colour the checks cannot measure fails, rather than skipping its pair", async () => {
  const ghost = defineBase({ name: "ghost", base: "tartan", tokens: () => ({ tokens: { color: { text: { default: { $type: "color", $value: { colorSpace: "srgb", components: [0, 0, 0], alpha: 0 } } } } } }) });
  const theme = await readTheme(project('name = "g"\nfoundation = "ghost"\n'), "theme.toml");
  const loaded = await loadBases(theme, [...bases, ghost], tokensOf);
  expect(() => permutationsOf(theme, loaded)).toThrow("color.text.default is not an opaque colour, so no ratio can be measured for it");
});

test("a mode that lacks a token another mode has resets it, so a later block clears an earlier one's value", async () => {
  // A palette colour only the middle mode has: its block sets it, and the last mode's block resets it.
  const text = THEME.replace('media = "(prefers-color-scheme: light)"', 'media = "(min-width: 1px)"').replace('[modes.day.palette]\nground = "#f5f2ed"', '[modes.day.palette]\nground = "#f5f2ed"\nonly-day = "#112233"')
    + '\n[modes.dusk]\nmedia = "(min-width: 1px)"\nscheme = "dark"\n';
  const dir = project(text);
  expect(breacan(dir, "build").stderr).toBe("");
  const css = read(dir, "src/styles/tokens.css");
  const medias = [...css.matchAll(/@media \(min-width: 1px\) \{\n  :root:not\(\[data-theme\]\) \{\n([\s\S]*?)\n  \}\n\}/g)].map((each) => each[1]);
  expect(medias).toHaveLength(2);
  expect(medias[0]).toContain("--palette-only-day: #112233;");
  expect(medias[1]).toContain("--palette-only-day: initial;");
  expect(css).not.toMatch(/:root \{[^}]*--palette-only-day/);
  expect(css).toMatch(/\[data-theme="night"\] \{[^}]*--palette-only-day: initial;/);
});

test("a media feature with no value, or with a separator in it, is no media query", () => {
  for (const bad of ["screen and (min-width: )", "screen and (min-width: 40rem; color: red)", "(min-width: {x})", "(width >= )"]) {
    expect(says(THEME.replace('"(prefers-color-scheme: light)"', JSON.stringify(bad))), bad).toContain("is not a media query list");
  }
});

test("a colour with a `none` component, or a hex that is no #rrggbb fails, naming the token, rather than reading as NaN", async () => {
  const base = (value: unknown) => defineBase({ name: "odd", base: "tartan", tokens: () => ({ tokens: { color: { text: { default: { $type: "color", $value: value } } } } }) });
  for (const [what, value] of [["none", { colorSpace: "srgb", components: ["none", 0, 0] }], ["a bad hex", { colorSpace: "srgb", components: [0, 0, 0], hex: "#12" }]] as const) {
    const theme = await readTheme(project('name = "o"\nfoundation = "odd"\n'), "theme.toml");
    const loaded = await loadBases(theme, [...bases, base(value)], tokensOf);
    expect(() => permutationsOf(theme, loaded), what).toThrow("color.text.default is not an opaque colour, so no ratio can be measured for it");
  }
});

test("a media query list is held to a strict CSS parser: whatever lightningcss rejects, isMediaQueryList rejects", async () => {
  const { transform } = await import("lightningcss");
  const { isMediaQueryList } = await import("../src/theme.ts");
  const parses = (query: string) => { try { transform({ filename: "x.css", code: Buffer.from(`@media ${query} { a { color: red } }`), errorRecovery: false }); return true; } catch { return false; } };
  const corpus = [
    "(min-width: 1px, print)", "(min-width: 1px), print", "(prefers-color-scheme: light)", "screen and (min-width: 40rem), print", "(width >= 600px)", "(400px <= width <= 700px)",
    "(min-width: )", "(min-width: 40rem; color: red)", "(width >= )", "prefers-color-scheme: light", "(a: b", "x)", "(min-width: {x})", "not (hover)", "((hover) and (pointer: fine))",
    "print and (min-width: 1px, max-width: 2px)", "(color-gamut: p3), (hover: hover)",
  ];
  for (const query of corpus) if (!parses(query)) expect(isMediaQueryList(query), query).toBe(false);
  // And the cases the parser takes that the shape check must too.
  for (const query of ["(min-width: 1px), print", "(prefers-color-scheme: light)", "screen and (min-width: 40rem), print", "not (hover)"]) expect(isMediaQueryList(query), query).toBe(true);
  expect(says(THEME.replace('"(prefers-color-scheme: light)"', '"(min-width: 1px, print)"'))).toContain('the mode day media "(min-width: 1px, print)" is not a media query list');
});
