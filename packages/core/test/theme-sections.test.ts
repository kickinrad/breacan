// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The theme.toml sections a kit needs, through the real CLI on fixture projects: [fonts], [derived], [contrast], a kit
// as a base, and the css output turned off. A stand-in platform base and a dump output show what every family holds.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const ADDON = `import { defineAddon, defineBase, defineOutput } from "breacan";
export default defineAddon({ name: "stand-ins", parts: [
  defineBase({ name: "fruit", base: "neutral", platform: true, modes: { light: "light", dark: "dark" }, tokens: () => ({ tokens: { fruit: { $type: "fontFamily", face: { $value: "{font.body}" } } } }) }),
  defineOutput({ name: "dump", platform: "fruit", options: { path: { type: "string", description: "x", default: "dump.json" } }, write: ({ permutations, platforms, theme, options }) => [{
    path: options.path, content: JSON.stringify({
      contrast: theme.contrast,
      own: Object.fromEntries(permutations.map((each) => [each.mode.name, Object.fromEntries(each.tokens.map((token) => [token.path, token.value?.hex ?? token.value]))])),
      fruit: Object.fromEntries(platforms.fruit.permutations.map((each) => [each.mode.name, Object.fromEntries(each.tokens.map((token) => [token.path, token.value?.hex ?? token.value]))])),
    }),
  }] }),
] });
`;
const CONFIG = (options = "{}") => `import { defineConfig } from "breacan";\nimport standIns from "./stand-ins.ts";\nexport default defineConfig({ addons: [standIns], options: ${options} });\n`;

// A project: its files by path, the config with the stand-ins unless it gives its own.
const project = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-sections-"));
  dirs.push(dir);
  mkdirSync(join(dir, "app/node_modules"), { recursive: true });
  symlinkSync(core, join(dir, "app/node_modules/breacan"));
  for (const [path, content] of Object.entries({ "app/stand-ins.ts": ADDON, "app/breacan.config.ts": CONFIG(), ...files })) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return join(dir, "app");
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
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
[contrast.teal-label]
fg = "color.on-accent-2.default"
bg = "color.accent-2.default"
min = 4.3
why = "a filled teal carries a label, not body text"
`;
const tokyo = (theme = "", extra: Record<string, string> = {}) => project({ "kit/theme.toml": KIT, "app/theme.toml": `name = "app"\nbase = "../kit/theme.toml"\n\n${ROLES}${theme}`, ...extra });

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
  expect(says({ "app/theme.toml": '[roles]\nfont.body = "Inter"\n' })).toContain('[roles] font.body is a face; set it under [fonts] as body = ["<family>", "<fallback>"]');
  expect(says({ "app/theme.toml": '[fonts]\nserif = "Georgia"\n' })).toContain('[fonts] has an unknown key "serif" (expected body, display, mono, icon)');
  expect(says({ "app/theme.toml": "[fonts]\nbody = []\n" })).toContain("[fonts] body must be a family or a list of families");
  expect(says({ "app/theme.toml": '[fonts]\nicon = ["a", "b"]\n' })).toContain("[fonts] icon must be the icon set's name");
  expect(says({ "app/theme.toml": '[roles]\ntype.body = "x"\n' })).toContain("[roles] type.body is a text style, which the base chain gives; [fonts] sets the faces it uses");
});

