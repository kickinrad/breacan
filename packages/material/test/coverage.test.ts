// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The material base against the core's roles: every role gets a value and a mapping row, the rows hold up against
// the vendored tokens, the fill order runs published, then derived, then kept, and a theme sets Material's own
// roles under [platform.material.roles].
import { afterAll, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROLES, type BasePart, type Token } from "breacan";
import { Hct, argbFromHex } from "@material/material-color-utilities";
import { contrast } from "breacan/color";
import { cssValue } from "breacan/css";
import { builtins } from "../../core/src/builtins.ts";
import { neutral } from "../../core/src/neutral.ts";
import { apply, compile, loadBases, type Theme, permutationsOf, platformsOf } from "../../core/src/theme.ts";
import { contrastFailures, mappingGaps } from "../../core/test/coverage.ts";
import material, { derivations, materialTokens, rows } from "../src/index.ts";
import { vendored } from "../src/colors.ts";

const core = join(import.meta.dir, "../../core");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const bases = [...builtins.parts, ...material.parts].filter((part): part is BasePart => part.kind === "base");
const theme = (extra: Partial<Theme> = {}): Theme => ({ file: "theme.toml", name: "m3", base: "material", palette: {}, roles: {}, platform: {}, ...extra });
const list = async (mode: string, extra?: Partial<Theme>) => {
  const each = theme(extra);
  const loaded = await loadBases(each, bases, (base, wanted) => base.tokens({ options: {}, scheme: wanted.scheme, read: async () => "", log() {}, warn() {} }));
  return permutationsOf(each, loaded).find(({ mode: found }) => found.name === mode)!.tokens;
};
const resolved = async (mode: string, extra?: Partial<Theme>) => new Map((await list(mode, extra)).map((token) => [token.path, token]));
const hex = (tokens: Map<string, Token>, path: string) => cssValue(tokens.get(path)!);
const colourRoles = ROLES.filter((role) => role.type === "color" && !role.optional);
// Material 3 has no success, warning or info colours, so those families are always judged; the bar counts the rest.
const absentFromMaterial = /^color\.(on-)?status\.(success|warning|info)\./;
const sharedRoles = colourRoles.filter((role) => !absentFromMaterial.test(role.path));

test("every core role gets a value, a mapping row and its contrast, and material publishes at least 70% of the colour roles it has a counterpart for", async () => {
  for (const mode of ["light", "dark"]) {
    const tokens = await list(mode);
    const byPath = new Map(tokens.map((token) => [token.path, token]));
    for (const role of ROLES) expect(byPath.get(role.path)?.type, `${role.path} in ${mode}`).toBe(role.type);
    expect(contrastFailures(tokens), mode).toEqual([]);
    expect(mappingGaps(materialTokens(mode === "dark").mapping), mode).toEqual([]);
  }
  const count = (source: string) => colourRoles.filter((role) => rows[role.path].source === source).length;
  console.log(`material: of ${colourRoles.length} colour roles, ${count("published")} published (${Math.round(count("published") / colourRoles.length * 100)}%), ${count("derived")} derived, ${count("judged")} judged`);
  const shared = sharedRoles.filter((role) => rows[role.path].source === "published").length;
  console.log(`material: of ${sharedRoles.length} shared colour roles, ${shared} published (${Math.round(shared / sharedRoles.length * 100)}%)`);
  expect(colourRoles.filter((role) => absentFromMaterial.test(role.path)).every((role) => rows[role.path].source === "judged")).toBe(true);
  expect(shared / sharedRoles.length).toBeGreaterThanOrEqual(0.7);
});

test("each row's Material token and cited token exist, and a cited alias names the row's token", () => {
  const at = (path: string) => path.split(".").reduce<any>((node, part) => node?.[part], vendored);
  for (const [role, row] of Object.entries(rows)) {
    if (row.token && !row.token.startsWith("md.sys.typescale.")) expect(at(row.token)?.$value, `${role}'s token ${row.token}`).toBeDefined();
    const cited = row.cite?.match(/^md\.[\w.-]+$/)?.[0];
    if (!cited || row.source !== "published") continue;
    const { $value } = at(cited) ?? {};
    expect($value, `${role} cites ${cited}`).toBeDefined();
    if (typeof $value === "string" && $value.startsWith("{md.sys.")) expect($value, `${role} cites ${cited}`).toBe(`{${row.token}}`);
  }
  expect(Object.keys(derivations).sort()).toEqual(Object.keys(rows).filter((role) => rows[role].source === "derived" && rows[role].value === undefined).sort());
});

