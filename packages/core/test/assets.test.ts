// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Brand assets, through the real CLI on a project in a git repository: what an output gets, what a kit passes on,
// every path the build refuses, and the receipt holding each asset file's bytes.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// An output that writes the assets it is given, to the path its option names.
const ADDON = `import { defineAddon, defineOutput } from "breacan";
export default defineAddon({ name: "stand-ins", parts: [
  defineOutput({ name: "dump", options: { path: { type: "string", description: "x", default: "dump.json" } }, write: ({ theme, options }) => [{ path: options.path, content: JSON.stringify(theme.assets) }] }),
] });
`;
const CONFIG = (path = "dump.json") => `import { defineConfig } from "breacan";\nimport standIns from "./stand-ins.ts";\nexport default defineConfig({ addons: [standIns], options: { "stand-ins": { path: ${JSON.stringify(path)} } } });\n`;
const MODES = `[modes]\ndefault = "day"\nscheme = "light"\n\n[modes.night]\nscheme = "dark"\nmedia = "(prefers-color-scheme: dark)"\n`;
const SVG = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg"><rect fill="${fill}"/></svg>\n`;

// A repository holding a project at app/: its files by path from the repository's top.
const project = (files: Record<string, string>) => {
  const top = mkdtempSync(join(tmpdir(), "breacan-assets-"));
  dirs.push(top);
  mkdirSync(join(top, "app/node_modules"), { recursive: true });
  mkdirSync(join(top, ".git"));
  symlinkSync(core, join(top, "app/node_modules/breacan"));
  for (const [path, content] of Object.entries({ "app/stand-ins.ts": ADDON, "app/breacan.config.ts": CONFIG(), ...files })) {
    mkdirSync(dirname(join(top, path)), { recursive: true });
    writeFileSync(join(top, path), content);
  }
  return join(top, "app");
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, out: `${stdout}${stderr}` };
};
const built = (dir: string) => {
  const run = breacan(dir, "build");
  expect(run.exitCode, run.out).toBe(0);
  return JSON.parse(readFileSync(join(dir, "dump.json"), "utf8"));
};

test("a theme with no assets gives an output an empty list", () => {
  expect(built(project({ "app/theme.toml": 'name = "bare"\n' }))).toEqual([]);
});

test("flat and dotted slots, as a path or a table, with each mode's replacement", () => {
  const dir = project({
    "app/theme.toml": `name = "harbour"
[assets]
logo = "assets/logo.svg"
mark = { path = "assets/mark.PNG", alt = "The harbour mark" }
"texture.grain" = { path = "assets/grain.webp", tile = true }
[assets.texture]
weave = "assets/weave.jpg"
${MODES}[modes.night.assets]
logo = "assets/logo-dark.svg"
texture.grain = { path = "assets/grain-dark.webp" }
`,
    ...Object.fromEntries(["logo.svg", "logo-dark.svg", "mark.PNG", "grain.webp", "grain-dark.webp", "weave.jpg"].map((name) => [`app/assets/${name}`, name])),
  });
  expect(built(dir)).toEqual([
    { key: "logo", path: "assets/logo.svg", modes: { night: "assets/logo-dark.svg" } },
    { key: "mark", path: "assets/mark.PNG", alt: "The harbour mark" },
    { key: "texture.grain", path: "assets/grain.webp", tile: true, modes: { night: "assets/grain-dark.webp" } },
    { key: "texture.weave", path: "assets/weave.jpg" },
  ]);
});

test("a theme takes its kit's assets, read from the kit's folder, and replaces them by slot", () => {
  const dir = project({
    "design/theme.toml": `name = "brand"\n[assets]\nlogo = { path = "logo.svg", alt = "Brand" }\nmark = "mark.svg"\n${MODES}[modes.night.assets]\nmark = "mark-dark.svg"\n`,
    "design/logo.svg": SVG("red"), "design/mark.svg": SVG("red"), "design/mark-dark.svg": SVG("black"),
    "app/theme.toml": 'name = "app"\ntheme = "../design/theme.toml"\n[assets]\nlogo = "own.svg"\nfavicon = "fav.png"\n[modes.night.assets]\nfavicon = "fav-dark.png"\n',
    "app/own.svg": SVG("blue"), "app/fav.png": "fav", "app/fav-dark.png": "fav-dark",
  });
  expect(built(dir)).toEqual([
    { key: "logo", path: "own.svg" },
    { key: "mark", path: "../design/mark.svg", modes: { night: "../design/mark-dark.svg" } },
    { key: "favicon", path: "fav.png", modes: { night: "fav-dark.png" } },
  ]);
  // check --json says who supplied each asset, mode by mode.
  const report = JSON.parse(breacan(dir, "check", "--json").out);
  expect(report.ok).toBe(true);
  expect(report.theme.sources.night["assets.logo"]).toEqual({ source: "theme" });
  expect(report.theme.sources.night["assets.mark"]).toEqual({ source: "kit", kit: "../design/theme.toml" });
});

