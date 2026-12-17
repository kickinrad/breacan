// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The theme.toml sections a kit needs, through the real CLI on fixture projects: [fonts], [derived], [contrast], a kit
// as a base, and the Web output left out. A stand-in platform base and a dump output show what every family holds.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const ADDON = `import { defineAddon, defineBase, defineOutput } from "breacan";
export default defineAddon({ name: "stand-ins", parts: [
  defineBase({ name: "fruit", base: "tartan", system: true, modes: { light: "light", dark: "dark" }, tokens: () => ({ tokens: { fruit: { $type: "fontFamily", face: { $value: "{font.body}" } } } }) }),
  defineOutput({ name: "dump", system: "fruit", options: { path: { type: "string", description: "x", default: "dump.json" } }, write: ({ permutations, systems: platforms, theme, options }) => [{
    path: options.path, content: JSON.stringify({
      contrast: theme.contrast,
      own: Object.fromEntries(permutations.map((each) => [each.mode.name, Object.fromEntries(each.tokens.map((token) => [token.path, token.value?.hex ?? token.value]))])),
      fruit: Object.fromEntries(platforms.fruit.permutations.map((each) => [each.mode.name, Object.fromEntries(each.tokens.map((token) => [token.path, token.value?.hex ?? token.value]))])),
    }),
  }] }),
] });
`;
// The stand-ins beside the Web output; `web` false leaves the Web output out, so no stylesheet is written.
const CONFIG = (web = true) => `import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport standIns from "./stand-ins.ts";\nexport default defineConfig({ addons: [${web ? "web, " : ""}standIns], options: ${web ? "{ web: { components: false } }" : "{}"} });\n`;

// A project: its files by path, the config with the stand-ins unless it gives its own.
const project = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-sections-"));
  dirs.push(dir);
  mkdirSync(join(dir, "app/node_modules"), { recursive: true });
  // The fixture's top is a git repository, so a kit beside the app lies inside it.
  mkdirSync(join(dir, ".git"));
  symlinkSync(core, join(dir, "app/node_modules/breacan"));
  for (const [path, content] of Object.entries({ "app/stand-ins.ts": ADDON, "app/breacan.config.ts": CONFIG(), ...files })) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return join(dir, "app");
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  // These kits name Cascadia Code and Georgia, which no package serves; the warning for that is fonts.test.ts's to hold.
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString().replace(/^warning: web: .* has no font package Breacán knows; it is not bundled\n/gm, "") };
};
const dump = (dir: string) => {
  expect(breacan(dir, "build").stderr).toBe("");
  return JSON.parse(readFileSync(join(dir, "dump.json"), "utf8"));
};
const says = (files: Record<string, string>) => breacan(project(files), "build").stderr;

// Tokyo Mono's greys and teal, Night and Day, as a kit with modes and faces.
const KIT = `name = "kit"

[modes]
default = "night"
scheme = "dark"

[modes.day]
media = "(prefers-color-scheme: light)"
scheme = "light"

[palette]
crust = "#141414"
mantle = "#1f1f1f"
text = "#ffffff"
teal = "#73daca"

[modes.day.palette]
crust = "#ffffff"
mantle = "#f5f5f5"
text = "#242424"
teal = "#118c74"

[fonts]
body = ["Inter", "sans-serif"]
mono = "Cascadia Code"
`;
const ROLES = `[roles]
color.surface.default = "crust"
color.text.default = "text"
`;
const DERIVED = `color.accent-2.default = "teal"
color.accent-2.muted = "teal-container"
color.on-accent-2.default = "on-teal"
color.on-accent-2.muted = "on-teal-container"

[derived]
inverse = "day.crust"
teal-container = { tint = "teal", over = "mantle", amount = 0.16 }
on-teal = { best = ["crust", "text", "inverse"], on = "color.accent-2.default" }
on-teal-container = { text = "color.accent-2.default", toward = "text", on = ["mantle", "teal-container"] }