test("a published role takes Material's token, in the light and the dark scheme", async () => {
  const [light, dark] = [await resolved("light"), await resolved("dark")];
  expect(hex(light, "color.surface.default")).toBe(vendored.md.ref.palette.neutral98.$value);
  expect(hex(dark, "color.surface.default")).toBe(vendored.md.ref.palette.neutral6.$value);
  expect(hex(light, "color.scrim")).toBe("rgba(0, 0, 0, 0.32)");
  expect(hex(light, "md.sys.color.surface")).toBe(hex(light, "color.surface.default"));
  expect(hex(light, "corner.control")).toBe("8px");
  expect(hex(light, "type.body")).toBe("400 16px/1.5 Roboto, sans-serif");
});

test("a derived role is computed from Material's values or aliases another role", async () => {
  const { mapping } = materialTokens(false);
  expect(mapping["color.text.subtle"]).toMatchObject({ source: "derived", cite: "md.sys.color.outline" });
  // A darker rust for the light scheme, a lighter one for the dark: one colour cannot read in both.
  const tables = (palette: Record<string, string>) => ({ palette, roles: {}, platform: {} });
  const tokens = await resolved("light", {
    palette: { rust: "#9c3a15" }, roles: { "color.accent.default": "rust" },
    modes: { light: tables({}), dark: { media: "(prefers-color-scheme: dark)", ...tables({ rust: "#e8825a" }) } },
  });
  expect(hex(tokens, "color.text.accent")).toBe("#9c3a15");
  expect(hex(tokens, "color.focus")).toBe(hex(tokens, "color.accent-2.default"));
});

test("a judged role grows Material's custom colour from our seed", async () => {
  const tokens = await resolved("light");
  expect(hex(tokens, "color.status.success.default")).not.toBe(cssValue({ type: "color", value: (neutral as any).color.status.success.default.$value }));
  expect(materialTokens(false).mapping["color.status.success.default"]).toMatchObject({ source: "judged", note: expect.stringContaining("#1a7f37") });
});

test("a kept role is left to neutral, and the mapping says so", async () => {
  const { tokens, mapping } = materialTokens(false);
  expect((tokens as any).font?.mono).toBeUndefined();
  expect(mapping["font.mono"].source).toBe("kept");
  expect(hex(await resolved("light"), "font.mono")).toBe(cssValue({ type: "fontFamily", value: (neutral as any).font.mono.$value }));
});

test("[platform.material.roles] sets a role only Material has, and each table refuses the other's roles", async () => {
  const palette = { paper: "#fbf7f0" };
  const tokens = await resolved("light", { palette, platform: { material: { "md.sys.color.surface-container-lowest": "paper" } } });
  expect(hex(tokens, "md.sys.color.surface-container-lowest")).toBe("#fbf7f0");
  expect(hex(await resolved("light"), "md.sys.color.surface-container-lowest")).toBe(vendored.md.ref.palette.neutral100.$value);
  await expect(resolved("light", { palette, roles: { "md.sys.color.surface-container-lowest": "paper" } }))
    .rejects.toThrow("it is base material's own, so set it under platform.material.roles");
  await expect(resolved("light", { palette, platform: { material: { "color.surface.default": "paper" } } }))
    .rejects.toThrow("color.surface.default is a core role; set it under roles");
  await expect(resolved("light", { palette, platform: { material: { "md.sys.color.surface": "paper" } } }))
    .rejects.toThrow("md.sys.color.surface is base material's name for the core role color.surface.default; set color.surface.default under roles");
  expect(() => platformsOf(theme({ platform: { apple: { "x.y": 1 } } }), bases)).toThrow("the platform apple names no base this project has (bases: neutral, material)");
});