test("a package kit's assets stay inside its package", () => {
  const files = {
    "app/theme.toml": 'name = "app"\ntheme = "brand"\n',
    "app/node_modules/brand/package.json": '{ "name": "brand", "exports": { "./theme.toml": "./theme.toml" } }',
    "app/node_modules/brand/theme.toml": 'name = "brand"\n[assets]\nlogo = "logo.svg"\n',
    "app/node_modules/brand/logo.svg": SVG("red"),
  };
  expect(built(project(files))).toEqual([{ key: "logo", path: "node_modules/brand/logo.svg" }]);
  const out = breacan(project({ ...files, "app/node_modules/brand/theme.toml": 'name = "brand"\n[assets]\nlogo = "../../outside.svg"\n', "app/outside.svg": SVG("red") }), "build");
  expect(out.exitCode).not.toBe(0);
  expect(out.out).toContain("the asset logo names ../../outside.svg, which lies outside its project or package");
});

test("a package kit exporting ./design/theme.toml resolves assets from its package, even when symlinked", () => {
  const pkg = mkdtempSync(join(tmpdir(), "breacan-kit-pkg-"));
  dirs.push(pkg);
  mkdirSync(join(pkg, "design/assets"), { recursive: true });
  mkdirSync(join(pkg, "textures"), { recursive: true });
  writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "kit-pkg", exports: { "./theme.toml": "./design/theme.toml" } }));
  writeFileSync(join(pkg, "design/theme.toml"), `name = "kit-pkg"
[assets]
mark = { path = "assets/mark.svg", alt = "Kit mark" }
"texture.grain" = { path = "../textures/grain.jpg", tile = true }
${MODES}[modes.night.assets]
mark = "assets/mark-dark.svg"
`);
  writeFileSync(join(pkg, "design/assets/mark.svg"), SVG("red"));
  writeFileSync(join(pkg, "design/assets/mark-dark.svg"), SVG("black"));
  writeFileSync(join(pkg, "textures/grain.jpg"), "grain-bytes");

  const dir = project({ "app/theme.toml": 'name = "consumer"\ntheme = "kit-pkg"\n' });
  symlinkSync(pkg, join(dir, "node_modules/kit-pkg"));

  const assets = built(dir);
  expect(assets).toEqual([
    { key: "mark", path: expect.stringMatching(/design\/assets\/mark\.svg$/), alt: "Kit mark", modes: { night: expect.stringMatching(/design\/assets\/mark-dark\.svg$/) } },
    { key: "texture.grain", path: expect.stringMatching(/textures\/grain\.jpg$/), tile: true },
  ]);
  for (const each of assets) {
    expect(readFileSync(join(dir, each.path), "utf8").length).toBeGreaterThan(0);
    for (const modePath of Object.values(each.modes ?? {})) expect(readFileSync(join(dir, modePath as string), "utf8").length).toBeGreaterThan(0);
  }
  const checked = breacan(dir, "check");
  expect(checked.exitCode, checked.out).toBe(0);
});