[modes.day.derived]
inverse = "#141414"
`;
const EXCEPTION = `
[contrast.exceptions.teal-label]
fg = "color.on-accent-2.default"
bg = "color.accent-2.default"
min = 4.3
why = "a filled teal carries a label, not body text"
`;
const tokyo = (theme = "", extra: Record<string, string> = {}) => project({ "kit/theme.toml": KIT, "app/theme.toml": `name = "app"\ntheme = "../kit/theme.toml"\n\n${ROLES}${theme}`, ...extra });

test("[fonts] sets the faces and the icon set, display follows body, and every family has them", () => {
  const { own, fruit } = dump(tokyo('\n[fonts]\nicon = "Material Symbols Outlined"\n'));
  for (const family of [own.night, own.day, fruit.night]) {
    expect(family["font.body"]).toEqual(["Inter", "sans-serif"]);
    expect(family["font.display"]).toEqual(["Inter", "sans-serif"]);
    expect(family["font.mono"]).toBe("Cascadia Code");
    expect(family["icon.set"]).toBe("Material Symbols Outlined");
    expect(family["type.body"].fontFamily).toEqual(["Inter", "sans-serif"]);
  }
  // A platform's own token that follows a face follows the theme's.
  expect(fruit.day["fruit.face"]).toEqual(["Inter", "sans-serif"]);
});

test("[fonts] display keeps its own face when the theme gives one", () => {
  const dir = tokyo('\n[fonts]\ndisplay = ["Georgia", "serif"]\n');
  const { own } = dump(dir);
  expect(own.night["font.display"]).toEqual(["Georgia", "serif"]);
  expect(own.night["type.title"].fontFamily).toEqual(["Georgia", "serif"]);
  expect(readFileSync(join(dir, "src/styles/tokens.css"), "utf8")).toContain("--font-display: Georgia, serif;");
});

test("a face set under [roles], or a bad [fonts] value, fails naming the table", () => {
  expect(says({ "app/theme.toml": '[roles]\nfont.body = "Inter"\n' })).toContain('roles font.body is a face; set it under fonts as body = ["<family>", "<fallback>"]');
  expect(says({ "app/theme.toml": '[fonts]\nserif = "Georgia"\n' })).toContain('the fonts setting has an unknown key "serif" (expected body, display, mono, icon)');
  expect(says({ "app/theme.toml": "[fonts]\nbody = []\n" })).toContain("the fonts setting body must be a family or a list of families");
  expect(says({ "app/theme.toml": '[fonts]\nicon = ["a", "b"]\n' })).toContain("the fonts setting icon must be the icon set's name");
  expect(says({ "app/theme.toml": '[roles]\ntype.body = "x"\n' })).toContain('roles type.body is a text style; give its fields, such as type.body = { size = "1rem", weight = 400 } (family, size, weight, line-height, tracking)');
});

test("derived computes tints, on-colours and container text per mode, from the palette, the roles and other modes", () => {
  const dir = tokyo(DERIVED + EXCEPTION);
  const { own } = dump(dir);
  // Tokyo Material's secondary container and its text, in both modes, as the 0.x kit built them.
  expect([own.night["color.accent-2.muted"], own.day["color.accent-2.muted"]]).toEqual(["#2c3d3a", "#d1e4e0"]);
  expect([own.night["color.on-accent-2.muted"], own.day["color.on-accent-2.muted"]]).toEqual(["#73daca", "#16705e"]);
  // Night's best on-colour is its crust; Day's is the other mode's crust, through the mode's own `inverse`.
  expect([own.night["color.on-accent-2.default"], own.day["color.on-accent-2.default"]]).toEqual(["#141414", "#141414"]);
  expect([own.night["palette.inverse"], own.day["palette.inverse"]]).toEqual(["#ffffff", "#141414"]);
  const css = readFileSync(join(dir, "src/styles/tokens.css"), "utf8");
  expect(css).toContain("--palette-teal-container: #2c3d3a;");
  expect(css).toContain("--color-accent-2-muted: #2c3d3a;");
});

test("derived fails on a colour it cannot read, a name the palette has, an unknown key and a mode entry with no default", () => {
  const with_ = (derived: string, mode = "") => says({ "kit/theme.toml": KIT, "app/theme.toml": `theme = "../kit/theme.toml"\n\n[derived]\n${derived}\n${mode}` });
  expect(with_('a = "b"\nb = "c"\nc = "a"')).toContain("derived a → b → c → a read each other");
  expect(with_('a = { text = "teal", toward = "nothing", on = ["crust"] }')).toContain('derived a reads "nothing", which is not a palette colour');
  expect(with_('a = "day.nothing"')).toContain("derived a reads day.nothing, but the mode day has no colour nothing");
  expect(with_('a = "color.focus"')).toContain('derived a reads "color.focus", which is not a palette colour, a derived one, `<mode>.<name>`, a hex, or a colour role the theme sets');
  expect(with_('teal = "#000000"')).toContain("derived teal is a palette colour already");
  expect(with_('a = { tint = "teal", over = "crust", amount = 0.2, mix = 1 }')).toContain('derived a has an unknown key "mix" (a tint takes tint, over, amount)');
  expect(with_('a = { tint = "teal", over = "crust", amount = 16 }')).toContain("derived a amount must be a fraction between 0 and 1");
  expect(with_('a = { over = "crust" }')).toContain("derived a needs one of tint");
  expect(with_('a = "teal"', '[modes.day.derived]\nb = "teal"\n')).toContain("modes.day.derived b replaces the default mode's b, which derived lacks");
  expect(with_('a = { text = "teal", toward = "teal", on = ["teal"] }')).toContain("derived a: teal never reads at 4.5:1 on teal in the mode night, however far it mixes toward teal");
});

test("[contrast] lowers one pair's floor with a reason, and the build, the check and the receipt all show it", () => {
  // Without the exception Day's teal label fails, as the 0.x kit's did.
  expect(breacan(tokyo(DERIVED), "build").stderr).toContain("color.on-accent-2.default (#141414) reads 4.41:1 on color.accent-2.default (#118c74), below the 4.5:1 it needs");
  const dir = tokyo(DERIVED + EXCEPTION);
  const line = "contrast exception teal-label: color.on-accent-2.default on color.accent-2.default may read 4.3:1, below its 4.5:1 floor; it reads 4.41:1 at worst (the mode day). Why: a filled teal carries a label, not body text";
  const built = breacan(dir, "build");
  expect(built.stderr).toBe("");
  expect(built.stdout.split("\n")).toContain(line);
  const checked = breacan(dir, "check");
  expect(checked.exitCode).toBe(0);
  expect(checked.stdout).toContain(line);
  expect(JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")).contrast).toEqual([
    { name: "teal-label", fg: "color.on-accent-2.default", bg: "color.accent-2.default", min: 4.3, why: "a filled teal carries a label, not body text", floor: 4.5, reads: 4.41, mode: "day" },
  ]);
  expect(JSON.parse(readFileSync(join(dir, "dump.json"), "utf8")).contrast[0].name).toBe("teal-label");
});

test("[contrast] holds the pair to its min, and fails on a pair the build does not check, or a min at the floor, and leaves one with no why pending", () => {
  const exception = (fields: string) => breacan(tokyo(`${DERIVED}\n[contrast.exceptions.x]\n${fields}\n`), "build").stderr;
  const pair = 'fg = "color.on-accent-2.default"\nbg = "color.accent-2.default"';
  expect(exception(`${pair}\nmin = 4.45\nwhy = "y"`)).toContain("below the 4.45:1 it needs with the x exception");
  expect(exception(`fg = "color.on-accent-2.default"\nbg = "color.surface.default"\nmin = 4\nwhy = "y"`)).toContain("the x exception color.on-accent-2.default on color.surface.default is not a pair the build checks; color.on-accent-2.default reads on color.accent-2.default");
  expect(exception(`fg = "color.surface.default"\nbg = "color.text.default"\nmin = 4\nwhy = "y"`)).toContain("the x exception fg color.surface.default is not a role the build holds to a ratio");
  expect(exception(`${pair}\nmin = 4.5\nwhy = "y"`)).toContain("the x exception min 4.5 is not below the 4.5:1 floor of color.on-accent-2.default, so it excepts nothing; remove it");
  // No reason: it lowers nothing, so the pair fails at its own floor and the problem says the exception waits.
  expect(exception(`${pair}\nmin = 4.3`)).toContain("below the 4.5:1 it needs; approval pending: add a reason for the x exception, which lowers nothing until a person gives one");
  expect(exception(`${pair}\nmin = 4.3\nwhy = 1`)).toContain("the x exception why must say why the exception is safe");
  expect(exception(`${pair}\nmin = 4.3\nwhy = "y"\nmode = "day"`)).toContain('the x exception has an unknown key "mode" (expected fg, bg, min, why, or drop = true alone)');
});

test("a kit is a base: its modes, palette and faces lie under the theme's, and the receipt holds its file", () => {
  const dir = tokyo('\n[palette]\nteal = "#73dacb"\n\n[modes.day.roles]\ncolor.text.default = "#000000"\n');
  const { own } = dump(dir);
  expect(Object.keys(own)).toEqual(["night", "day"]);
  expect([own.night["palette.teal"], own.day["palette.teal"]]).toEqual(["#73dacb", "#118c74"]);
  expect(own.day["color.text.default"]).toBe("#000000");
  expect(own.night["font.mono"]).toBe("Cascadia Code");
  const inputs = JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")).inputs.map((each: { path: string }) => each.path);
  expect(inputs).toContain("../kit/theme.toml");
  expect(breacan(dir, "check").exitCode).toBe(0);
  writeFileSync(join(dir, "../kit/theme.toml"), `${KIT}# changed\n`);
  expect(breacan(dir, "check").stderr).toContain("../kit/theme.toml changed since the last build; run breacan build");
});