test("a project builds on the material base with breacan build, and check passes", () => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-material-"));
  dirs.push(dir);
  cpSync(join(import.meta.dir, "fixtures/material"), dir, { recursive: true });
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  symlinkSync(join(import.meta.dir, ".."), join(dir, "node_modules/@breacan/material"));
  const run = (verb: string) => Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), verb], { cwd: dir });
  const built = run("build");
  expect(built.stderr.toString()).toBe("");
  const css = readFileSync(join(dir, "src/styles/tokens.css"), "utf8");
  expect(css).toContain("--color-accent-default: #9c3a15;");
  expect(css).toContain("--md-sys-color-surface-container-lowest: #fbf7f0;");
  expect(css).toContain(`--color-surface-raised: ${vendored.md.ref.palette.neutral96.$value};`);
  expect(run("check").exitCode).toBe(0);
});

// A project on the material base, its theme.toml replaced, built through the CLI.
const build = (theme: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-material-"));
  dirs.push(dir);
  cpSync(join(import.meta.dir, "fixtures/material"), dir, { recursive: true });
  writeFileSync(join(dir, "theme.toml"), theme);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  symlinkSync(join(import.meta.dir, ".."), join(dir, "node_modules/@breacan/material"));
  const built = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: dir });
  return { stderr: built.stderr.toString(), css: built.exitCode === 0 ? readFileSync(join(dir, "src/styles/tokens.css"), "utf8") : "" };
};
const surface = (scheme: "light" | "dark") => cssValue({ type: "color", value: (materialTokens(scheme === "dark").tokens as any).color.surface.default.$value } as Token);

test("material builds a dark scheme from the mode's scheme, whatever the mode is called, and a theme with no [modes] gets Material's light and dark", () => {
  const named = build('name = "m3"\nfoundation = "material"\n\n[modes]\ndefault = "midnight"\nscheme = "dark"\n\n[modes.noon]\nmedia = "(prefers-color-scheme: light)"\nscheme = "light"\n');
  expect(named.stderr).toBe("");
  expect(named.css).toContain(`:root {\n  color-scheme: dark;\n  --color-surface-default: ${surface("dark")};`);
  expect(named.css).toContain(`@media (prefers-color-scheme: light) {\n  :root:not([data-theme]) {\n    color-scheme: light;\n    --color-surface-default: ${surface("light")};`);
  // A mode named `dark` is not dark unless it says so.
  const trap = build('name = "m3"\nfoundation = "material"\n\n[modes]\ndefault = "dark"\nscheme = "light"\n\n[modes.light]\nmedia = "(prefers-color-scheme: dark)"\nscheme = "dark"\n');
  expect(trap.css).toContain(`:root {\n  color-scheme: light;\n  --color-surface-default: ${surface("light")};`);
  const inherited = build('name = "m3"\nfoundation = "material"\n');
  expect(inherited.css).toContain(`:root {\n  color-scheme: light;\n  --color-surface-default: ${surface("light")};`);
  expect(inherited.css).toContain(`@media (prefers-color-scheme: dark) {\n  :root:not([data-theme]) {\n    color-scheme: dark;\n    --color-surface-default: ${surface("dark")};`);
});

test("a mode of a material theme with no scheme of its own and no Material name fails, naming both lists", () => {
  const { stderr } = build('name = "m3"\nfoundation = "material"\n\n[modes]\ndefault = "midnight"\n');
  expect(stderr).toContain('the mode "midnight" has no scheme: give it scheme = "light" or "dark", or name one of the modes the base chain declares (theme modes: midnight; chain modes: light, dark)');
});

test("material derives Material's two-layer shadow for each elevation level 0 to 5, citing material-web", () => {
  const { tokens, mapping } = materialTokens(false);
  // Derived, not published: Material's tokens hold the heights, and material-web the layers.
  const shadows = Object.entries(mapping).filter(([path, row]) => path.startsWith("elevation.shadow.") && row.source === "derived");
  console.log(`material: ${shadows.length} elevation shadows derived from Material's heights and material-web's layers`);
  expect(shadows.map(([path]) => path)).toEqual([0, 1, 2, 3, 4, 5].map((level) => `elevation.shadow.level${level}`));
  // Material defines no md.sys name for them.
  expect(Object.keys(mapping).filter((path) => path.startsWith("md.sys.elevation."))).toEqual([]);
  for (const [, row] of shadows) expect(row.cite).toContain("material-web/blob/main/elevation/internal/_elevation.scss");
  // Level 3 is 6dp, md.sys.elevation.level3, at material-web's 0 1px 3px key and 0 4px 8px 3px ambient shadows.
  const css = (level: number) => cssValue({ type: "shadow", value: (tokens as any).elevation.shadow[`level${level}`].$value } as Token);
  expect(css(3)).toBe("0px 1px 3px 0px rgba(0, 0, 0, 0.3), 0px 4px 8px 3px rgba(0, 0, 0, 0.15)");
  expect(new Set([0, 1, 2, 3, 4, 5].map(css)).size).toBe(6);
});