test("[derived] computes tints, on-colours and container text per mode, from the palette, the roles and other modes", () => {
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

test("[derived] fails on a colour it cannot read, a name the palette has, an unknown key and a mode entry with no default", () => {
  const with_ = (derived: string, mode = "") => says({ "kit/theme.toml": KIT, "app/theme.toml": `base = "../kit/theme.toml"\n\n[derived]\n${derived}\n${mode}` });
  expect(with_('a = "b"\nb = "teal"')).toContain("[derived] a reads b, which [derived] computes later; list b before it");
  expect(with_('a = "day.nothing"')).toContain("[derived] a reads day.nothing, but the mode day has no colour nothing");
  expect(with_('a = "color.focus"')).toContain('[derived] a reads "color.focus", which is not a palette colour, a derived one, `<mode>.<name>`, a hex, or a colour role the theme sets');
  expect(with_('teal = "#000000"')).toContain("[derived] teal is a palette colour already");
  expect(with_('a = { tint = "teal", over = "crust", amount = 0.2, mix = 1 }')).toContain('[derived] a has an unknown key "mix" (a tint takes tint, over, amount)');
  expect(with_('a = { tint = "teal", over = "crust", amount = 16 }')).toContain("[derived] a amount must be a fraction between 0 and 1");
  expect(with_('a = { over = "crust" }')).toContain("[derived] a needs one of tint");
  expect(with_('a = "teal"', '[modes.day.derived]\nb = "teal"\n')).toContain("[modes.day.derived] b replaces the default mode's b, which [derived] lacks");
  expect(with_('a = { text = "teal", toward = "teal", on = ["teal"] }')).toContain("[derived] a: teal never reads at 4.5:1 on teal in the mode night, however far it mixes toward teal");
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

test("[contrast] holds the pair to its min, and fails on a pair the build does not check, a min at the floor or no why", () => {
  const exception = (fields: string) => breacan(tokyo(`${DERIVED}\n[contrast.x]\n${fields}\n`), "build").stderr;
  const pair = 'fg = "color.on-accent-2.default"\nbg = "color.accent-2.default"';
  expect(exception(`${pair}\nmin = 4.45\nwhy = "y"`)).toContain("below the 4.45:1 it needs with the [contrast.x] exception");
  expect(exception(`fg = "color.on-accent-2.default"\nbg = "color.surface.default"\nmin = 4\nwhy = "y"`)).toContain("[contrast.x] color.on-accent-2.default on color.surface.default is not a pair the build checks; color.on-accent-2.default reads on color.accent-2.default");
  expect(exception(`fg = "color.surface.default"\nbg = "color.text.default"\nmin = 4\nwhy = "y"`)).toContain("[contrast.x] fg color.surface.default is not a role the build holds to a ratio");
  expect(exception(`${pair}\nmin = 4.5\nwhy = "y"`)).toContain("[contrast.x] min 4.5 is not below the 4.5:1 floor of color.on-accent-2.default, so it excepts nothing; remove it");
  expect(exception(`${pair}\nmin = 4.3`)).toContain("[contrast.x] needs why");
  expect(exception(`${pair}\nmin = 4.3\nwhy = "y"\nmode = "day"`)).toContain('[contrast.x] has an unknown key "mode" (expected fg, bg, min, why)');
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
    "app/node_modules/acme-kit/design/theme.toml": 'base = "./root.toml"\n\n[palette]\nteal = "#73daca"\n',
    "app/node_modules/acme-kit/design/root.toml": KIT,
    "app/theme.toml": `base = "acme-kit"\n\n${ROLES}`,
  });
  const { own } = dump(dir);
  expect(own.day["color.surface.default"]).toBe("#ffffff");
  const inputs = JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")).inputs.map((each: { path: string }) => each.path);
  expect(inputs).toEqual(expect.arrayContaining(["node_modules/acme-kit/design/theme.toml", "node_modules/acme-kit/design/root.toml"]));
});

test("a kit that is missing, unknown, starts from itself or moves the default mode fails, naming it", () => {
  expect(says({ "app/theme.toml": 'base = "../nowhere/theme.toml"\n' })).toContain("theme.toml: base names the kit ../nowhere/theme.toml, which is not there (../nowhere/theme.toml)");
  expect(says({ "app/theme.toml": 'base = "nothing-here"\n' })).toContain('base "nothing-here" is not one this project has (bases: neutral, fruit), nor a kit');
  expect(says({ "app/theme.toml": 'base = "../kit/theme.toml"\n', "kit/theme.toml": 'base = "../app/theme.toml"\n' })).toContain("starts from itself (theme.toml → ../kit/theme.toml → theme.toml)");
  expect(says({ "app/theme.toml": 'base = "../kit/theme.toml"\n\n[modes]\ndefault = "day"\n', "kit/theme.toml": KIT })).toContain('[modes] default = "day", but the kit ../kit/theme.toml describes the mode "night"');
  expect(says({ "app/theme.toml": 'base = "../kit/theme.toml"\n\n[modes.dusk.roles]\ncolor.text.default = "text"\n', "kit/theme.toml": KIT })).toContain('[modes.dusk] needs media');
  expect(says({ "app/theme.toml": 'base = "../kit/theme.toml"\n', "kit/theme.toml": '[palette]\nx = "red"\n' })).toContain("the kit ../kit/theme.toml: [palette] x must be a hex");
});

test("the css output can be left out, and an output that needs it then fails naming it", () => {
  const dir = project({ "app/theme.toml": "", "app/breacan.config.ts": CONFIG("{ breacan: { css: false } }") });
  expect(breacan(dir, "build").stderr).toBe("");
  expect(existsSync(join(dir, "src/styles/tokens.css"))).toBe(false);
  const web = project({
    "app/theme.toml": "",
    "app/breacan.config.ts": 'import { defineConfig } from "breacan";\nimport web from "breacan/web";\nexport default defineConfig({ addons: [web], options: { breacan: { css: false } } });\n',
  });
  expect(breacan(web, "build").stderr).toContain('output web asks for the output "css", which this project lacks');
});