test("a kit is a package that exports theme.toml, and kits chain", () => {
  const dir = project({
    "app/node_modules/acme-kit/package.json": JSON.stringify({ name: "acme-kit", exports: { "./theme.toml": "./design/theme.toml" } }),
    "app/node_modules/acme-kit/design/theme.toml": 'theme = "./root.toml"\n\n[palette]\nteal = "#73daca"\n',
    "app/node_modules/acme-kit/design/root.toml": KIT,
    "app/theme.toml": `theme = "acme-kit"\n\n${ROLES}`,
  });
  const { own } = dump(dir);
  expect(own.day["color.surface.default"]).toBe("#ffffff");
  const inputs = JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")).inputs.map((each: { path: string }) => each.path);
  expect(inputs).toEqual(expect.arrayContaining(["node_modules/acme-kit/design/theme.toml", "node_modules/acme-kit/design/root.toml"]));
});

test("a kit that is missing, unknown, starts from itself or moves the default mode fails, naming it", () => {
  expect(says({ "app/theme.toml": 'theme = "../nowhere/theme.toml"\n' })).toContain("theme.toml: theme names the kit ../nowhere/theme.toml, which is not there (../nowhere/theme.toml)");
  expect(says({ "app/theme.toml": 'theme = "nothing-here"\n' })).toContain('theme "nothing-here" is not a kit this project has');
  expect(says({ "app/theme.toml": 'theme = "../kit/theme.toml"\n', "kit/theme.toml": 'theme = "../app/theme.toml"\n' })).toContain("starts from itself (theme.toml → ../kit/theme.toml → theme.toml)");
  expect(says({ "app/theme.toml": 'theme = "../kit/theme.toml"\n\n[modes]\ndefault = "day"\n', "kit/theme.toml": KIT })).toContain('the default mode is "day", but the kit ../kit/theme.toml describes the mode "night"');
  expect(says({ "app/theme.toml": 'theme = "../kit/theme.toml"\n\n[modes.dusk.roles]\ncolor.text.default = "text"\n', "kit/theme.toml": KIT })).toContain('the mode dusk needs media');
  expect(says({ "app/theme.toml": 'theme = "../kit/theme.toml"\n', "kit/theme.toml": '[palette]\nx = "red"\n' })).toContain("the kit ../kit/theme.toml: palette x must be a hex");
});

