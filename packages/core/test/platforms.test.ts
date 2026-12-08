// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Platform sets, token provenance and the theme's own [tokens], through the real CLI on a fixture. A stand-in output
// writes what an output is given (ctx.permutations and ctx.platforms) as JSON, so each test reads what an output sees.
import { afterAll, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, readdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
  name, base: "neutral", system: true, modes: { light: "light", dark: "dark" },
  tokens: ({ scheme }) => ({ tokens: { [name]: { $type: "color", tint: { $value: colour(scheme === "dark" ? dark : light) } }, color: { surface: { raised: { $type: "color", $value: colour(scheme === "dark" ? "#202020" : "#f5f5f5") } } } },
    mapping: { "color.surface.raised": { source: "published", resolved: true, note: name + " resolves its raised surface at runtime", symbols: { swift: name + ".raised" } } } }),
});
export default defineAddon({ name: "stand-ins", parts: [
  platform("fruit", "#aa0000", "#ff5555"), platform("mint", "#00aa00", "#55ff55"),
  defineBase({ name: "kitmodes", base: "neutral", modes: { night: "dark", day: "light" }, tokens: () => ({ tokens: {} }) }),
  defineBase({ name: "badplat", base: "neutral", system: true, tokens: () => ({ tokens: { color: { surface: { raised: { $type: "color", $value: colour("#303030") } } } } }) }),
  defineBase({ name: "late", base: "neutral", system: true, tokens: ({ scheme }) => ({ tokens: scheme === "dark" ? { late: { $type: "number", x: { $value: 1 } } } : {} }) }),
  defineBase({ name: "plain", base: "neutral", modes: { default: "light" }, tokens: () => ({ tokens: {} }) }),
  defineBase({ name: "kitbase", base: "neutral", tokens: () => ({ tokens: { kit: { $type: "dimension", gap: { $value: { value: 4, unit: "px" } } } } }) }),
  defineInput({ name: "from-input", load: () => ({ tokens: { input: { $type: "number", answer: { $value: 42 } } } }) }),
  defineOutput({ name: "dump", options: { path: { type: "string", description: "x", default: "dump.json" } }, write: ({ permutations, systems: platforms, theme, options }) => [{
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
  const dir = project('name = "m"\nfoundation = "fruit"\n\n[tokens]\n"kit.brand" = "{fruit.tint}"\n');
  const needy = `import { defineConfig } from "breacan";\nimport standIns from "./stand-ins.ts";\nexport default defineConfig({ addons: [standIns, { name: "needy", contract: 2, parts: [{ kind: "output", name: "needy", system: "mint", write: () => [] }] }] });\n`;
  writeFileSync(join(dir, "breacan.config.ts"), needy);
  // The theme's own family has fruit's tint, so the build gets through it; mint's family has no such token.
  expect(breacan(dir, "build").stderr).toContain("in the platform mint: Missing token alias fruit.tint");
});

test("a platform name that names no base fails; a platform with no table of its own is not declared", () => {
  expect(says(BOTH.replace("[platform.fruit.roles]", "[platform.pear.roles]"))).toContain("the platform pear names no base this project has (bases: neutral, fruit, mint, kitmodes, badplat, late, plain, kitbase)");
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

test("a theme's tokens reach every permutation of every output: the css, the dtcg files and an output's tokens", () => {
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

test("a bad tokens entry fails, naming the table and the path", () => {
  expect(says('[tokens]\n"color.surface.default" = "#ffffff"\n')).toContain("tokens color.surface.default is a core role; set it under roles");
  expect(says('[tokens]\n"comp.chip.root.height" = "9px"\n')).toContain("tokens comp.chip.root.height is a component token; set it under components");
  expect(says('[tokens]\n"palette.x" = "#ffffff"\n')).toContain("tokens palette.x is in the palette group");
  expect(says('[tokens]\n"kit.x" = "wide"\n')).toContain('tokens kit.x = "wide" is not a palette colour');
  expect(says('[tokens]\n"kit.x" = { value = [1, 2] }\n')).toContain("tokens kit.x needs a type, since its value is not a string or a number");
  expect(says('[tokens]\n"kit.x" = { value = "4px", type = "color" }\n')).toContain("tokens kit.x is a color, but its value reads as a dimension");
  expect(says('[tokens]\n"kit.x" = { value = "4px", colour = "8px" }\n')).toContain('tokens kit.x has a value and the key "colour"; a token takes only value, type and description');
  expect(says('[tokens]\n"kit.x" = true\n')).toContain("tokens kit.x must be a value, or a table with a value");
});

test("every family has the theme's own modes, the platform base asked by scheme only", () => {
  // A one-mode light theme with a platform: the platform base declares light and dark, and the family has the one mode.
  const one = dump(project('name = "one"\n\n[platform.fruit]\n'));
  expect(one.own.map((each: any) => each.mode)).toEqual(["default"]);
  expect(one.platforms.fruit.modes).toEqual(["default"]);
  expect(one.platforms.fruit.permutations[0].tokens["fruit.tint"][1]).toBe("#aa0000");
  // A kit base that declares night and day, and a platform: both families have night and day, dark for night.
  const kit = dump(project('name = "kit"\nfoundation = "kitmodes"\n\n[platform.fruit]\n'));
  expect(kit.own.map((each: any) => each.mode)).toEqual(["night", "day"]);
  expect(kit.platforms.fruit.modes).toEqual(["night", "day"]);
  expect(kit.platforms.fruit.permutations[0].tokens["fruit.tint"][1]).toBe("#ff5555");
  expect(kit.platforms.fruit.permutations[1].tokens["fruit.tint"][1]).toBe("#aa0000");
  // A theme that states its own modes: the same in the family.
  const stated = dump(project(BOTH));
  expect(stated.platforms.mint.modes).toEqual(stated.own.map((each: any) => each.mode));
});

test("a theme that starts from one platform base gets none of its values in another platform's family", () => {
  const out = dump(project('name = "m"\nfoundation = "fruit"\n\n[platform.mint]\n'));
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

test("a tokens path that a declared platform's base sets is the platform's: refused, pointing to its table", () => {
  expect(says(`${BOTH}\n[tokens]\n"fruit.tint" = "#223344"\n`)).toContain('tokens fruit.tint is a token of the platform base fruit; set it under platform.fruit.roles');
  expect(says(`${BOTH}\n[modes.dark.tokens]\n"mint.tint" = "#223344"\n`)).toContain('modes.dark.tokens mint.tint is a token of the platform base mint; set it under modes.dark.platform.mint.roles');
  // A platform token the base sets in one mode only is still the platform's, whichever mode comes first.
  expect(says(`${BOTH}\n[platform.late]\n\n[tokens]\n"late.x" = 2\n`)).toContain("tokens late.x is a token of the platform base late; set it under platform.late.roles");
  // A kit base's own token stays the theme's to set, and a platform the theme does not declare holds nothing back.
  expect(says('name = "t"\nfoundation = "kitbase"\n\n[tokens]\n"kit.gap" = "8px"\n"fruit.tint" = "#223344"\n')).toBe("");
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
  const needy = (platform: string) => `import { defineConfig } from "breacan";\nimport standIns from "./stand-ins.ts";\nexport default defineConfig({ addons: [standIns, { name: "needy", contract: 2, parts: [{ kind: "output", name: "needy", system: ${JSON.stringify(platform)}, write: ({ systems: platforms }) => [{ path: "needy.json", content: JSON.stringify({ platforms: Object.keys(platforms), tint: platforms.mint?.permutations[0].tokens.find((token) => token.path === "mint.tint")?.value.hex }) }] }] }] });\n`;
  writeFileSync(join(dir, "breacan.config.ts"), needy("mint"));
  expect(breacan(dir, "build").stderr).toBe("");
  expect(JSON.parse(readFileSync(join(dir, "needy.json"), "utf8"))).toEqual({ platforms: ["mint"], tint: "#00aa00" });
  writeFileSync(join(dir, "breacan.config.ts"), needy("plain"));
  expect(breacan(dir, "build").stderr).toContain("the output needy needs the system plain, which names a base that is not a design system (systems: fruit, mint, badplat, late)");
  writeFileSync(join(dir, "breacan.config.ts"), needy("pear"));
  expect(breacan(dir, "build").stderr).toContain("the output needy needs the system pear, which names no base this project has");
});

test("a contrast failure in a platform's family names the platform and keeps the cause", () => {
  const said = says('name = "p"\n\n[platform.badplat]\n');
  expect(said).toContain('the mode "default" of the platform badplat does not hold:');
  expect(said).toMatch(/color\.text\.default \(#[0-9a-f]{6}\) reads [\d.]+:1 on color\.surface\.raised \(#303030\), below the 4\.5:1 it needs/);
  // The theme's own resolutions, which do not have that base, are fine.
  expect(says('name = "p"\n')).toBe("");
});

test("a theme token keeps the type of a token a base sets, and a typed table may carry a literal string", () => {
  expect(says('name = "t"\nfoundation = "kitbase"\n\n[tokens]\n"kit.gap" = 5\n')).toContain("tokens kit.gap is a number, but the base kitbase sets it as a dimension");
  expect(says('name = "t"\nfoundation = "kitbase"\n\n[tokens]\n"kit.gap" = "8px"\n')).toBe("");
  const dir = project('name = "t"\n\n[tokens]\n"kit.face" = { value = "Acme Sans", type = "fontFamily" }\n"kit.label" = { value = "Station", type = "string" }\n');
  expect(breacan(dir, "build").stderr).toBe("");
  const css = readFileSync(join(dir, "src/styles/tokens.css"), "utf8");
  expect(css).toContain("--kit-face: 'Acme Sans';");
  expect(css).toContain("--kit-label: Station;");
});

// A command reads the theme's facts: the base mapping tables, the platforms' resolutions and each output with its files.
// `bomb` makes a base fail, to show which calls run bases; `__calls` counts the base calls, to show a resolution is kept.
const FACTS_CONFIG = `import { defineAddon, defineBase, defineCommand, defineConfig, defineOutput } from "breacan";
import { readFileSync, writeFileSync } from "node:fs";
import standIns from "./stand-ins.ts";
globalThis.__calls = 0;
const probe = defineAddon({ name: "probe", parts: [
  defineBase({ name: "counted", base: "neutral", tokens: () => { if (process.env.BOMB) throw new Error("bomb"); globalThis.__calls++; return { tokens: {} }; } }),
  defineOutput({ name: "tint", system: "mint", options: { tone: { type: "string", description: "x", default: "cool" } }, write: () => {
    writeFileSync("side-effect.txt", "ran");
    return [{ path: "./out/../tint.txt", content: "x" }, { path: "out/tint.json", content: "{}" }];
  } }),
  defineOutput({ name: "other", options: { secret: { type: "string", description: "x", default: "hidden" } }, write: () => [] }),
  defineCommand({ name: "facts", summary: "s", run: async ({ args, theme, tokens, systems, mappings, snapshot, outputs, problems, build, reload, parts, platforms, drawer }) => {
    const out = {};
    for (const call of args) {
      if (call === "theme") out.theme = await theme();
      if (call === "mappings") out.mappings = await mappings().catch((error) => ({ error: error.message }));
      if (call === "systems") out.systems = await systems();
      if (call === "tokens") out.tokens = await tokens();
      if (call === "snapshot") out.snapshot = await snapshot();
      if (call === "drawers") out.drawers = Object.fromEntries(await Promise.all(Object.keys(await platforms()).map(async (each) => [each, await drawer(each).catch((error) => ({ error: error.message }))])));
      if (call === "outputs") out.outputs = await outputs();
      if (call === "problems") out.problems = await problems();
      if (call === "calls") (out.calls ??= []).push(globalThis.__calls);
      if (call === "build") await build();
      if (call === "reload") {
        // The config is edited while this process holds the old one: reload() reads the new one, and a broken one fails and leaves it.
        const names = () => parts("output").map((each) => each.name);
        const text = readFileSync("breacan.config.ts", "utf8");
        out.reload = { before: names() };
        writeFileSync("breacan.config.ts", text.replace('name: "other"', 'name: "renamed"'));
        await reload();
        out.reload.after = names();
        writeFileSync("breacan.config.ts", "export default {;");
        out.reload.error = await reload().then(() => undefined, (error) => error.message);
        out.reload.kept = names();
      }
    }
    console.log("FACTS " + JSON.stringify(out));
  } }),
] });
export default defineConfig({ addons: [standIns, probe], options: { "stand-ins": { path: "kept/dump.json" }, probe: { tone: "warm", secret: "shown" } } });
`;
const FACTS_THEME = `foundation = "counted"\n\n${BOTH}`;
const facts = (dir: string, env: Record<string, string> = {}, ...calls: string[]) => {
  const said = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "facts", ...calls], { cwd: dir, env: { ...process.env, ...env } });
  const line = said.stdout.toString().split("\n").find((each) => each.startsWith("FACTS "));
  return { exitCode: said.exitCode, stderr: said.stderr.toString(), out: line ? JSON.parse(line.slice(6)) : undefined };
};
const factsProject = () => {
  const dir = project(FACTS_THEME);
  writeFileSync(join(dir, "breacan.config.ts"), FACTS_CONFIG);
  return dir;
};
const receipt = (dir: string, change?: (held: any) => void) => {
  const file = join(dir, "breacan.receipt.json");
  const held = JSON.parse(readFileSync(file, "utf8"));
  if (change) { change(held); writeFileSync(file, JSON.stringify(held)); }
  return held;
};

test("outputs() reads the receipt: each output with its own options and the files the build says it wrote, running no writer", () => {
  const dir = factsProject();
  expect(breacan(dir, "build").exitCode).toBe(0);
  rmSync(join(dir, "side-effect.txt"));
  const said = facts(dir, {}, "outputs");
  expect(said.stderr).toBe("");
  // Only an output's own schema keys show, not a sibling's `secret`; a path is as the receipt lists it.
  expect(said.out.outputs).toEqual([
    { name: "css", addon: "breacan", platforms: ["web"], options: { css: true, path: "src/styles/tokens.css", fonts: "src/styles/fonts", fontsFrom: "src/styles" }, files: ["src/styles/tokens.css"] },
    { name: "dump", addon: "stand-ins", options: { path: "kept/dump.json" }, files: ["kept/dump.json"] },
    { name: "tint", addon: "probe", system: "mint", options: { tone: "warm" }, files: ["out/tint.json", "tint.txt"] },
    { name: "other", addon: "probe", options: { secret: "shown" }, files: [] },
  ]);
  // A read is not a build: no writer ran.
  expect(existsSync(join(dir, "side-effect.txt"))).toBe(false);
});

test("outputs() says why an output has no files, and one bad output never hides the others", () => {
  const dir = factsProject();
  // No receipt yet: every output says so.
  expect(facts(dir, {}, "outputs").out.outputs.map((each: any) => [each.name, each.files, each.error])).toEqual(["css", "dump", "tint", "other"].map((name) => [name, undefined, expect.stringContaining("breacan.receipt.json is missing")]));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const errors = () => Object.fromEntries(facts(dir, {}, "outputs").out.outputs.map((each: any) => [each.name, each.error]).filter(([, error]: [string, string?]) => error));
  expect(errors()).toEqual({});
  // A file edited by hand since the build: its output alone.
  writeFileSync(join(dir, "out/tint.json"), "{ }");
  expect(Object.keys(errors())).toEqual(["tint"]);
  expect(errors().tint).toContain("out/tint.json was edited by hand");
  expect(breacan(dir, "build").exitCode).toBe(0);
  // The files stay beside the error: a changed input puts every output out of date, and none loses its list.
  writeFileSync(join(dir, "theme.toml"), `${FACTS_THEME}\n# edited\n`);
  const stale = facts(dir, {}, "outputs").out.outputs;
  expect(stale.map((each: any) => each.files)).toEqual([["src/styles/tokens.css"], ["kept/dump.json"], ["out/tint.json", "tint.txt"], []]);
  expect(stale.every((each: any) => each.error.includes("theme.toml changed since the last build"))).toBe(true);
  expect(breacan(dir, "build").exitCode).toBe(0);
  // An output the receipt does not list, as when one was added since.
  receipt(dir, (held) => { held.writers = held.writers.filter((name: string) => name !== "other"); });
  expect(errors()).toEqual({ other: expect.stringContaining('the output "other" is not in breacan.receipt.json') });
  // A receipt from an engine that named no outputs.
  receipt(dir, (held) => { delete held.writers; for (const entry of held.outputs) delete entry.output; });
  expect(Object.keys(errors())).toEqual(["css", "dump", "tint", "other"]);
  expect(errors().css).toContain("older engine");
  // A check still reads such a receipt: it holds the tree to the files' digests, which are all it has.
  expect(breacan(dir, "check").exitCode).toBe(0);
  // An input changed since the build puts every output out of date.
  expect(breacan(dir, "build").exitCode).toBe(0);
  writeFileSync(join(dir, "theme.toml"), `${FACTS_THEME}\n# edited again\n`);
  expect(Object.keys(errors())).toEqual(["css", "dump", "tint", "other"]);
  expect(errors().other).toContain("theme.toml changed since the last build");
});

test("the receipt names the output that wrote each file and every output that ran", () => {
  const dir = factsProject();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const held = receipt(dir);
  expect(held.writers).toEqual(["css", "dump", "tint", "other"]);
  expect(Object.fromEntries(held.outputs.map((each: any) => [each.path, each.output]))).toEqual({ "src/styles/tokens.css": "css", "kept/dump.json": "dump", "tint.txt": "tint", "out/tint.json": "tint" });
  // A check still holds the tree to it.
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("theme() reads theme.toml and runs no base, while mappings() and systems() resolve the bases", () => {
  const dir = factsProject();
  const said = facts(dir, { BOMB: "1" }, "theme", "mappings");
  expect(said.out.theme.bases).toEqual(["counted", "neutral"]);
  expect(said.out.theme).not.toHaveProperty("mappings");
  expect(said.out.mappings).toEqual({ error: expect.stringContaining("bomb") });
});

test("mappings() holds every base of every chain by name, and systems() leaves the tables to it", () => {
  const dir = factsProject();
  const { out } = facts(dir, {}, "mappings", "systems");
  // The theme's own chain (neutral; `counted` returns none) and each platform's, platform bases included.
  expect(Object.keys(out.mappings).sort()).toEqual(["fruit", "mint", "neutral"]);
  expect(out.mappings.fruit["color.surface.raised"]).toMatchObject({ source: "published", resolved: true, symbols: { swift: "fruit.raised" } });
  expect(out.mappings.mint["color.surface.raised"].symbols).toEqual({ swift: "mint.raised" });
  expect(out.mappings.neutral["color.surface.default"].source).toBeString();
  expect(Object.keys(out.systems)).toEqual(["fruit", "mint"]);
  expect(Object.keys(out.systems.mint)).toEqual(["permutations", "language"]);
  expect(out.systems.mint.permutations.map((each: any) => [each.platform, each.mode.name])).toEqual([["mint", "light"], ["mint", "dark"]]);
});

test("a project's own command still has tokens(), systems() and mappings(), and each gives what the snapshot's resolutions hold", () => {
  const dir = factsProject();
  const { out } = facts(dir, {}, "tokens", "systems", "mappings", "snapshot");
  expect(out.tokens.map((each: any) => each.mode.name)).toEqual(["light", "dark"]);
  expect(out.tokens).toEqual(out.snapshot.resolved.permutations);
  expect(out.systems).toEqual(out.snapshot.resolved.systems);
  expect(out.mappings).toEqual(out.snapshot.resolved.mappings);
});

test("the snapshot's report names each platform's drawer as drawer() does, and why nothing draws one", () => {
  const dir = factsProject();
  // Nothing draws web here: the snapshot says why, in drawer()'s words, beside the platform's state.
  const none = facts(dir, {}, "snapshot", "drawers").out;
  expect(none.drawers.web.error).toContain("nothing draws web");
  expect(none.snapshot.report.platforms).toEqual({ web: { follows: "counted", setting: "theme", undrawn: none.drawers.web.error } });
  // With a web renderer installed, it names the one drawer() names.
  writeFileSync(join(dir, "breacan.config.ts"), FACTS_CONFIG.replace('defineOutput({ name: "other"', 'defineOutput({ name: "web", write: () => [], render: () => ({ html: "", anatomy: {} }) }),\n  defineOutput({ name: "other"'));
  const drawn = facts(dir, {}, "snapshot", "drawers").out;
  expect(drawn.drawers.web).toBe("web");
  expect(drawn.snapshot.report.platforms).toEqual({ web: { follows: "counted", setting: "theme", drawer: "web" } });
});

test("a snapshot of a theme whose base fails keeps its theme and says why it has no resolutions", () => {
  const dir = factsProject();
  const { out } = facts(dir, { BOMB: "1" }, "theme", "snapshot");
  expect(out.snapshot.theme).toEqual(out.theme);
  expect(out.snapshot.resolved).toEqual({ error: expect.stringContaining("bomb") });
  expect(out.snapshot.problems).toEqual([expect.objectContaining({ kind: "build", message: expect.stringContaining("bomb") })]);
});

test("mappings() and systems() resolve the theme on each call, so they follow an edit to any input", () => {
  const dir = factsProject();
  const { out } = facts(dir, {}, "mappings", "calls", "systems", "calls");
  expect(out.calls[1]).toBeGreaterThan(out.calls[0]);
});

test("a path that is not a regular file is named in its output's error, never listed or read, and the other outputs still list their files", () => {
  const dir = factsProject();
  expect(breacan(dir, "build").exitCode).toBe(0);
  rmSync(join(dir, "kept/dump.json"));
  mkdirSync(join(dir, "kept/dump.json"));
  const { out, exitCode } = facts(dir, {}, "outputs");
  expect(exitCode).toBe(0);
  expect(out.outputs.map((each: any) => [each.name, each.files, each.error])).toEqual([
    ["css", ["src/styles/tokens.css"], undefined], ["dump", [], expect.stringContaining('lists kept/dump.json for the output "dump", which is not a regular file')],
    ["tint", ["out/tint.json", "tint.txt"], undefined], ["other", [], undefined],
  ]);
  // A check and a build refuse a target that is not a regular file, naming it, and a pipe never holds either open.
  expect(breacan(dir, "check").stderr).toContain("output dump writes kept/dump.json, which is not a regular file");
  const built = breacan(dir, "build");
  expect(built.exitCode).toBe(1);
  expect(built.stderr).toContain("output dump writes kept/dump.json, which is not a regular file");
});

test("a named pipe where an output file was never hangs a read: outputs() and check() answer, naming it", () => {
  const dir = factsProject();
  expect(breacan(dir, "build").exitCode).toBe(0);
  rmSync(join(dir, "out/tint.json"));
  expect(Bun.spawnSync(["mkfifo", join(dir, "out/tint.json")]).exitCode).toBe(0);
  const said = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "facts", "outputs"], { cwd: dir, timeout: 20_000 });
  expect(said.exitCode).toBe(0);
  const tint = JSON.parse(said.stdout.toString().split("\n").find((line) => line.startsWith("FACTS "))!.slice(6)).outputs.find((each: any) => each.name === "tint");
  expect(tint.files).toEqual(["tint.txt"]);
  expect(tint.error).toContain("out/tint.json for the output \"tint\", which is not a regular file");
  const check = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "check"], { cwd: dir, timeout: 20_000 });
  expect(check.exitCode).toBe(1);
  expect(check.stderr.toString()).toContain("output tint writes out/tint.json, which is not a regular file");
  // A build names it too, and does not wait on the pipe.
  const build = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: dir, timeout: 20_000 });
  expect(build.exitCode).toBe(1);
  expect(build.stderr.toString()).toContain("output tint writes out/tint.json, which is not a regular file");
});

test("a folder that is a link out of the project is reported as the output's error, not listed, and a name that starts with two dots is inside", () => {
  const dir = factsProject();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const outside = mkdtempSync(join(tmpdir(), "breacan-outside-"));
  dirs.push(outside);
  writeFileSync(join(outside, "secret.txt"), "the secret");
  symlinkSync(outside, join(dir, "link"));
  receipt(dir, (held) => { held.outputs.push({ path: "link/secret.txt", sha256: "0", output: "tint" }, { path: "..x.txt", sha256: "0", output: "other" }); });
  const out = facts(dir, {}, "outputs").out.outputs;
  const tint = out.find((each: any) => each.name === "tint");
  expect(tint.files).toEqual(["out/tint.json", "tint.txt"]);
  expect(tint.error).toContain('link/secret.txt for the output "tint", which leads outside the project');
  // `..x.txt` is a name in the project's own folder, so the receipt may list it.
  expect(out.find((each: any) => each.name === "other").files).toEqual(["..x.txt"]);
});

test("an output may write a file whose name starts with two dots: it is inside the project", () => {
  const dir = factsProject();
  writeFileSync(join(dir, "breacan.config.ts"), FACTS_CONFIG.replace('"./out/../tint.txt"', '"..x.txt"'));
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(readFileSync(join(dir, "..x.txt"), "utf8")).toBe("x");
  expect(facts(dir, {}, "outputs").out.outputs.find((each: any) => each.name === "tint").files).toEqual(["..x.txt", "out/tint.json"]);
  expect(breacan(dir, "check").exitCode).toBe(0);
});

// A build marks the receipt `building` before it writes any output, and clears the mark with its last write. A reader
// that sees the mark knows the tree may be half written, so no file is reported as edited by hand.
const BUILDING = "a build is running, or the last one stopped partway; run breacan build";
// The pipe is made by a later output, after the build checked the path of the one that writes it, so the write blocks.
const PIPE_CONFIG = FACTS_CONFIG.replace('  defineOutput({ name: "other"', '  defineOutput({ name: "pipe", write: () => [{ path: "fifo.txt", content: "x" }] }),\n  defineOutput({ name: "maker", write: () => { Bun.spawnSync(["mkfifo", "fifo.txt"]); return []; } }),\n  defineOutput({ name: "other"');

test("a reader of a receipt marked building says so, keeping the files, during a build in another process and after one that was killed", async () => {
  const dir = factsProject();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = receipt(dir);
  expect(before.building).toBeUndefined();
  // A build that blocks while it writes: a named pipe has no reader until the test opens one.
  writeFileSync(join(dir, "breacan.config.ts"), PIPE_CONFIG);
  const running = Bun.spawn(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: dir, stdout: "pipe", stderr: "pipe" });
  try {
    for (let waited = 0; !receipt(dir).building; waited++) { expect(waited).toBeLessThan(200); await Bun.sleep(50); }
    // The mark keeps what the last build held, so a reader that ignores it still reads a receipt.
    const marked = receipt(dir);
    expect({ ...marked, building: undefined }).toEqual({ ...before, building: undefined });
    // Files the build is rewriting differ from the receipt for no fault of the person's.
    writeFileSync(join(dir, "out/tint.json"), "{ half");
    const said = facts(dir, {}, "outputs").out.outputs;
    expect(said.map((each: any) => [each.name, each.files, each.error])).toEqual([
      ["css", ["src/styles/tokens.css"], BUILDING], ["dump", ["kept/dump.json"], BUILDING], ["tint", ["out/tint.json", "tint.txt"], BUILDING],
      ["pipe", undefined, BUILDING], ["maker", undefined, BUILDING], ["other", [], BUILDING],
    ]);
    const check = breacan(dir, "check");
    expect(check.exitCode).toBe(1);
    expect(check.stderr).toContain(BUILDING);
    expect(check.stderr).not.toContain("edited by hand");
  } finally { running.kill(); await running.exited; }
  // The build was killed partway: the mark stays, and says so.
  expect(receipt(dir).building).toBe(true);
  expect(facts(dir, {}, "outputs").out.outputs.every((each: any) => each.error === BUILDING)).toBe(true);
  expect(breacan(dir, "check").stderr).toContain(BUILDING);
  // A new build simply goes on and clears it.
  writeFileSync(join(dir, "breacan.config.ts"), FACTS_CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(receipt(dir).building).toBeUndefined();
  expect(facts(dir, {}, "outputs").out.outputs.some((each: any) => each.error)).toBe(false);
  expect(breacan(dir, "check").exitCode).toBe(0);
}, 60_000);

test("a build that fails while it writes leaves the mark, and the next build clears it", () => {
  const dir = factsProject();
  expect(breacan(dir, "build").exitCode).toBe(0);
  // A file where a folder must go: the build fails while it writes, after it marked the receipt.
  writeFileSync(join(dir, "blocker"), "a file");
  writeFileSync(join(dir, "breacan.config.ts"), FACTS_CONFIG.replace('"out/tint.json"', '"blocker/x.txt"'));
  const failed = breacan(dir, "build");
  expect(failed.exitCode).toBe(1);
  expect(failed.stderr).toContain("blocker");
  expect(receipt(dir).building).toBe(true);
  const check = breacan(dir, "check");
  expect(check.exitCode).toBe(1);
  expect(check.stderr).toContain(BUILDING);
  // A problem of the documented kind `receipt`, naming the receipt, not a `build` problem with no file.
  expect(facts(dir, {}, "problems").out.problems).toEqual([{ kind: "receipt", id: "receipt:breacan.receipt.json", file: "breacan.receipt.json", message: BUILDING }]);
  writeFileSync(join(dir, "breacan.config.ts"), FACTS_CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(receipt(dir).building).toBeUndefined();
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("a receipt with only the mark, from a first build that stopped, has no files to list", () => {
  const dir = factsProject();
  writeFileSync(join(dir, "breacan.receipt.json"), '{ "building": true }\n');
  expect(facts(dir, {}, "outputs").out.outputs.map((each: any) => [each.name, each.files, each.error])).toEqual(["css", "dump", "tint", "other"].map((name) => [name, undefined, BUILDING]));
  const check = breacan(dir, "check");
  expect(check.exitCode).toBe(1);
  expect(check.stderr).toContain(BUILDING);
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(receipt(dir).building).toBeUndefined();
});

test("a receipt that cannot be read stops the build, naming it, and a build leaves no temporary receipt", () => {
  const dir = factsProject();
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(readdirSync(dir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
  rmSync(join(dir, "breacan.receipt.json"));
  mkdirSync(join(dir, "breacan.receipt.json"));
  const failed = breacan(dir, "build");
  expect(failed.exitCode).toBe(1);
  expect(failed.stderr).toContain("breacan.receipt.json");
  expect(readdirSync(dir).filter((name) => name.endsWith(".tmp"))).toEqual([]);
});

test("outputs() gives no consumer a path outside the project: the output's error names it, and it is not a file", () => {
  const dir = factsProject();
  expect(breacan(dir, "build").exitCode).toBe(0);
  for (const marked of [false, true]) {
    receipt(dir, (held) => {
      held.outputs = held.outputs.filter((each: any) => !each.path.startsWith("../") && !each.path.startsWith("/"));
      held.outputs.push({ path: "../secret.txt", sha256: "0", output: "tint" }, { path: "/etc/hostname", sha256: "0", output: "tint" });
      if (marked) held.building = true; else delete held.building;
    });
    const out = facts(dir, {}, "outputs").out.outputs;
    const tint = out.find((each: any) => each.name === "tint");
    expect(tint.files).toEqual(["out/tint.json", "tint.txt"]);
    expect(tint.error).toContain('lists ../secret.txt for the output "tint", which is outside the project; /etc/hostname for the output "tint", which is outside the project');
    // The other outputs are as they were.
    expect(out.filter((each: any) => each.name !== "tint").every((each: any) => each.error === (marked ? BUILDING : undefined))).toBe(true);
  }
});

test("a build never writes outside the project through a link: not under a folder that leads out, nor onto a file that does", () => {
  const outside = mkdtempSync(join(tmpdir(), "breacan-outside-"));
  dirs.push(outside);
  // A folder link: the css output's default path is src/styles/tokens.css.
  const folder = factsProject();
  symlinkSync(outside, join(folder, "src"));
  const refused = breacan(folder, "build");
  expect(refused.exitCode).toBe(1);
  expect(refused.stderr).toContain("output css writes src/styles/tokens.css, which leads outside the project through a link");
  expect(readdirSync(outside)).toEqual([]);
  expect(breacan(folder, "check").stderr).toContain("which leads outside the project through a link");
  // A file link: the file itself is a link to a file outside, which must stay as it was.
  const file = factsProject();
  mkdirSync(join(file, "src/styles"), { recursive: true });
  writeFileSync(join(outside, "target.css"), "keep me");
  symlinkSync(join(outside, "target.css"), join(file, "src/styles/tokens.css"));
  const again = breacan(file, "build");
  expect(again.exitCode).toBe(1);
  expect(again.stderr).toContain("output css writes src/styles/tokens.css, which leads outside the project through a link");
  expect(readFileSync(join(outside, "target.css"), "utf8")).toBe("keep me");
  expect(readdirSync(outside)).toEqual(["target.css"]);
  // Nothing was written in the project either: the receipt is not made.
  expect(existsSync(join(file, "breacan.receipt.json"))).toBe(false);
  // A link that stays inside the project is fine.
  const inside = factsProject();
  mkdirSync(join(inside, "real"), { recursive: true });
  symlinkSync(join(inside, "real"), join(inside, "src"));
  expect(breacan(inside, "build").exitCode).toBe(0);
  expect(readFileSync(join(inside, "real/styles/tokens.css"), "utf8")).toContain("--");
});

test("a build never cleans up outside the project through a link: a stale output under a folder that now leads out fails by name", () => {
  const outside = mkdtempSync(join(tmpdir(), "breacan-outside-"));
  dirs.push(outside);
  const dir = factsProject();
  writeFileSync(join(dir, "theme.toml"), 'name = "stale"\n');
  writeFileSync(join(dir, "breacan.config.ts"), "export default {};\n");
  expect(breacan(dir, "build").exitCode).toBe(0);
  // The folder moves outside and a link takes its place, so the file there still has the bytes the receipt holds.
  cpSync(join(dir, "src"), join(outside, "src"), { recursive: true });
  rmSync(join(dir, "src"), { recursive: true });
  symlinkSync(join(outside, "src"), join(dir, "src"));
  const kept = readFileSync(join(outside, "src/styles/tokens.css"), "utf8");
  const held = readFileSync(join(dir, "breacan.receipt.json"), "utf8");
  writeFileSync(join(dir, "breacan.config.ts"), "export default { options: { breacan: { css: false } } };\n");
  const refused = breacan(dir, "build");
  expect(refused.exitCode).toBe(1);
  expect(refused.stderr).toContain("the last build wrote src/styles/tokens.css, which leads outside the project through a link");
  expect(readFileSync(join(outside, "src/styles/tokens.css"), "utf8")).toBe(kept);
  // Refused before any change: the receipt is as the first build left it, with no building mark.
  expect(readFileSync(join(dir, "breacan.receipt.json"), "utf8")).toBe(held);
});

test("a build does not create a file outside the project through a link to a file that is not there yet", () => {
  const outside = mkdtempSync(join(tmpdir(), "breacan-outside-"));
  dirs.push(outside);
  const dir = factsProject();
  mkdirSync(join(dir, "src/styles"), { recursive: true });
  symlinkSync(join(outside, "new.css"), join(dir, "src/styles/tokens.css"));
  const refused = breacan(dir, "build");
  expect(refused.exitCode).toBe(1);
  expect(refused.stderr).toContain("output css writes src/styles/tokens.css, which leads outside the project through a link");
  expect(readdirSync(outside)).toEqual([]);
  // A chain of links, a relative one among them, is followed to its end.
  const chained = factsProject();
  mkdirSync(join(chained, "src/styles"), { recursive: true });
  symlinkSync("../hop", join(chained, "src/styles/tokens.css"));
  symlinkSync(join(outside, "later.css"), join(chained, "src/hop"));
  expect(breacan(chained, "build").exitCode).toBe(1);
  expect(readdirSync(outside)).toEqual([]);
  // A dangling link that stays inside is fine: the file is created where it points.
  const inside = factsProject();
  mkdirSync(join(inside, "src/styles"), { recursive: true });
  symlinkSync("../../elsewhere.css", join(inside, "src/styles/tokens.css"));
  expect(breacan(inside, "build").exitCode).toBe(0);
  expect(readFileSync(join(inside, "elsewhere.css"), "utf8")).toContain("--");
  // A loop of links fails, naming the path, and does not hang.
  const loop = factsProject();
  mkdirSync(join(loop, "src/styles"), { recursive: true });
  symlinkSync("tokens.css", join(loop, "src/styles/tokens.css"));
  const looped = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: loop, timeout: 20_000 });
  expect(looped.exitCode).toBe(1);
});

test("reload() reads breacan.config.ts again, and a config that does not load fails it and leaves the context as it was", () => {
  const dir = factsProject();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { out } = facts(dir, {}, "reload");
  expect(out.reload.before).toEqual(["css", "dump", "tint", "other"]);
  expect(out.reload.after).toEqual(["css", "dump", "tint", "renamed"]);
  expect(out.reload.error).toContain("breacan.config.ts did not load");
  expect(out.reload.kept).toEqual(["css", "dump", "tint", "renamed"]);
});
