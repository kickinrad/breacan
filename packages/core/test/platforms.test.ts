// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Platform sets, token provenance and the theme's own [tokens], through the real CLI on a fixture. A stand-in output
// writes what an output is given (ctx.permutations and ctx.platforms) as JSON, so each test reads what an output sees.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// Two stand-in platform bases, `fruit` and `mint`, each with a token group of its own and its own idea of the surface;
// an input with a token of its own; and the dump output.
const ADDON = `import { defineAddon, defineBase, defineInput, defineOutput } from "breacan";
const colour = (hex) => ({ colorSpace: "srgb", components: [1, 2, 3].map((at) => parseInt(hex.slice(at * 2 - 1, at * 2 + 1), 16) / 255), hex });
const platform = (name, light, dark) => defineBase({
  name, base: "neutral", modes: { light: "light", dark: "dark" },
  tokens: ({ scheme }) => ({ tokens: { [name]: { $type: "color", tint: { $value: colour(scheme === "dark" ? dark : light) } }, color: { surface: { raised: { $type: "color", $value: colour(scheme === "dark" ? "#202020" : "#f5f5f5") } } } } }),
});
export default defineAddon({ name: "stand-ins", parts: [
  platform("fruit", "#aa0000", "#ff5555"), platform("mint", "#00aa00", "#55ff55"),
  defineBase({ name: "plain", base: "neutral", modes: { default: "light" }, tokens: () => ({ tokens: {} }) }),
  defineBase({ name: "kitbase", base: "neutral", tokens: () => ({ tokens: { kit: { $type: "dimension", gap: { $value: { value: 4, unit: "px" } } } } }) }),
  defineInput({ name: "from-input", load: () => ({ tokens: { input: { $type: "number", answer: { $value: 42 } } } }) }),
  defineOutput({ name: "dump", options: { path: { type: "string", description: "x", default: "dump.json" } }, write: ({ permutations, platforms, theme, options }) => [{
    path: options.path, content: JSON.stringify({
      modes: theme.modes,
      own: permutations.map((each) => ({ mode: each.mode.name, platform: each.platform ?? null, tokens: Object.fromEntries(each.tokens.map((token) => [token.path, [token.setBy, token.value?.hex ?? token.value]])), components: Object.fromEntries(each.components.map((token) => [token.path, token.setBy])) })),
      platforms: Object.fromEntries(Object.entries(platforms).map(([name, family]) => [name, { modes: family.modes.map((mode) => mode.name), permutations: family.permutations.map((each) => ({ mode: each.mode.name, platform: each.platform, tokens: Object.fromEntries(each.tokens.map((token) => [token.path, [token.setBy, token.value?.hex ?? token.value]])) })) }])),
    }),
  }] }),
] });
`;
const project = (theme: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-platforms-"));
  dirs.push(dir);
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  writeFileSync(join(dir, "theme.toml"), theme);
  writeFileSync(join(dir, "stand-ins.ts"), ADDON);
  writeFileSync(join(dir, "breacan.config.ts"), 'import { defineConfig } from "breacan";\nimport standIns from "./stand-ins.ts";\nexport default defineConfig({ addons: [standIns] });\n');
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const dump = (dir: string) => {
  expect(breacan(dir, "build").stderr).toBe("");
  return JSON.parse(readFileSync(join(dir, "dump.json"), "utf8"));
};
const says = (theme: string) => breacan(project(theme), "build").stderr;

const BOTH = `name = "both"

[palette]
ground = "#ffffff"

[roles]
color.surface.default = "ground"

[platform.fruit.roles]
"fruit.tint" = "#112233"

[modes]
default = "light"
scheme = "light"

[modes.dark]
media = "(prefers-color-scheme: dark)"
scheme = "dark"

[modes.dark.palette]
ground = "#0d1117"

[modes.dark.platform.mint.roles]
"mint.tint" = "#445566"
`;

test("a theme that declares two platforms gets a family for each, not one linear chain, and its own resolutions stay platform-free", () => {
  const out = dump(project(BOTH));
  // The theme's own resolutions: neutral's chain, both modes, neither platform's tokens.
  expect(out.own.map((each: any) => [each.mode, each.platform])).toEqual([["light", null], ["dark", null]]);
  expect(out.own[0].tokens["fruit.tint"]).toBeUndefined();
  expect(out.own[0].tokens["mint.tint"]).toBeUndefined();
  expect(Object.keys(out.platforms)).toEqual(["fruit", "mint"]);
  for (const name of ["fruit", "mint"]) {
    expect(out.platforms[name].modes).toEqual(["light", "dark"]);
    expect(out.platforms[name].permutations.map((each: any) => [each.mode, each.platform])).toEqual([["light", name], ["dark", name]]);
  }
  const [fruit, mint] = [out.platforms.fruit, out.platforms.mint];
  // Each family has its own platform's base and not the other's, and the platform's own value for a role it fills in.
  expect(fruit.permutations[0].tokens["mint.tint"]).toBeUndefined();
  expect(mint.permutations[0].tokens["fruit.tint"]).toBeUndefined();
  expect(fruit.permutations[0].tokens["color.surface.raised"][1]).toBe("#f5f5f5");
  // A platform's table is applied to its family alone, in the mode it is for.
  expect(fruit.permutations[0].tokens["fruit.tint"][1]).toBe("#112233");
  expect(fruit.permutations[1].tokens["fruit.tint"][1]).toBe("#112233");
  expect(mint.permutations[0].tokens["mint.tint"][1]).toBe("#00aa00");
  expect(mint.permutations[1].tokens["mint.tint"][1]).toBe("#445566");
  // The theme's tables reach every family, and the theme's colour is not the platform's.
  expect(fruit.permutations[0].tokens["color.surface.default"][1]).toBe("#ffffff");
  expect(mint.permutations[1].tokens["color.surface.default"][1]).toBe("#0d1117");
});

test("a platform's base is under the theme's chain, so what the theme or a kit base sets wins over what the platform fills in", () => {
  const out = dump(project(`${BOTH.replace('color.surface.default = "ground"', 'color.surface.default = "ground"\ncolor.surface.raised = "#f1f5f9"')}\n[modes.dark.roles]\ncolor.surface.raised = "#202830"\n`));
  // Fruit fills color.surface.raised in itself, and the theme sets it: the theme's wins, in every family.
  expect(out.platforms.fruit.permutations[0].tokens["color.surface.raised"]).toEqual(["theme", "#f1f5f9"]);
  expect(out.platforms.mint.permutations[1].tokens["color.surface.raised"]).toEqual(["theme", "#202830"]);
  // And where the theme says nothing, the platform's value stands, as the base chain's.
  expect(out.platforms.fruit.permutations[0].tokens["color.surface.overlay"][0]).toBe("base");
});

test("a platform name that names no base fails; a platform with no table of its own is not declared", () => {
  expect(says(BOTH.replace("[platform.fruit.roles]", "[platform.pear.roles]"))).toContain("[platform.pear] names no base this project has (bases: neutral, fruit, mint, plain, kitbase)");
  expect(Object.keys(dump(project('name = "none"\n')).platforms)).toEqual([]);
  // A bare table declares the platform, with nothing to set.
  expect(Object.keys(dump(project('name = "bare"\n\n[platform.mint]\n')).platforms)).toEqual(["mint"]);
});

test("each token says what set it: the theme's tables, the base chain, an input, a mode's tables", () => {
  const theme = `${BOTH}\n[components]\n"comp.chip.root.height" = "36px"\n\n[modes.dark.roles]\ncolor.accent.default = "#ff9a62"\n`;
  const out = dump(project(theme));
  const [light, dark] = out.own;
  expect(light.tokens["color.surface.default"][0]).toBe("theme");
  expect(light.tokens["palette.ground"][0]).toBe("theme");
  expect(light.tokens["color.surface.raised"][0]).toBe("base");
  expect(light.tokens["color.accent.default"][0]).toBe("base");
  expect(dark.tokens["color.accent.default"]).toEqual(["theme", "#ff9a62"]);
  expect(light.components["comp.chip.root.height"]).toBe("theme");
  expect(light.components["comp.button.root.background"]).toBe("base");
});

test("an input's tokens say they came from an input", () => {
  // The stand-in input joins the resolution without a theme table, so it is the one a build with the part listed reads.
  const dir = project('name = "in"\n');
  expect(breacan(dir, "build").stderr).toBe("");
  const out = JSON.parse(readFileSync(join(dir, "dump.json"), "utf8"));
  expect(out.own[0].tokens["input.answer"]).toEqual(["input", 42]);
});

const TOKENS = `name = "kit"

[tokens]
"kit.spacing.1" = "0.25rem"
"kit.duration.fast" = "150ms"
"kit.easing.land" = { value = [0.25, 1, 0.5, 1], type = "cubicBezier", why = "one long ease-out" }
"kit.radius.control" = "{corner.control}"
"kit.count" = 3
kit.ink = "#102030"

[modes]
default = "light"
scheme = "light"

[modes.dark]
media = "(prefers-color-scheme: dark)"
scheme = "dark"

[modes.dark.tokens]
"kit.spacing.1" = "0.5rem"
`;

test("a theme's [tokens] reach every permutation of every output: the css, the dtcg files and an output's tokens", () => {
  const dir = project(TOKENS.replace('"kit.count" = 3', '"kit.count" = 3\n"kit.spacing.2" = "1rem"'));
  const out = dump(dir);
  const light = out.own[0].tokens;
  expect(light["kit.spacing.1"]).toEqual(["theme", { value: 0.25, unit: "rem" }]);
  expect(light["kit.duration.fast"][1]).toEqual({ value: 150, unit: "ms" });
  expect(light["kit.easing.land"][1]).toEqual([0.25, 1, 0.5, 1]);
  expect(light["kit.radius.control"][1]).toEqual({ value: 6, unit: "px" });
  expect(light["kit.count"][1]).toBe(3);
  expect(light["kit.ink"][1]).toBe("#102030");
  expect(out.own[1].tokens["kit.spacing.1"][1]).toEqual({ value: 0.5, unit: "rem" });
  const css = readFileSync(join(dir, "src/styles/tokens.css"), "utf8");
  expect(css).toContain("--kit-spacing-1: 0.25rem;");
  expect(css).toContain("--kit-duration-fast: 150ms;");
  expect(css).toContain("--kit-easing-land: cubic-bezier(0.25, 1, 0.5, 1);");
  expect(css).toContain("--kit-radius-control: 6px;");
  // The dark mode differs in one token, so its block carries that one among what varies.
  expect(css).toMatch(/\[data-theme="dark"\] \{[^}]*--kit-spacing-1: 0\.5rem;/);
  // Every platform family has them too.
  const platformed = dump(project(`${TOKENS}\n[platform.mint]\n`));
  expect(platformed.platforms.mint.permutations[0].tokens["kit.spacing.1"][0]).toBe("theme");
  expect(platformed.platforms.mint.permutations[1].tokens["kit.spacing.1"][1]).toEqual({ value: 0.5, unit: "rem" });
});

test("the dtcg output writes the theme's tokens, with their description", () => {
  const dir = project(TOKENS);
  writeFileSync(join(dir, "breacan.config.ts"), 'import { defineConfig } from "breacan";\nimport dtcg from "breacan/dtcg";\nimport standIns from "./stand-ins.ts";\nexport default defineConfig({ addons: [standIns, dtcg], options: { dtcg: { path: "tokens-out" } } });\n');
  expect(breacan(dir, "build").stderr).toBe("");
  const file = JSON.parse(readFileSync(join(dir, "tokens-out/kit.tokens.json"), "utf8"));
  expect(file.kit.spacing["1"].$value).toEqual({ value: 0.25, unit: "rem" });
  expect(file.kit.easing.land).toMatchObject({ $type: "cubicBezier", $value: [0.25, 1, 0.5, 1], $description: "one long ease-out" });
});

test("a bad [tokens] entry fails, naming the table and the path", () => {
  expect(says('[tokens]\n"color.surface.default" = "#ffffff"\n')).toContain("[tokens] color.surface.default is a core role; set it under [roles]");
  expect(says('[tokens]\n"comp.chip.root.height" = "9px"\n')).toContain("[tokens] comp.chip.root.height is a component token; set it under [components]");
  expect(says('[tokens]\n"palette.x" = "#ffffff"\n')).toContain("[tokens] palette.x is in the palette group");
  expect(says('[tokens]\n"kit.x" = "wide"\n')).toContain('[tokens] kit.x = "wide" is not a palette colour');
  expect(says('[tokens]\n"kit.x" = { value = [1, 2] }\n')).toContain("[tokens] kit.x needs a type, since its value is not a string or a number");
  expect(says('[tokens]\n"kit.x" = { value = "4px", type = "color" }\n')).toContain("[tokens] kit.x is a color, but its value reads as a dimension");
  expect(says('[tokens]\n"kit.x" = { value = "4px", colour = "red" }\n')).toContain('[tokens] kit.x has an unknown key "colour"');
  expect(says('[tokens]\n"kit.x" = true\n')).toContain("[tokens] kit.x must be a value, or a table with a value");
});

test("a platform keeps its own modes when the theme's base declares others", () => {
  // The theme starts from a base that declares one mode; the platform's resolution is its base's, with the two modes it declares.
  const out = dump(project('name = "over"\nbase = "plain"\n\n[platform.fruit]\n'));
  expect(out.own.map((each: any) => each.mode)).toEqual(["default"]);
  expect(out.platforms.fruit.modes).toEqual(["light", "dark"]);
  expect(out.platforms.fruit.permutations.map((each: any) => each.mode)).toEqual(["light", "dark"]);
});

test("a theme token keeps the type of a token a base sets, and a typed table may carry a literal string", () => {
  expect(says('name = "t"\nbase = "kitbase"\n\n[tokens]\n"kit.gap" = 5\n')).toContain("[tokens] kit.gap is a number, but the base kitbase sets it as a dimension");
  expect(says('name = "t"\nbase = "kitbase"\n\n[tokens]\n"kit.gap" = "8px"\n')).toBe("");
  const dir = project('name = "t"\n\n[tokens]\n"kit.face" = { value = "Acme Sans", type = "fontFamily" }\n"kit.label" = { value = "Station", type = "string" }\n');
  expect(breacan(dir, "build").stderr).toBe("");
  const css = readFileSync(join(dir, "src/styles/tokens.css"), "utf8");
  expect(css).toContain("--kit-face: 'Acme Sans';");
  expect(css).toContain("--kit-label: Station;");
});