test("a project without the Web output writes no stylesheet, and an output that needs it then fails naming it", () => {
  const dir = project({ "app/theme.toml": "", "app/breacan.config.ts": CONFIG(false) });
  expect(breacan(dir, "build").stderr).toBe("");
  expect(existsSync(join(dir, "src/styles/tokens.css"))).toBe(false);
  const needs = project({
    "app/theme.toml": "",
    "app/breacan.config.ts": 'import { defineAddon, defineConfig, defineOutput } from "breacan";\nconst needs = defineAddon({ name: "needs", parts: [defineOutput({ name: "needs", write: async ({ output }) => (await output("web"), []) })] });\nexport default defineConfig({ addons: [needs] });\n',
  });
  expect(breacan(needs, "build").stderr).toContain('output needs asks for the output "web", which this project lacks');
});

test("derived computes each entry after the ones it reads, so a kit's entry reads one its theme adds; a cycle fails", () => {
  const kit = KIT.replace("[fonts]", '[derived]\nteal-container = { tint = "ink", over = "mantle", amount = 0.16 }\n\n[fonts]');
  const dir = project({ "kit/theme.toml": kit, "app/theme.toml": `theme = "../kit/theme.toml"\n\n${ROLES}\n[derived]\nink = "teal"\n` });
  const { own } = dump(dir);
  expect([own.night["palette.teal-container"], own.day["palette.teal-container"]]).toEqual(["#2c3d3a", "#d1e4e0"]);
});

