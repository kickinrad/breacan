// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The tracer: theme.toml through the addon contract, the config loader and the resolver document to a stylesheet
// and a receipt.
import { afterAll, expect, test } from "bun:test";
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig as terrazzoConfig, parse } from "@terrazzo/parser";
import { defineAddon, defineBase, type BasePart } from "../src/addon.ts";
import { builtins } from "../src/builtins.ts";
import { cssValue } from "../src/css.ts";
import { findRoot, loadProject, partsOf } from "../src/project.ts";
import { apply, compile, loadBases, readTheme, type Theme, permutationsOf } from "../src/theme.ts";

const core = join(import.meta.dir, "..");
const fixture = join(import.meta.dir, "fixtures/tracer");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// A copy of the fixture with the core installed beside it, as a project that ran `bun add breacan` has it.
// `config` replaces its breacan.config.ts.
const project = (config?: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-tracer-"));
  dirs.push(dir);
  cpSync(fixture, dir, { recursive: true });
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  if (config !== undefined) writeFileSync(join(dir, "breacan.config.ts"), config);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
// A config with one addon, named "extra", holding the given parts' source.
const withAddon = (parts: string) => `export default { addons: [{ name: "extra", contract: 2, parts: [${parts}] }] };\n`;
// The same, beside the Web output at its default paths.
const withWeb = (parts: string) => `import web from "breacan/web";\nexport default { addons: [web, { name: "extra", contract: 2, parts: [${parts}] }], options: { web: { components: false } } };\n`;
const writes = (path: string) => `{ kind: "output", name: "out", write: () => [{ path: ${JSON.stringify(path)}, content: "x" }] }`;

const bases = builtins.parts.filter((part): part is BasePart => part.kind === "base");
const tokensOf = (base: BasePart, mode?: { scheme: "light" | "dark" }) => base.tokens({ options: {}, scheme: mode?.scheme ?? "light", read: async () => "", log() {}, warn() {} });
const resolved = async (theme: Theme, extra: BasePart[] = []) => permutationsOf(theme, await loadBases(theme, [...bases, ...extra], tokensOf))[0].tokens;
const value = (tokens: Awaited<ReturnType<typeof resolved>>, path: string) => {
  const token = tokens.find((each) => each.path === path);
  return token && cssValue(token);
};

test("the loader finds the project from a subfolder and gives each part its addon's options", async () => {
  const dir = project();
  mkdirSync(join(dir, "deep/er"), { recursive: true });
  expect(findRoot(join(dir, "deep/er"))).toBe(dir);
  const loaded = await loadProject(join(dir, "deep/er"));
  expect(loaded.configFile).toBe("breacan.config.ts");
  // The core takes no option of its own; the Web output's block is the fixture's over its defaults.
  for (const part of builtins.parts) expect(loaded.optionsFor(part)).toEqual({});
  const web = loaded.addons.find((addon) => addon.name === "web")!;
  expect(loaded.optionsFor(web.parts[0]!)).toEqual({ path: "styles", stylesheet: "tokens.css", fonts: "fonts", components: false });
});

test("with no config the project runs the built-ins with their defaults", async () => {
  const dir = project();
  rmSync(join(dir, "breacan.config.ts"));
  const loaded = await loadProject(dir);
  expect(loaded.configFile).toBeUndefined();
  expect(loaded.addons).toEqual([builtins]);
  expect(loaded.optionsFor(builtins.parts[0])).toEqual({});
});

test("a config with an unknown key or a part of an unknown kind fails naming it", async () => {
  // Each case is its own folder: the runtime caches a module by its path.
  await expect(loadProject(project("export default { adons: [] };\n"))).rejects.toThrow('unknown key "adons"');
  await expect(loadProject(project(withAddon('{ kind: "target", name: "y" }')))).rejects.toThrow('a part has kind "target"');
});

test("options are keyed by addon name, checked by type, and a part name belongs to one addon", async () => {
  await expect(loadProject(project('export default { options: { css: { path: "a.css" } } };\n'))).rejects.toThrow('options names "css", which is not an addon here');
  await expect(loadProject(project('import web from "breacan/web";\nexport default { addons: [web], options: { web: { path: 3 } } };\n'))).rejects.toThrow('web: option "path" must be a string');
  await expect(loadProject(project(withAddon('{ kind: "output", name: "x", options: { dir: { type: "string", description: "d", required: true } }, write: () => [] }')))).rejects.toThrow('extra: option "dir" is required');
  // The same name in another kind still clashes: one name is one help line and one place in an error.
  await expect(loadProject(project(withAddon('{ kind: "base", name: "init", tokens: () => ({ tokens: {} }) }')))).rejects.toThrow('extra and breacan both provide a part named "init"');
});

test("one addon may give a base and an output one name; the same name across addons, or twice in one kind, is refused", async () => {
  const addon = (...parts: string[]) => `export default { addons: [{ name: "pair", contract: 2, parts: [${parts.join(", ")}] }] };\n`;
  const base = '{ kind: "base", name: "apple", base: "tartan", tokens: () => ({ tokens: {} }) }';
  const output = '{ kind: "output", name: "apple", write: () => [] }';
  const project_ = await loadProject(project(addon(base, output)));
  expect(partsOf(project_, "base").map((part) => part.name)).toContain("apple");
  expect(partsOf(project_, "output").map((part) => part.name)).toContain("apple");
  await expect(loadProject(project(addon(base, base)))).rejects.toThrow('pair has two base parts named "apple"');
  await expect(loadProject(project(addon(output, output)))).rejects.toThrow('pair has two output parts named "apple"');
  // Another addon's part of the same name is refused whatever its kind.
  const other = `export default { addons: [{ name: "pair", contract: 2, parts: [${base}] }, { name: "second", contract: 2, parts: [${output}] }] };\n`;
  await expect(loadProject(project(other))).rejects.toThrow('second and pair both provide a part named "apple"');
});

test("an addon for another contract fails by name, and only the owning addon provides a core verb", async () => {
  await expect(loadProject(project('export default { addons: [{ name: "old", contract: 1, parts: [] }] };\n'))).rejects.toThrow("old is written for addon contract 1; this core reads contract 2");
  expect(defineAddon({ name: "x", parts: [] }).contract).toBe(2);
  await expect(loadProject(project(withAddon('{ kind: "command", name: "init", summary: "s", run() {} }')))).rejects.toThrow('extra and breacan both provide a part named "init"');
  await expect(loadProject(project(withAddon('{ kind: "command", name: "studio", summary: "s", run() {} }')))).rejects.toThrow("only @breacan/studio provides");
});

test("an output may not write an input, the receipt or outside the project, and nothing is written when one tries", () => {
  const cases = [
    ["theme.toml", "which is an input of the build"], ["./breacan.config.ts", "which is an input of the build"],
    ["breacan.receipt.json", "which is the receipt"], ["../escape.css", "which is outside the project"], ["/tmp/escape.css", "which is outside the project"],
  ];
  for (const [path, message] of cases) {
    const dir = project(withAddon(writes(path)));
    const result = breacan(dir, "build");
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(`output out writes ${path}, ${message}`);
    expect(existsSync(join(dir, "src/styles/tokens.css"))).toBe(false);
    expect(existsSync(join(dir, "breacan.receipt.json"))).toBe(false);
  }
});

test("an output may not write an input or the receipt through a link inside the project, and nothing is written when one tries", () => {
  const cases: [string, (dir: string) => void, string][] = [
    ["skin.css", (dir) => symlinkSync("theme.toml", join(dir, "skin.css")), "which leads to an input of the build"],
    ["seal.json", (dir) => symlinkSync("breacan.receipt.json", join(dir, "seal.json")), "which leads to the receipt"],
    ["here/theme.toml", (dir) => symlinkSync(".", join(dir, "here")), "which leads to an input of the build"],
  ];
  for (const [path, link, message] of cases) {
    const dir = project(withAddon(writes(path)));
    link(dir);
    const theme = readFileSync(join(dir, "theme.toml"), "utf8");
    const result = breacan(dir, "build");
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(`output out writes ${path}, ${message}`);
    expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe(theme);
    expect(existsSync(join(dir, "src/styles/tokens.css"))).toBe(false);
    expect(existsSync(join(dir, "breacan.receipt.json"))).toBe(false);
  }
});

// `nest/l` leads to `sub`, beside nest: the filesystem reads `nest/l/..` as the project's root, though the name reads as nest.
const linkThenUp = (dir: string) => {
  mkdirSync(join(dir, "nest"));
  mkdirSync(join(dir, "sub"));
  symlinkSync("../sub", join(dir, "nest/l"));
};

test("a path an output writes may not hold .., through a link or a file, and nothing is written when it does", () => {
  const cases: [string, (dir: string) => void][] = [
    ["nest/l/../theme.toml", linkThenUp], ["nest/l/../breacan.receipt.json", linkThenUp], ["nest/l/../made.txt", linkThenUp],
    ["ordinary/../made.txt", (dir) => writeFileSync(join(dir, "ordinary"), "a file, not a folder")],
  ];
  for (const [path, make] of cases) {
    const dir = project(withAddon(writes(path)));
    make(dir);
    const theme = readFileSync(join(dir, "theme.toml"), "utf8");
    const result = breacan(dir, "build");
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(`output out writes ${path}, which holds ".."; give the path without it`);
    expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe(theme);
    for (const file of ["made.txt", "nest/made.txt", "src/styles/tokens.css", "breacan.receipt.json"]) expect(existsSync(join(dir, file))).toBe(false);
  }
});

test("an output may not write an input through another name for the folder the build read it from", () => {
  // The input is read as nest/l/../input.txt, which the reader opens as nest/input.txt; the output writes alias/input.txt, alias being nest.
  const reads = '{ kind: "input", name: "in", load: async ({ read }) => { await read("nest/l/../input.txt"); return {}; } }';
  const dir = project(withAddon(`${reads}, ${writes("alias/input.txt")}`));
  linkThenUp(dir);
  writeFileSync(join(dir, "nest/input.txt"), "the input");
  symlinkSync("nest", join(dir, "alias"));
  const result = breacan(dir, "build");
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain("output out writes alias/input.txt, which leads to an input of the build");
  expect(readFileSync(join(dir, "nest/input.txt"), "utf8")).toBe("the input");
  expect(existsSync(join(dir, "breacan.receipt.json"))).toBe(false);
});

test("a first build writes into folders that are not there yet, and one through a linked folder passes check straight after", () => {
  const dir = project(withAddon(writes("deep/new/made.txt")));
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(readFileSync(join(dir, "deep/new/made.txt"), "utf8")).toBe("x");
  expect(breacan(dir, "check").exitCode).toBe(0);
  const linked = project(withAddon(writes("linked/made.txt")));
  mkdirSync(join(linked, "real"));
  symlinkSync("real", join(linked, "linked"));
  const built = breacan(linked, "build");
  expect(built.stderr).toBe("");
  expect(built.exitCode).toBe(0);
  expect(readFileSync(join(linked, "real/made.txt"), "utf8")).toBe("x");
  const checked = breacan(linked, "check");
  expect(checked.stderr).toBe("");
  expect(checked.exitCode).toBe(0);
});

test("a link to nothing yet whose own text climbs through a linked folder writes where the filesystem leads, and check passes", () => {
  // alias.txt -> nested/hop/../made.txt, and nested/hop -> ../other/sub: the `..` steps up from other/sub, not from nested/hop.
  const dir = project(withAddon(writes("alias.txt")));
  mkdirSync(join(dir, "nested"));
  mkdirSync(join(dir, "other/sub"), { recursive: true });
  symlinkSync("../other/sub", join(dir, "nested/hop"));
  symlinkSync("nested/hop/../made.txt", join(dir, "alias.txt"));
  const built = breacan(dir, "build");
  expect(built.stderr).toBe("");
  expect(built.exitCode).toBe(0);
  expect(readFileSync(join(dir, "other/made.txt"), "utf8")).toBe("x");
  expect(existsSync(join(dir, "nested/made.txt"))).toBe(false);
  const checked = breacan(dir, "check");
  expect(checked.stderr).toBe("");
  expect(checked.exitCode).toBe(0);
});

test("an output may not write the theme a config names from the root with a leading slash", () => {
  const dir = project(`export default { paths: { theme: "/design/theme.toml" }, addons: [{ name: "extra", contract: 2, parts: [${writes("design/theme.toml")}] }] };\n`);
  mkdirSync(join(dir, "design"));
  cpSync(join(dir, "theme.toml"), join(dir, "design/theme.toml"));
  rmSync(join(dir, "theme.toml"));
  const theme = readFileSync(join(dir, "design/theme.toml"), "utf8");
  const result = breacan(dir, "build");
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain("output out writes design/theme.toml, which is an input of the build");
  expect(readFileSync(join(dir, "design/theme.toml"), "utf8")).toBe(theme);
  expect(existsSync(join(dir, "breacan.receipt.json"))).toBe(false);
});

test("the receipt holds the theme a config names from the root with a leading slash", () => {
  const dir = project('export default { paths: { theme: "/design/theme.toml" } };\n');
  mkdirSync(join(dir, "design"));
  cpSync(join(dir, "theme.toml"), join(dir, "design/theme.toml"));
  rmSync(join(dir, "theme.toml"));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const held = JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")) as { inputs: { path: string }[] };
  expect(held.inputs.map((each) => each.path)).toContain("design/theme.toml");
  appendFileSync(join(dir, "design/theme.toml"), "\n# edited\n");
  const checked = breacan(dir, "check");
  expect(checked.exitCode).toBe(1);
  expect(checked.stderr).toContain("design/theme.toml changed since the last build");
});

test("a stale output that is a link onto a file this build writes is not removed through the link", () => {
  const dir = project(withAddon(writes("alias.txt")));
  symlinkSync("made.txt", join(dir, "alias.txt"));
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(readFileSync(join(dir, "made.txt"), "utf8")).toBe("x");
  writeFileSync(join(dir, "breacan.config.ts"), withAddon(writes("made.txt")));
  const rebuilt = breacan(dir, "build");
  expect(rebuilt.stderr).toBe("");
  expect(rebuilt.exitCode).toBe(0);
  expect(readFileSync(join(dir, "made.txt"), "utf8")).toBe("x");
  const checked = breacan(dir, "check");
  expect(checked.stderr).toBe("");
  expect(checked.exitCode).toBe(0);
});

test("two outputs whose paths lead to one file fail naming both", () => {
  const dir = project(withWeb(writes("alias/styles/tokens.css")));
  mkdirSync(join(dir, "src"));
  symlinkSync("src", join(dir, "alias"));
  const result = breacan(dir, "build");
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain("outputs web and out both write src/styles/tokens.css, as src/styles/tokens.css and alias/styles/tokens.css");
  expect(existsSync(join(dir, "src/styles/tokens.css"))).toBe(false);
});

test("two outputs writing one path fail naming both", () => {
  const result = breacan(project(withWeb(writes("src/styles/tokens.css"))), "build");
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain("outputs web and out both write src/styles/tokens.css");
});

test("the base fills each role the theme leaves, and a chained base starts from the one it names", async () => {
  const theme = await readTheme(fixture, "theme.toml");
  const tokens = await resolved(theme);
  expect(value(tokens, "color.surface.default")).toBe("#fbf7f0");
  expect(value(tokens, "color.on-accent.default")).toBe("#ffffff");
  expect(value(tokens, "corner.control")).toBe("4px");

  const warm = defineBase({ name: "warm", base: "tartan", tokens: () => ({ tokens: { color: { "on-accent": { default: { $type: "color", $value: "#fff8e7" } } } } }) });
  const chained = await resolved({ ...theme, base: "warm" }, [warm]);
  expect(value(chained, "color.on-accent.default")).toBe("#fff8e7");
  expect(value(chained, "color.text.default")).toBe("#2b2118");
});

test("a role the base lacks, or a value of the wrong type, fails naming the role", async () => {
  const theme = await readTheme(fixture, "theme.toml");
  const loaded = await loadBases(theme, bases, tokensOf);
  expect(() => compile({ ...theme, roles: { "color.surface.defualt": "paper" } }, loaded)).toThrow("color.surface.defualt is not a role");
  expect(() => compile({ ...theme, roles: { "corner.control": "rust" } }, loaded)).toThrow("corner.control is a dimension, not a color");
});

test("the resolver document is one Terrazzo's DTCG 2025.10 parser reads to the same values", async () => {
  const theme = await readTheme(fixture, "theme.toml");
  const loaded = await loadBases(theme, bases, tokensOf);
  const document = compile(theme, loaded);
  const dir = mkdtempSync(join(tmpdir(), "breacan-resolver-"));
  dirs.push(dir);
  const file = join(dir, "theme.resolver.json");
  writeFileSync(file, JSON.stringify(document));
  const url = pathToFileURL(file);
  const { resolver } = await parse([{ filename: url, src: readFileSync(file, "utf8") }], { config: terrazzoConfig({}, { cwd: new URL("./", url) }) });
  const theirs = resolver.apply(resolver.inputDefault);
  const [{ input, tokens: own, components }] = apply(document, loaded.modes);
  const tokens = [...own, ...components];
  expect(input).toEqual({});
  expect(Object.keys(theirs).sort()).toEqual(tokens.map((token) => token.path).sort());
  for (const token of tokens) if (token.type === "color") expect((theirs[token.path].$value as { components: unknown }).components).toEqual(token.value.components);
});

test("build writes the stylesheet and receipt; check passes, then fails on a hand edit", () => {
  const dir = project();
  const built = breacan(dir, "build");
  expect(built.stderr).toBe("");
  expect(built.stdout).toBe("wrote styles/tokens.css\nwrote breacan.receipt.json\n");
  const css = readFileSync(join(dir, "styles/tokens.css"), "utf8");
  expect(css).toContain("Generated by Breacán from tracer, output web: do not edit");
  expect(css).toContain("--color-accent-default: #b4441c;");
  expect(css).toContain("--corner-control: 4px;");
  const receipt = JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8"));
  expect(receipt.inputs.map((entry: { path: string }) => entry.path)).toEqual(["breacan.config.ts", "theme.toml"]);
  expect(breacan(dir, "check").exitCode).toBe(0);

  appendFileSync(join(dir, "styles/tokens.css"), "/* tweak */\n");
  const checked = breacan(dir, "check");
  expect(checked.exitCode).toBe(1);
  expect(checked.stderr).toContain("styles/tokens.css was edited by hand");
});