// Each colour variable the page sets on :root and in a mode's [data-theme] block, by mode: `#rrggbb` values only.
const pageColours = (html: string, modes: string[]) => {
  const block = (selector: string) => {
    const at = html.indexOf(`${selector} {\n`);
    if (at < 0) throw new Error(`the page has no ${selector} block`);
    const body = html.slice(at, html.indexOf("\n}", at));
    return new Map([...body.matchAll(/^\s*--([a-z0-9-]+): (#[0-9a-f]{6});$/gm)].map(([, name, hex]) => [name!, hex!]));
  };
  const root = block(":root");
  return Object.fromEntries(modes.map((mode) => [mode, new Map([...root, ...block(`[data-theme="${mode}"]`)])]));
};
const variable = (path: string) => path.replaceAll(".", "-");
const hueOf = (hex: string) => Hct.fromInt(argbFromHex(hex)).hue;
const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

// A project on the material fixture, its theme.toml edited and its config replaced when given, built through the CLI.
const built = (edit: (theme: string) => string, config?: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-material-"));
  dirs.push(dir);
  cpSync(join(import.meta.dir, "fixtures/material"), dir, { recursive: true });
  writeFileSync(join(dir, "theme.toml"), edit(readFileSync(join(dir, "theme.toml"), "utf8")));
  if (config) writeFileSync(join(dir, "breacan.config.ts"), config);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  symlinkSync(join(import.meta.dir, ".."), join(dir, "node_modules/@breacan/material"));
  const run = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: dir });
  return { dir, exitCode: run.exitCode, stderr: run.stderr.toString() };
};

// Web at Material's colour, the one part of a setting that harmonizes (docs/look.md).
const MATERIAL_COLOUR = `import material from "@breacan/material";
import { defineConfig } from "breacan";

export default defineConfig({ addons: [material], platforms: { web: "material" } });
`;

test("with Material's colour, the Material outputs harmonize Material's status colours toward the theme's primary at the same tone, and every pair holds", () => {
  const { dir, exitCode, stderr } = built((theme) => theme, MATERIAL_COLOUR);
  expect(exitCode, stderr).toBe(0);
  expect(stderr).toBe("");
  // The fixture starts from Material and sets no status, so its stylesheet at Web's default setting holds Material's
  // status colours as they are. Web's one setting reaches every web output, so the same theme at theme gives them.
  const plain = built((theme) => theme);
  expect(plain.stderr).toBe("");
  const theme = pageColours(readFileSync(join(plain.dir, "src/styles/tokens.css"), "utf8"), ["light", "dark"]);
  const page = pageColours(readFileSync(join(dir, "ports/material/index.html"), "utf8"), ["light", "dark"]);
  const sys = pageColours(readFileSync(join(dir, "ports/md-sys/md-sys.css"), "utf8"), ["light", "dark"]);
  const status = ROLES.filter((role) => /^color\.(on-)?status\./.test(role.path));
  expect(status.length).toBe(16);
  for (const mode of ["light", "dark"]) {
    // The theme's primary (its rust accent), though the page draws Material's own primary.
    const primary = hueOf(theme[mode]!.get("color-accent-default")!);
    expect(page[mode]!.get("md-sys-color-primary")).not.toBe(theme[mode]!.get("color-accent-default"));
    for (const { path } of status) {
      const [was, now] = [theme[mode]!.get(variable(path))!, page[mode]!.get(variable(path))!];
      // Blend.harmonize turns the hue by half the gap to the primary's, at most 15°, and keeps the tone. White and
      // black (on-error is white) have no hue to turn.
      const gap = apart(hueOf(was), primary);
      if (gap > 1 && Hct.fromInt(argbFromHex(was)).chroma > 4) expect(apart(hueOf(now), primary), `${path} in ${mode}`).toBeLessThan(gap);
      expect(Math.abs(Hct.fromInt(argbFromHex(now)).tone - Hct.fromInt(argbFromHex(was)).tone), `${path} in ${mode}`).toBeLessThan(0.5);
    }
    // The standalone md-sys files carry Material's error roles harmonized, in the stylesheet and the DTCG files.
    const tokens = JSON.parse(readFileSync(join(dir, `ports/md-sys/md-sys${mode === "light" ? "" : `.${mode}`}.tokens.json`), "utf8"));
    for (const [name, path] of [["error", "color.status.danger.default"], ["on-error", "color.on-status.danger.default"], ["error-container", "color.status.danger.muted"], ["on-error-container", "color.on-status.danger.muted"]]) {
      expect(sys[mode]!.get(`md-sys-color-${name}`), `md-sys.css ${name} in ${mode}`).toBe(page[mode]!.get(variable(path!)));
      expect(tokens.md.sys.color[name!].$value.hex, `md-sys tokens ${name} in ${mode}`).toBe(page[mode]!.get(variable(path!)));
    }
    expect(sys[mode]!.get("md-sys-color-error")).not.toBe(theme[mode]!.get("md-sys-color-error"));
    // Only the Material outputs harmonize: the stylesheet at the same setting keeps Material's own.
    expect(page[mode]!.get("color-status-success-default")).not.toBe(pageColours(readFileSync(join(dir, "src/styles/tokens.css"), "utf8"), [mode])[mode]!.get("color-status-success-default"));
    for (const { path, contrast: pairs } of ROLES) for (const on of pairs?.on ?? []) {
      const [fg, bg] = [page[mode]!.get(variable(path)), page[mode]!.get(variable(on))];
      if (!status.some((role) => role.path === path || role.path === on) || !fg || !bg) continue;
      expect(contrast(fg, bg), `${path} on ${on} in ${mode}`).toBeGreaterThanOrEqual(pairs!.ratio);
    }
  }
});

test("with your colour, nothing is harmonized: each Material output draws the theme's status colours as they are", () => {
  const { dir, exitCode, stderr } = built((theme) => theme
    .replace("[palette]\n", '[palette]\nplum = "#69597f"\n')
    .replace("[modes.dark.palette]\n", '[modes.dark.palette]\nplum = "#e0c8ff"\n')
    .replace("[roles]\n", '[roles]\ncolor.status.danger.default = "plum"\n'));
  expect(exitCode, stderr).toBe(0);
  const theme = pageColours(readFileSync(join(dir, "src/styles/tokens.css"), "utf8"), ["light", "dark"]);
  const page = pageColours(readFileSync(join(dir, "ports/material/index.html"), "utf8"), ["light", "dark"]);
  for (const mode of ["light", "dark"]) for (const kind of ["danger", "success", "warning", "info"]) {
    expect(page[mode]!.get(`color-status-${kind}-default`), `${kind} in ${mode}`).toBe(theme[mode]!.get(`color-status-${kind}-default`));
  }
  expect(page.light!.get("color-status-danger-default")).toBe("#69597f");
});

test("a status whose harmonized colours would break a pair keeps Material's own in that mode, and the build goes on and says so", () => {
  // Material's error text reads 4.67:1 on the sunken surface in light; harmonized toward the rust primary it would read
  // 4.65:1, below the pair's 4.66. So light keeps Material's danger, and dark, where it reads 10.9:1, harmonizes.
  const { dir, exitCode, stderr } = built((theme) => `${theme}\n[[contrast.pairs]]\nfg = "color.text.danger"\nbg = "color.surface.sunken"\nmin = 4.66\nwhy = "an error under a sunken well"\n`, MATERIAL_COLOUR);
  expect(exitCode, stderr).toBe(0);
  // Said once a build, by whichever Material output harmonizes the family first.
  expect(stderr.match(/kept Material's own/g)).toHaveLength(1);
  expect(stderr).toContain("kept Material's own danger colours in the mode light: harmonized to the primary (#9c3a15), color.text.danger (");
  expect(stderr).toContain("on color.surface.sunken (#ded8e1)");
  const page = pageColours(readFileSync(join(dir, "ports/material/index.html"), "utf8"), ["light", "dark"]);
  const theme = pageColours(readFileSync(join(dir, "src/styles/tokens.css"), "utf8"), ["light", "dark"]);
  expect(page.light!.get("color-status-danger-default")).toBe(theme.light!.get("color-status-danger-default"));
  expect(page.light!.get("color-text-danger")).toBe(theme.light!.get("color-text-danger"));
  expect(page.dark!.get("color-status-danger-default")).not.toBe(theme.dark!.get("color-status-danger-default"));
  // The other statuses still harmonize in light.
  expect(page.light!.get("color-status-success-default")).not.toBe(theme.light!.get("color-status-success-default"));
  for (const mode of ["light", "dark"]) for (const { path, contrast: pairs } of ROLES) for (const on of pairs?.on ?? []) {
    const [fg, bg] = [page[mode]!.get(variable(path)), page[mode]!.get(variable(on))];
    if (fg && bg) expect(contrast(fg, bg), `${path} on ${on} in ${mode}`).toBeGreaterThanOrEqual(pairs!.ratio);
  }
});

test("two statuses that hold alone but break a [[contrast.pairs]] pair together keep Material's own colours in that mode, naming the pair", () => {
  // Info on the danger container reads 5.058:1 or more with either harmonized alone, and 5.051:1 with both, in light.
  const { dir, exitCode, stderr } = built((theme) => `${theme}\n[[contrast.pairs]]\nfg = "color.status.info.default"\nbg = "color.status.danger.muted"\nmin = 5.055\nwhy = "an info badge on an error banner"\n`, MATERIAL_COLOUR);
  expect(exitCode, stderr).toBe(0);
  expect(stderr.match(/kept Material's own/g)).toHaveLength(1);
  expect(stderr).toContain("kept Material's own status colours in the mode light: harmonized together (danger, success, warning, info), color.status.info.default (");
  expect(stderr).toContain("on color.status.danger.muted (");
  const page = pageColours(readFileSync(join(dir, "ports/material/index.html"), "utf8"), ["light", "dark"]);
  const theme = pageColours(readFileSync(join(dir, "src/styles/tokens.css"), "utf8"), ["light", "dark"]);
  for (const path of ["color.status.info.default", "color.status.danger.muted", "color.status.success.default"]) {
    expect(page.light!.get(variable(path)), path).toBe(theme.light!.get(variable(path)));
    expect(page.dark!.get(variable(path)), path).not.toBe(theme.dark!.get(variable(path)));
  }
});

test("a base that gives the primary as sRGB components with no hex still harmonizes, through the CLI", () => {
  const config = `import material from "@breacan/material";
import { defineAddon, defineBase, defineConfig } from "breacan";

// An accent as an sRGB colour with no hex, as DTCG 2025.10 allows: #9c3a15.
const rust = defineBase({ name: "rust", base: "neutral", tokens: () => ({ tokens: { color: { accent: { default: { $type: "color", $value: { colorSpace: "srgb", components: [0.6118, 0.2275, 0.0824] } } } } } }) });

export default defineConfig({ addons: [material, defineAddon({ name: "rust", parts: [rust] })], platforms: { web: { follows: "material", setting: "material" } } });
`;
  const { dir, stderr } = built(() => 'name = "rusty"\nfoundation = "rust"\n', config);
  expect(stderr).toBe("");
  // The default mode's colours, on :root: Material's error turned toward the theme's rust.
  const html = readFileSync(join(dir, "ports/material/index.html"), "utf8");
  const root = (name: string) => html.match(new RegExp(`^:root \\{[^}]*?\\n  --${name}: (#[0-9a-f]{6});`, "m"))?.[1];
  const danger = root("color-status-danger-default")!;
  expect(apart(hueOf(danger), hueOf("#9c3a15"))).toBeLessThan(apart(hueOf(vendored.md.ref.palette.error40.$value), hueOf("#9c3a15")));
});