test("an exception covers a drawn pair only while it draws the roles' own colours", () => {
  const accent = `color.accent.default = "teal"\ncolor.on-accent.default = "on-teal"\ncolor.text.accent = "text"\ncolor.focus = "text"\ncolor.accent-2.default = "text"\ncolor.on-accent-2.default = "crust"\ncolor.accent-3.default = "text"\ncolor.on-accent-3.default = "crust"\n`;
  const theme = (components: string) => `${accent}\n[derived]\ninverse = "day.crust"\non-teal = { best = ["crust", "text", "inverse"], on = "teal" }\n\n[modes.day.derived]\ninverse = "#141414"\n${components}
[contrast.exceptions.teal-label]
fg = "color.on-accent.default"
bg = "color.accent.default"
min = 4.3
why = "a filled teal carries a label, not body text"
`;
  expect(breacan(tokyo(theme("")), "build").stderr).toBe("");
  const stderr = breacan(tokyo(theme('\n[components]\n"comp.button.root.color" = "#151515"\n')), "build").stderr;
  expect(stderr).toContain("comp.button.root.color (#151515) reads 4.37:1 on comp.button.root.background (#118c74), below the 4.5:1 that color.on-accent.default needs; the theme's exception for color.on-accent.default on color.accent.default covers the roles' own colours, and this pair draws others");
});

test("an exception that excepts nothing, two for one pair, or a drop with nothing to drop fail; a theme drops a kit's", () => {
  const exception = (name: string, min = 4.3) => `\n[contrast.exceptions.${name}]\nfg = "color.on-accent-2.default"\nbg = "color.accent-2.default"\nmin = ${min}\nwhy = "a label"\n`;
  const kit = `${KIT}${exception("kit-label")}`;
  // The pair reads 4.41:1 at worst; one that reads above its floor everywhere excepts nothing.
  expect(says({ "kit/theme.toml": KIT, "app/theme.toml": `theme = "../kit/theme.toml"\n${ROLES}color.accent-2.default = "#ffffff"\ncolor.on-accent-2.default = "#000000"\n${exception("x")}` }))
    .toContain("the x exception color.on-accent-2.default on color.accent-2.default reads 21.00:1 at worst, at or above its 4.5:1 floor in every mode and family, so it excepts nothing; remove it");
  const app = (extra: string) => `theme = "../kit/theme.toml"\n\n${ROLES}${DERIVED}${extra}`;
  expect(says({ "kit/theme.toml": kit, "app/theme.toml": app(exception("teal-label")) })).toContain("the teal-label exception and the kit-label exception both except color.on-accent-2.default on color.accent-2.default; keep one");
  expect(says({ "kit/theme.toml": KIT, "app/theme.toml": app(exception("a") + exception("b").replace("min = 4.3", "min = 4.2")) })).toContain("the b exception and the a exception both except");
  expect(says({ "kit/theme.toml": KIT, "app/theme.toml": app("\n[contrast.exceptions.gone]\ndrop = true\n") })).toContain("the gone exception is dropped, but the kit ../kit/theme.toml does not have it (its exceptions: none)");
  expect(says({ "kit/theme.toml": KIT, "app/theme.toml": "[contrast.exceptions.gone]\ndrop = true\n" }).length).toBeGreaterThan(0);
  // Dropping the kit's exception leaves the pair at its floor, so the build fails until the theme gives its own.
  expect(says({ "kit/theme.toml": kit, "app/theme.toml": app("\n[contrast.exceptions.kit-label]\ndrop = true\n") })).toContain("color.on-accent-2.default (#141414) reads 4.41:1 on color.accent-2.default (#118c74), below the 4.5:1 it needs");
  expect(says({ "kit/theme.toml": kit, "app/theme.toml": app(`\n[contrast.exceptions.kit-label]\ndrop = true\n${exception("mine")}`) })).toBe("");
  expect(says({ "kit/theme.toml": KIT, "app/theme.toml": app('\n[contrast.teal]\nfg = "x"\n') })).toContain('the contrast setting has an unknown key "teal" (expected exceptions, pairs): an exception is named under exceptions');
});

