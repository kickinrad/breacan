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
  name, base: "neutral", platform: true, modes: { light: "light", dark: "dark" },
  tokens: ({ scheme }) => ({ tokens: { [name]: { $type: "color", tint: { $value: colour(scheme === "dark" ? dark : light) } }, color: { surface: { raised: { $type: "color", $value: colour(scheme === "dark" ? "#202020" : "#f5f5f5") } } } },
    mapping: { "color.surface.raised": { source: "published", resolved: true, note: name + " resolves its raised surface at runtime", symbols: { swift: name + ".raised" } } } }),
});
export default defineAddon({ name: "stand-ins", parts: [
  platform("fruit", "#aa0000", "#ff5555"), platform("mint", "#00aa00", "#55ff55"),
  defineBase({ name: "kitmodes", base: "neutral", modes: { night: "dark", day: "light" }, tokens: () => ({ tokens: {} }) }),
  defineBase({ name: "badplat", base: "neutral", platform: true, tokens: () => ({ tokens: { color: { surface: { raised: { $type: "color", $value: colour("#303030") } } } } }) }),
  defineBase({ name: "late", base: "neutral", platform: true, tokens: ({ scheme }) => ({ tokens: scheme === "dark" ? { late: { $type: "number", x: { $value: 1 } } } : {} }) }),
  defineBase({ name: "plain", base: "neutral", modes: { default: "light" }, tokens: () => ({ tokens: {} }) }),
  defineBase({ name: "kitbase", base: "neutral", tokens: () => ({ tokens: { kit: { $type: "dimension", gap: { $value: { value: 4, unit: "px" } } } } }) }),
  defineInput({ name: "from-input", load: () => ({ tokens: { input: { $type: "number", answer: { $value: 42 } } } }) }),
  defineOutput({ name: "dump", options: { path: { type: "string", description: "x", default: "dump.json" } }, write: ({ permutations, platforms, theme, options }) => [{
    path: options.path, content: JSON.stringify({
      modes: theme.modes,
      own: permutations.map((each) => ({ mode: each.mode.name, platform: each.platform ?? null, tokens: Object.fromEntries(each.tokens.map((token) => [token.path, [token.setBy, token.value?.hex ?? token.value]])), sets: Object.fromEntries([...each.tokens, ...each.components].map((token) => [token.path, token.set])), components: Object.fromEntries(each.components.map((token) => [token.path, token.setBy])) })),
      platforms: Object.fromEntries(Object.entries(platforms).map(([name, family]) => [name, { mapping: family.mapping, modes: family.permutations.map((each) => each.mode.name), permutations: family.permutations.map((each) => ({ mode: each.mode.name, platform: each.platform, tokens: Object.fromEntries(each.tokens.map((token) => [token.path, [token.setBy, token.value?.hex ?? token.value]])) })) }])),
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

test("each platform family carries its base's mapping, resolved rows and symbols included", () => {
  const out = dump(project(BOTH));
  expect(out.platforms.fruit.mapping["color.surface.raised"]).toMatchObject({ source: "published", resolved: true, symbols: { swift: "fruit.raised" } });
  expect(out.platforms.mint.mapping["color.surface.raised"].note).toBe("mint resolves its raised surface at runtime");
  // A platform whose base returns no mapping has an empty one.
  expect(dump(project('name = "b"\n\n[platform.late]\n')).platforms.late.mapping).toEqual({});
});

test("an error inside a platform's family names the platform, whatever the error", () => {
  const dir = project('name = "m"\nbase = "fruit"\n\n[tokens]\n"kit.brand" = "{fruit.tint}"\n');
  const needy = `import { defineConfig } from "breacan";\nimport standIns from "./stand-ins.ts";\nexport default defineConfig({ addons: [standIns, { name: "needy", contract: 1, parts: [{ kind: "output", name: "needy", platform: "mint", write: () => [] }] }] });\n`;
  writeFileSync(join(dir, "breacan.config.ts"), needy);
  // The theme's own family has fruit's tint, so the build gets through it; mint's family has no such token.
  expect(breacan(dir, "build").stderr).toContain("in the platform mint: Missing token alias fruit.tint");
});

test("a platform name that names no base fails; a platform with no table of its own is not declared", () => {
  expect(says(BOTH.replace("[platform.fruit.roles]", "[platform.pear.roles]"))).toContain("[platform.pear] names no base this project has (bases: neutral, fruit, mint, kitmodes, badplat, late, plain, kitbase)");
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
  expect(says('[tokens]\n"kit.x" = { value = "4px", colour = "8px" }\n')).toContain('[tokens] kit.x has a value and the key "colour"; a token takes only value, type and description');
  expect(says('[tokens]\n"kit.x" = true\n')).toContain("[tokens] kit.x must be a value, or a table with a value");
});

test("every family has the theme's own modes, the platform base asked by scheme only", () => {
  // A one-mode light theme with a platform: the platform base declares light and dark, and the family has the one mode.
  const one = dump(project('name = "one"\n\n[platform.fruit]\n'));
  expect(one.own.map((each: any) => each.mode)).toEqual(["default"]);
  expect(one.platforms.fruit.modes).toEqual(["default"]);
  expect(one.platforms.fruit.permutations[0].tokens["fruit.tint"][1]).toBe("#aa0000");
  // A kit base that declares night and day, and a platform: both families have night and day, dark for night.
  const kit = dump(project('name = "kit"\nbase = "kitmodes"\n\n[platform.fruit]\n'));
  expect(kit.own.map((each: any) => each.mode)).toEqual(["night", "day"]);
  expect(kit.platforms.fruit.modes).toEqual(["night", "day"]);
  expect(kit.platforms.fruit.permutations[0].tokens["fruit.tint"][1]).toBe("#ff5555");
  expect(kit.platforms.fruit.permutations[1].tokens["fruit.tint"][1]).toBe("#aa0000");
  // A theme that states its own modes: the same in the family.
  const stated = dump(project(BOTH));
  expect(stated.platforms.mint.modes).toEqual(stated.own.map((each: any) => each.mode));
});

test("a theme that starts from one platform base gets none of its values in another platform's family", () => {
  const out = dump(project('name = "m"\nbase = "fruit"\n\n[platform.mint]\n'));
  // The theme's own resolutions are fruit's, since the theme starts from it.
  expect(out.own[0].tokens["fruit.tint"][1]).toBe("#aa0000");
  // Mint's family has mint's and leaves fruit's out; the mode follows the theme's.
  expect(out.platforms.mint.permutations[0].tokens["mint.tint"][1]).toBe("#00aa00");
  expect(out.platforms.mint.permutations[0].tokens["fruit.tint"]).toBeUndefined();
});

test("each token's setBy names where its value came from, an alias's included, and `set` the set that holds it", () => {
  const theme = `${BOTH}\n[components]\n"comp.card.root.background" = "color.surface.raised"\n\n[modes.dark.roles]\ncolor.accent.default = "#ff9a62"\n`
    .replace('[roles]\ncolor.surface.default = "ground"', '[roles]\ncolor.surface.default = "ground"\ncolor.accent.default = "#0a58ca"');
  const [light, dark] = dump(project(theme)).own;
  // neutral's color.text.accent, color.focus and comp.button.root.background follow the accent, which the theme set.
  for (const path of ["color.accent.default", "color.text.accent", "color.focus"]) expect(light.tokens[path][0], path).toBe("theme");
  expect(light.components["comp.button.root.background"]).toBe("theme");
  expect(light.sets["color.text.accent"]).toBe("theme");
  expect(dark.sets["color.text.accent"]).toBe("theme.dark");
  // A theme's alias to a value a base set is the base's.
  expect(light.components["comp.card.root.background"]).toBe("base");
  expect(light.sets["comp.card.root.background"]).toBe("neutral.light");
  expect(light.sets["color.surface.raised"]).toBe("neutral.light");
  // A spec default that is its own value, not an alias, is the spec's set.
  expect(Object.entries(light.sets).some(([path, set]) => path.startsWith("comp.") && set === "comp")).toBe(true);
});

test("a [tokens] path that a declared platform's base sets is the platform's: refused, pointing to its table", () => {
  expect(says(`${BOTH}\n[tokens]\n"fruit.tint" = "#223344"\n`)).toContain('[tokens] fruit.tint is a token of the platform base fruit; set it under [platform.fruit.roles]');
  expect(says(`${BOTH}\n[modes.dark.tokens]\n"mint.tint" = "#223344"\n`)).toContain('[modes.dark.tokens] mint.tint is a token of the platform base mint; set it under [modes.dark.platform.mint.roles]');
  // A platform token the base sets in one mode only is still the platform's, whichever mode comes first.
  expect(says(`${BOTH}\n[platform.late]\n\n[tokens]\n"late.x" = 2\n`)).toContain("[tokens] late.x is a token of the platform base late; set it under [platform.late.roles]");
  // A kit base's own token stays the theme's to set, and a platform the theme does not declare holds nothing back.
  expect(says('name = "t"\nbase = "kitbase"\n\n[tokens]\n"kit.gap" = "8px"\n"fruit.tint" = "#223344"\n')).toBe("");
});

test("a group with a child named value is a group of tokens, not a token spec", () => {
  const dir = project('name = "g"\n\n[tokens.kit]\nvalue = { value = "4px" }\nother = "8px"\n');
  expect(breacan(dir, "build").stderr).toBe("");
  const css = readFileSync(join(dir, "src/styles/tokens.css"), "utf8");
  expect(css).toContain("--kit-value: 4px;");
  expect(css).toContain("--kit-other: 8px;");
});

test("an output that needs a platform gets its family with no table, and one that needs a non-platform base fails", () => {
  const dir = project('name = "n"\n');
  const needy = (platform: string) => `import { defineConfig } from "breacan";\nimport standIns from "./stand-ins.ts";\nexport default defineConfig({ addons: [standIns, { name: "needy", contract: 1, parts: [{ kind: "output", name: "needy", platform: ${JSON.stringify(platform)}, write: ({ platforms }) => [{ path: "needy.json", content: JSON.stringify({ platforms: Object.keys(platforms), tint: platforms.mint?.permutations[0].tokens.find((token) => token.path === "mint.tint")?.value.hex }) }] }] }] });\n`;
  writeFileSync(join(dir, "breacan.config.ts"), needy("mint"));
  expect(breacan(dir, "build").stderr).toBe("");
  expect(JSON.parse(readFileSync(join(dir, "needy.json"), "utf8"))).toEqual({ platforms: ["mint"], tint: "#00aa00" });
  writeFileSync(join(dir, "breacan.config.ts"), needy("plain"));
  expect(breacan(dir, "build").stderr).toContain("the output needy needs the platform plain, which names a base that is not a platform base (platform bases: fruit, mint, badplat, late)");
  writeFileSync(join(dir, "breacan.config.ts"), needy("pear"));
  expect(breacan(dir, "build").stderr).toContain("the output needy needs the platform pear, which names no base this project has");
});

test("a contrast failure in a platform's family names the platform and keeps the cause", () => {
  const said = says('name = "p"\n\n[platform.badplat]\n');
  expect(said).toContain('the mode "default" of the platform badplat does not hold:');
  expect(said).toMatch(/color\.text\.default \(#[0-9a-f]{6}\) reads [\d.]+:1 on color\.surface\.raised \(#303030\), below the 4\.5:1 it needs/);
  // The theme's own resolutions, which do not have that base, are fine.
  expect(says('name = "p"\n')).toBe("");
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

// A command asks what the theme and the outputs are: the platforms' resolutions with their mapping tables, and each output with its options and files.
const FACTS_CONFIG = `import { defineAddon, defineCommand, defineConfig, defineOutput } from "breacan";
import standIns from "./stand-ins.ts";
const probe = defineAddon({ name: "probe", parts: [
  defineOutput({ name: "tint", platform: "mint", write: () => [{ path: "./out/../tint.txt", content: "x" }, { path: "out/tint.json", content: "{}" }] }),
  defineCommand({ name: "facts", summary: "s", run: async ({ theme, platforms, outputs }) => {
    const resolved = await platforms();
    console.log(JSON.stringify({ own: (await theme()).mappings, platforms: Object.fromEntries(Object.entries(resolved).map(([name, each]) => [name, { mapping: each.mapping, modes: each.permutations.map((p) => p.platform + ":" + p.mode.name) }])), outputs: await outputs() }));
  } }),
] });
export default defineConfig({ addons: [standIns, probe], options: { "stand-ins": { path: "kept/dump.json" } } });
`;

test("a command gets each platform's resolution and mapping table, and each output with its platform, options and files", () => {
  const dir = project(BOTH);
  writeFileSync(join(dir, "breacan.config.ts"), FACTS_CONFIG);
  const said = breacan(dir, "facts");
  expect(said.stderr).toBe("");
  const out = JSON.parse(said.stdout.trim().split("\n").at(-1)!);
  // The platform bases' own tables, as an output sees them in context.platforms, for the platforms the theme declares or an output needs.
  expect(Object.keys(out.platforms)).toEqual(["fruit", "mint"]);
  expect(out.platforms.fruit.mapping["color.surface.raised"]).toMatchObject({ source: "published", resolved: true, symbols: { swift: "fruit.raised" } });
  expect(out.platforms.mint.mapping["color.surface.raised"].symbols).toEqual({ swift: "mint.raised" });
  expect(out.platforms.mint.modes).toEqual(["mint:light", "mint:dark"]);
  // The theme's own chain is neutral alone, with its table: a row for every core role.
  expect(Object.keys(out.own)).toEqual(["neutral"]);
  expect(out.own.neutral["color.surface.default"].source).toBeString();
  // Every output, in order, with the options it runs with and the paths it writes from the root, as the receipt lists them.
  expect(out.outputs.map((each: any) => each.name)).toEqual(["css", "dump", "tint"]);
  const [, dumped, tinted] = out.outputs;
  expect(dumped).toEqual({ name: "dump", options: { path: "kept/dump.json" }, files: ["kept/dump.json"] });
  expect(tinted).toEqual({ name: "tint", platform: "mint", options: {}, files: ["tint.txt", "out/tint.json"] });
  // It runs the outputs and writes nothing.
  expect(breacan(dir, "check").exitCode).not.toBe(0);
});