describe("a bad asset fails the build, naming it", () => {
  const refused = (table: string, message: string, extra: Record<string, string> = {}, link?: [string, string]) => {
    const dir = project({ "app/theme.toml": `name = "bad"\n${table}\n`, "app/assets/logo.svg": SVG("red"), "app/assets/notes.txt": "x", ...extra });
    if (link) symlinkSync(link[1], join(dir, link[0]));
    const run = breacan(dir, "build");
    expect(run.exitCode, run.out).not.toBe(0);
    expect(run.out).toContain(message);
  };
  const logo = (value: string) => `[assets]\nlogo = ${value}`;

  test("a missing file", () => refused(logo('"assets/nope.svg"'), "the asset logo names assets/nope.svg, which is not there (assets/nope.svg)"));
  test("an absolute path", () => refused(logo('"/etc/logo.svg"'), "the asset logo names /etc/logo.svg by an absolute path"));
  test("a path out of the repository", () => {
    const outside = mkdtempSync(join(tmpdir(), "breacan-outside-"));
    dirs.push(outside);
    writeFileSync(join(outside, "logo.svg"), SVG("red"));
    refused(logo(`"../../${outside.split("/").at(-1)}/logo.svg"`), "which lies outside the project and its git repository");
  });
  test("a link that leads out", () => {
    const outside = mkdtempSync(join(tmpdir(), "breacan-outside-"));
    dirs.push(outside);
    writeFileSync(join(outside, "logo.svg"), SVG("red"));
    refused(logo('"assets/away.svg"'), "which lies outside the project and its git repository", {}, ["assets/away.svg", join(outside, "logo.svg")]);
  });
  test("a link that stays inside", () => refused(logo('"assets/alias.svg"'), "which is reached through a link", {}, ["assets/alias.svg", "logo.svg"]));
  test("a linked folder", () => refused(logo('"linked/logo.svg"'), "which is reached through a link", {}, ["linked", "assets"]));
  test("a folder", () => refused(logo('"assets/dir.svg"'), "which is not a regular file", { "app/assets/dir.svg/x": "x" }));
  test("a format studio cannot show", () => refused(logo('"assets/notes.txt"'), "which is not an SVG, PNG, WebP or JPG file"));
  test("a value that is no path", () => refused(logo("3"), "the asset logo needs a path"));
  test("an entry with no path", () => refused(logo("{ tile = true }"), "the asset logo needs a path"));
  test("an entry with only its text", () => refused(logo('{ alt = "The logo" }'), "the asset logo needs a path"));
  test("an empty entry", () => refused(logo("{}"), "the asset logo needs a path"));
  test("an unknown key", () => refused(logo('{ path = "assets/logo.svg", size = 2 }'), 'the asset logo has an unknown key "size"'));
  test("an empty alt", () => refused(logo('{ path = "assets/logo.svg", alt = " " }'), "the asset logo alt must be the text"));
  test("a tile that is no switch", () => refused(logo('{ path = "assets/logo.svg", tile = "yes" }'), "the asset logo tile must be true or false"));
  test("a bad slot name", () => refused('[assets]\n"lo go" = "assets/logo.svg"', "is not a valid name"));
  test("a slot given twice", () => refused('[assets]\n"texture.a" = "assets/logo.svg"\ntexture.a = "assets/logo.svg"', "the asset texture.a is given twice"));
  test("a setting that is no table", () => refused('assets = "assets/logo.svg"', "the assets setting must be a table"));
  test("a mode's setting that is no table", () => refused(`${MODES}assets = "x.svg"`, "the mode night's assets must be a table"));
  test("a mode that sets the text", () => refused(`[assets]\nlogo = "assets/logo.svg"\n${MODES}[modes.night.assets]\nlogo = { path = "assets/logo.svg", alt = "Night" }`, "the mode night's asset logo takes only a path"));
  test("a mode that replaces no asset", () => refused(`${MODES}[modes.night.assets]\nlogo = "assets/logo.svg"`, "the mode night's asset logo replaces no asset"));
});

test("check fails when an asset file changes, in any mode, until the next build", () => {
  const dir = project({
    "app/theme.toml": `name = "hashed"\n[assets]\nlogo = "logo.svg"\n${MODES}[modes.night.assets]\nlogo = "logo-dark.svg"\n`,
    "app/logo.svg": SVG("red"), "app/logo-dark.svg": SVG("black"),
  });
  built(dir);
  expect(breacan(dir, "check").exitCode).toBe(0);
  for (const file of ["logo.svg", "logo-dark.svg"]) {
    writeFileSync(join(dir, file), SVG(`changed-${file}`));
    const stale = breacan(dir, "check");
    expect(stale.exitCode, file).not.toBe(0);
    expect(stale.out).toContain(file);
    built(dir);
    expect(breacan(dir, "check").exitCode).toBe(0);
  }
});

test("an output cannot write onto an asset", () => {
  const dir = project({ "app/theme.toml": 'name = "kept"\n[assets]\nlogo = "logo.svg"\n', "app/logo.svg": SVG("red"), "app/breacan.config.ts": CONFIG("logo.svg") });
  const run = breacan(dir, "build");
  expect(run.exitCode).not.toBe(0);
  expect(run.out).toContain("which is an input of the build");
  expect(readFileSync(join(dir, "logo.svg"), "utf8")).toBe(SVG("red"));
});