test("[[contrast.pairs]] holds a pair the kit requires in every mode and family, and fails on one no resolution has", () => {
  const pair = (fg: string, bg: string, min: number) => `\n[[contrast.pairs]]\nfg = "${fg}"\nbg = "${bg}"\nmin = ${min}\nwhy = "teal text on the page"\n`;
  expect(breacan(tokyo(pair("palette.teal", "palette.crust", 3)), "build").stderr).toBe("");
  expect(breacan(tokyo(pair("palette.teal", "palette.crust", 4.5)), "build").stderr).toContain("palette.teal (#118c74) reads 4.18:1 on palette.crust (#ffffff), below the 4.5:1 that the required pair needs");
  expect(breacan(tokyo(pair("palette.nothing", "palette.crust", 3)), "build").stderr).toContain("the required pair palette.nothing on palette.crust names a token no mode or system's family has, so it checks nothing");
  const twice = pair("palette.teal", "palette.crust", 3) + pair("palette.teal", "palette.crust", 4);
  expect(breacan(tokyo(twice), "build").stderr).toContain("required pairs 1 and 2 both require palette.teal on palette.crust; keep one");
  // A theme's pair replaces its kit's for the same colours.
  const dir = project({ "kit/theme.toml": KIT + pair("palette.teal", "palette.crust", 4.5), "app/theme.toml": `theme = "../kit/theme.toml"\n\n${ROLES}${pair("palette.teal", "palette.crust", 4)}` });
  expect(breacan(dir, "build").stderr).toBe("");
});

test("a kit by path lies inside the project or its git repository, never by an absolute path", () => {
  const outside = mkdtempSync(join(tmpdir(), "breacan-outside-"));
  dirs.push(outside);
  writeFileSync(join(outside, "theme.toml"), KIT);
  const dir = project({ "app/theme.toml": "" });
  writeFileSync(join(dir, "theme.toml"), `theme = "${relative(dir, join(outside, "theme.toml"))}"\n`);
  expect(breacan(dir, "build").stderr).toContain("which lies outside the project and its git repository");
  writeFileSync(join(dir, "theme.toml"), `theme = "${join(outside, "theme.toml")}"\n`);
  expect(breacan(dir, "build").stderr).toContain("by an absolute path; name it from this file");
  // A symlink inside the project that points outside it is outside too.
  symlinkSync(join(outside, "theme.toml"), join(dir, "linked.toml"));
  writeFileSync(join(dir, "theme.toml"), 'theme = "./linked.toml"\n');
  expect(breacan(dir, "build").stderr).toContain("which lies outside the project and its git repository");
});

test("a package kit's own base resolves from the package, and a path kit inside a package stays inside it", () => {
  const files = {
    "app/node_modules/acme-kit/package.json": JSON.stringify({ name: "acme-kit", exports: { "./theme.toml": "./theme.toml" } }),
    "app/node_modules/acme-kit/theme.toml": 'theme = "acme-root"\n\n[palette]\nteal = "#73daca"\n',
    "app/node_modules/acme-kit/node_modules/acme-root/package.json": JSON.stringify({ name: "acme-root", exports: { "./theme.toml": "./theme.toml" } }),
    "app/node_modules/acme-kit/node_modules/acme-root/theme.toml": KIT,
    "app/theme.toml": `theme = "acme-kit"\n\n${ROLES}`,
  };
  expect(dump(project(files)).own.day["color.surface.default"]).toBe("#ffffff");
  expect(says({ ...files, "app/node_modules/acme-kit/theme.toml": 'theme = "../../theme.toml"\n' })).toContain("which lies outside its package");
});

test("an output the last build wrote and this one does not is removed, or stops the build when edited by hand", () => {
  const dir = project({ "app/theme.toml": "" });
  expect(breacan(dir, "build").stderr).toBe("");
  expect(existsSync(join(dir, "src/styles/tokens.css"))).toBe(true);
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG(false));
  const built = breacan(dir, "build");
  expect(built.stdout).toContain("removed src/styles/tokens.css, which the build no longer writes");
  expect(existsSync(join(dir, "src/styles/tokens.css"))).toBe(false);
  expect(breacan(dir, "check").exitCode).toBe(0);
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG());
  expect(breacan(dir, "build").stderr).toBe("");
  writeFileSync(join(dir, "src/styles/tokens.css"), "/* mine */\n");
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG(false));
  expect(breacan(dir, "build").stderr).toContain("the last build wrote src/styles/tokens.css, which this build no longer writes, and it was edited since; move or delete it, then build");
  expect(readFileSync(join(dir, "src/styles/tokens.css"), "utf8")).toBe("/* mine */\n");
});

test("a theme raises a kit's pair freely, and lowering one needs why and is listed in the build and the receipt", () => {
  const pair = (min: number, why = "") => `\n[[contrast.pairs]]\nfg = "palette.teal"\nbg = "palette.crust"\nmin = ${min}\n${why && `why = "${why}"\n`}`;
  const app = (extra: string) => ({ "kit/theme.toml": KIT + pair(4), "app/theme.toml": `theme = "../kit/theme.toml"\n\n${ROLES}${extra}` });
  expect(says(app(pair(3)))).toContain("the required pair palette.teal on palette.crust lowers the kit ../kit/theme.toml's 4:1 to 3:1, so it needs why");
  const raised = breacan(project(app(pair(4.1))), "build");
  expect(raised.stderr).toBe("");
  expect(raised.stdout).not.toContain("lowered");
  const dir = project(app(pair(3, "teal is large text here")));
  const built = breacan(dir, "build");
  expect(built.stderr).toBe("");
  expect(built.stdout).toContain("contrast pair lowered: palette.teal on palette.crust may read 3:1, below the 4:1 the kit ../kit/theme.toml requires. Why: teal is large text here");
  expect(JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")).lowered).toEqual([{ fg: "palette.teal", bg: "palette.crust", min: 3, from: 4, kit: "../kit/theme.toml", why: "teal is large text here" }]);
});

test("a kit's exception that excepts nothing says to drop it", () => {
  const exception = '\n[contrast.exceptions.kit-label]\nfg = "color.on-accent-2.default"\nbg = "color.accent-2.default"\nmin = 4.3\nwhy = "a label"\n';
  expect(says({ "kit/theme.toml": KIT + exception, "app/theme.toml": `theme = "../kit/theme.toml"\n${ROLES}color.accent-2.default = "#ffffff"\ncolor.on-accent-2.default = "#000000"\n` }))
    .toContain("so it excepts nothing; it is the kit ../kit/theme.toml's, so drop it with drop = true in the kit-label exception");
});

test("a receipt entry that resolves outside the project is never removed", () => {
  const dir = project({ "app/theme.toml": "" });
  expect(breacan(dir, "build").stderr).toBe("");
  const victim = join(dir, "../victim.txt");
  writeFileSync(victim, "keep me\n");
  const receipt = JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8"));
  receipt.outputs.push({ path: "src/../../victim.txt", sha256: new Bun.CryptoHasher("sha256").update("keep me\n").digest("hex") });
  writeFileSync(join(dir, "breacan.receipt.json"), JSON.stringify(receipt));
  const built = breacan(dir, "build");
  expect(built.stderr).toBe("");
  expect(built.stdout).not.toContain("victim");
  expect(readFileSync(victim, "utf8")).toBe("keep me\n");
});

test("roles sets a text style's fields over the base's, a mode's over the theme's, and a face of [fonts] follows it", () => {
  const theme = `type.body = { size = "1rem", weight = 450, line-height = "1.625rem", tracking = "0.01rem" }
type.title.family = "mono"
type.caption.family = ["Georgia", "serif"]

[modes.day.roles]
type.body = { weight = 500 }
`;
  const { own, fruit } = dump(tokyo(theme));
  const body = { fontFamily: ["Inter", "sans-serif"], fontSize: { value: 1, unit: "rem" }, fontWeight: 450, lineHeight: 1.625, letterSpacing: { value: 0.01, unit: "rem" } };
  expect(own.night["type.body"]).toEqual(body);
  expect(own.day["type.body"]).toEqual({ ...body, fontWeight: 500 });
  expect(fruit.day["type.body"]).toEqual({ ...body, fontWeight: 500 });
  // The rest of a style the theme touches stays the base's.
  expect(own.night["type.title"].fontFamily).toBe("Cascadia Code");
  expect(own.night["type.title"].fontSize).toEqual({ value: 28, unit: "px" });
  expect(own.night["type.caption"].fontFamily).toEqual(["Georgia", "serif"]);
});

test("a bad text style field fails naming the style and the field", () => {
  const style = (fields: string) => breacan(tokyo(`type.body = { ${fields} }\n`), "build").stderr;
  expect(style('leading = 1.5')).toContain('roles type.body has an unknown field "leading" (a text style takes family, size, weight, line-height, tracking)');
  expect(style('size = "big"')).toContain('roles type.body size must be a px or rem length above 0, such as "1rem", not "big"');
  expect(style('weight = 1200')).toContain("roles type.body weight must be a number from 1 to 1000, not 1200");
  expect(style('line-height = "1.5rem"')).toContain('roles type.body line-height "1.5rem" is a length, so its size must be in the same unit (size is 16px); give it as a ratio, such as 1.5');
  expect(style('family = 3')).toContain("roles type.body family must be a face of the fonts setting (body, display, mono), a family, or a list of families");
  for (const size of ['"-1rem"', '"0rem"', "0"]) expect(style(`size = ${size}`)).toContain(`roles type.body size must be a px or rem length above 0`);
  expect(style('line-height = inf')).toContain("roles type.body line-height must be a ratio above 0, such as 1.5, or a length above 0, not Infinity");
  expect(style('size = "1rem", line-height = "0rem"')).toContain("roles type.body line-height must be a px or rem length above 0");
  expect(breacan(tokyo("density = inf\n"), "build").stderr).toContain("roles density must be a finite number, not Infinity");
});

test("two kits with different default modes, and one role given twice fail, naming them", () => {
  const dusk = KIT.replace('default = "night"', 'default = "day"').replace("[modes.day]", "[modes.night]").replace("[modes.day.palette]", "[modes.night.palette]").replace('scheme = "dark"\n\n[modes.night]', 'scheme = "light"\n\n[modes.night]').replace('media = "(prefers-color-scheme: light)"\nscheme = "light"', 'media = "(prefers-color-scheme: dark)"\nscheme = "dark"');
  expect(says({ "kit/theme.toml": KIT, "other/theme.toml": dusk, "app/theme.toml": 'theme = ["../kit/theme.toml", "../other/theme.toml"]\n' }))
    .toContain('the kit ../other/theme.toml describes the default mode "day", but the kit ../kit/theme.toml before it describes "night"; a later kit keeps the default mode');
  expect(says({ "app/theme.toml": '[roles]\n"corner.control" = "4px"\ncorner.control = "6px"\n' })).toContain("roles corner.control is given twice, as a quoted key and as dotted keys; keep one");
  expect(says({ "app/theme.toml": '[tokens]\n"kit.gap" = "4px"\nkit.gap = "6px"\n' })).toContain("tokens kit.gap is given twice, as a quoted key and as dotted keys; keep one");
});

test("a list of themes chains its entries in order, later over earlier, over the foundation", () => {
  const dir = project({ "kit/theme.toml": KIT, "app/theme.toml": `foundation = "fruit"\ntheme = "../kit/theme.toml"\n\n${ROLES}` });
  const { own } = dump(dir);
  // fruit's own token reaches the theme's own family, under the kit's faces.
  expect(own.night["fruit.face"]).toEqual(["Inter", "sans-serif"]);
  expect(own.day["color.surface.default"]).toBe("#ffffff");
  expect(says({ "app/theme.toml": "theme = []\n" })).toContain("theme must name a kit by its theme.toml's path");
  expect(says({ "app/theme.toml": 'foundation = "nothing"\n' })).toContain('foundation "nothing" is not one this project has');
  expect(says({ "app/theme.toml": 'theme = "fruit"\n' })).toContain('theme names "fruit", which is a foundation, not a kit: write foundation = "fruit"');
  expect(says({ "app/theme.toml": 'base = "tartan"\n' })).toContain('unknown key "base"');
});

test("[[contrast.pairs]] holds a [tokens] colour in every mode, so a mode that breaks it fails naming that mode", () => {
  const theme = (min: number) => `\n[tokens]\n"app.status.ok" = "teal"\n\n[[contrast.pairs]]\nfg = "app.status.ok"\nbg = "color.surface.default"\nmin = ${min}\nwhy = "status text on the page"\n`;
  // Night's teal (#73daca) reads 11.12:1 on its crust, and day's (#118c74) 4.18:1 on white: 4 holds in both.
  const held = tokyo(theme(4));
  const built = breacan(held, "build");
  expect(built.stderr).toBe("");
  expect(breacan(held, "check").exitCode).toBe(0);
  // At 4.5 day breaks the pair and night does not: the failure is day's alone, and the check fails with it.
  const broken = tokyo(theme(4.5));
  const failed = breacan(broken, "build").stderr;
  expect(failed).toContain('the mode "day" does not hold:\napp.status.ok (#118c74) reads 4.18:1 on color.surface.default (#ffffff), below the 4.5:1 that the required pair needs');
  expect(failed).not.toContain("#73daca");
  // A pair raised after a good build fails the check too, with the same finding.
  writeFileSync(join(held, "theme.toml"), readFileSync(join(held, "theme.toml"), "utf8").replace("min = 4\n", "min = 4.5\n"));
  const checked = breacan(held, "check");
  expect(checked.exitCode).toBe(1);
  expect(checked.stderr + checked.stdout).toContain("app.status.ok (#118c74) reads 4.18:1 on color.surface.default (#ffffff), below the 4.5:1 that the required pair needs");
});
