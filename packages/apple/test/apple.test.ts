// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The apple design system: the spec's components and screens drawn as iOS controls, built by the CLI from a fixture theme and
// parsed in happy-dom, the source each section carries from the spec's Apple row, and the blend over a theme with its own look.
import { afterAll, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Window } from "happy-dom";
import { SPEC } from "breacan/components";
import { contrast, srgb } from "breacan/color";
import { ROLES } from "breacan";
import { increasedContrast, pairProblems } from "../src/system.ts";
import { CSS } from "../src/render.ts";

const core = join(import.meta.dir, "../../core");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// A project on the apple addon: `theme` replaces theme.toml, `ios` is iOS's blend under platforms (theme when unset: no
// output runs on iOS, so the config names it to switch it on), and the rest is the apple addon's block in the config.
const project = (theme: string, { ios, ...options }: Record<string, string> = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-ios-"));
  dirs.push(dir);
  cpSync(join(import.meta.dir, "fixtures/apple"), dir, { recursive: true });
  writeFileSync(join(dir, "theme.toml"), theme);
  writeFileSync(join(dir, "breacan.config.ts"), `import apple from "@breacan/apple";\nimport { defineConfig } from "breacan";\n\nexport default defineConfig({ addons: [apple], options: { "@breacan/apple": ${JSON.stringify(options)} }, platforms: { ios: ${JSON.stringify(ios ?? "theme")} } });\n`);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  symlinkSync(join(import.meta.dir, ".."), join(dir, "node_modules/@breacan/apple"));
  return dir;
};
const breacan = (dir: string, verb: string) => {
  const done = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), verb], { cwd: dir });
  return { exitCode: done.exitCode, out: `${done.stdout}${done.stderr}` };
};
// The page as studio draws it: the core's own `render`, with the platforms and the renderer the core picks for iOS.
const DRAW = `import { loadProject, partsOf } from ${JSON.stringify(join(core, "src/project.ts"))};
import { commandContext } from ${JSON.stringify(join(core, "src/build.ts"))};
const project = await loadProject(process.cwd());
const { render, drawer } = commandContext(project, partsOf(project, "base").find((base) => base.name === "apple")!, []);
await Bun.write(Bun.stdout, JSON.stringify({ html: (await render("apple")).html, drawer: await drawer("ios") }));
`;
const drawn = (dir: string): { html: string; drawer: string } => {
  const done = Bun.spawnSync(["bun", "-e", DRAW], { cwd: dir });
  if (done.exitCode !== 0) throw new Error(`${done.stderr}`);
  return JSON.parse(done.stdout.toString());
};
const page = (dir: string) => drawn(dir).html;
const document = (html: string) => {
  const window = new Window();
  window.document.write(html);
  return window.document;
};
const varOf = (html: string, name: string, block = ":root {") => html.slice(html.indexOf(block)).match(new RegExp(`--${name}: ([^;]+);`))?.[1];

// A theme with a look of its own, on the tartan base: a warm surface, a rust tint and its own corner.
const BRAND = `name = "harbour"


[palette]
paper = "#fbf7f0"
rust = "#9c3a15"

[roles]
color.surface.default = "paper"
color.accent.default = "rust"
color.on-accent.default = "#ffffff"
corner.control = "2px"
`;
const built = (options: Record<string, string>) => {
  const dir = project(BRAND, options);
  const run = breacan(dir, "build");
  expect(run.exitCode, run.out).toBe(0);
  return { dir, html: page(dir), run };
};

const base = (() => {
  const dir = project('name = "ios"\nfoundation = "apple"\n');
  const run = breacan(dir, "build");
  return { dir, run, html: run.exitCode === 0 ? page(dir) : "" };
})();

test("the apple base builds with nothing under ports/apple, check passes, and the Apple renderer still draws iOS", () => {
  expect(base.run.exitCode, base.run.out).toBe(0);
  expect(base.run.out).not.toContain("ports/apple");
  expect(existsSync(join(base.dir, "ports/apple"))).toBe(false);
  const check = breacan(base.dir, "check");
  expect(check.exitCode, check.out).toBe(0);
  expect(drawn(base.dir).drawer).toBe("apple");
});

test("a theme on Apple has a \"From Apple HIG\" section in DESIGN.md, with Apple's reference in it", () => {
  const dir = project('name = "ios"\nfoundation = "apple"\n');
  symlinkSync(join(import.meta.dir, "../../design-md"), join(dir, "node_modules/@breacan/design-md"));
  writeFileSync(join(dir, "breacan.config.ts"), `import apple from "@breacan/apple";\nimport designMd from "@breacan/design-md";\nimport { defineConfig } from "breacan";\n\nexport default defineConfig({ addons: [apple, designMd] });\n`);
  const run = breacan(dir, "build");
  expect(run.exitCode, run.out).toBe(0);
  const written = readFileSync(join(dir, "DESIGN.md"), "utf8");
  const from = written.slice(written.indexOf("## From Apple HIG\n"), written.indexOf("\n## Colour use"));
  expect(from).toContain("### Type\n\nCheck SF Pro");
  expect(from).toContain("human-interface-guidelines/sheets");
});

test("a path option left from when Apple wrote a page fails, naming the line to remove", () => {
  const run = breacan(project(BRAND, { path: "ports/ios" }), "build");
  expect(run.exitCode).toBe(1);
  expect(run.out).toContain('@breacan/apple: the option "path" is gone; remove path: "ports/ios" from the "@breacan/apple" options: Apple is a design system, which writes no files');
});

test("Apple is a design system with no output: it writes no file, and iOS is on only where the config names it", () => {
  const dir = project(BRAND);
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")).outputs).toEqual([]);
  const check = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "check", "--json"], { cwd: dir });
  expect(JSON.parse(check.stdout.toString()).platforms).toEqual({ ios: { follows: "apple", blend: "theme" } });
  // Without the config naming it, no output runs on iOS, so iOS is off and studio draws no iOS page.
  writeFileSync(join(dir, "breacan.config.ts"), `import apple from "@breacan/apple";\nimport { defineConfig } from "breacan";\n\nexport default defineConfig({ addons: [apple] });\n`);
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(() => drawn(dir)).toThrow("none of them is on here");
});

test("the page draws every component and screen, each from the spec's Apple row", () => {
  const sections = [...document(base.html).querySelectorAll("section[data-component]")];
  expect(sections.map((each) => each.getAttribute("data-component"))).toEqual(Object.keys(SPEC.components));
  for (const section of sections) {
    const name = section.getAttribute("data-component")!;
    const status = SPEC.components[name]!.platforms.apple.status;
    expect(section.getAttribute("data-source"), name).toBe(status);
    expect(section.querySelectorAll(`[data-apple="${status}"]`).length, `${name} draws`).toBeGreaterThan(0);
  }
  expect([...document(base.html).querySelectorAll("[data-screen]")].map((each) => each.getAttribute("data-screen"))).toEqual(Object.keys(SPEC.screens));
});

test("each section carries Apple's control as data, under no description line", () => {
  const doc = document(base.html);
  const section = (name: string) => doc.querySelector(`#component-${name}`)!;
  for (const name of ["chip", "banner"]) expect(section(name).getAttribute("data-source-name"), name).toBeNull();
  expect(section("switch").getAttribute("data-source-name")).toBe("Toggle (switch style)");
  expect(section("tabs").getAttribute("data-source")).toBe("derived");
  expect(section("tabs").getAttribute("data-source-name")).toBe("Segmented control");
  const lacking = Object.entries(SPEC.components).filter(([, each]) => ["kept", "none"].includes(each.platforms.apple.status)).map(([name]) => name);
  expect(lacking).toEqual(["chip", "banner"]);
  expect(doc.querySelectorAll("section > h2 + p").length).toBe(0);
});

test("the real controls are real elements, and the page is a static specimen: no tab roles, aria-pressed, dead links or script", () => {
  const doc = document(base.html);
  expect(doc.querySelectorAll('input[role="switch"]').length).toBeGreaterThan(0);
  // Tabs are a static specimen of a segmented control: no tab roles and no tabindex, since the keyboard pattern is not built.
  expect(doc.querySelectorAll(".ios-tabs__tab").length).toBeGreaterThan(0);
  expect(doc.querySelectorAll('[role="tablist"], [role="tab"], [role="tabpanel"], [tabindex], [aria-pressed], a[href="#"], script').length).toBe(0);
  expect(doc.querySelectorAll("dialog[open] .ios-dialog__action").length).toBeGreaterThan(0);
  expect(doc.querySelectorAll('input[type="range"]').length).toBeGreaterThan(0);
  expect(doc.querySelectorAll("progress").length).toBeGreaterThan(0);
  // Each shared component shows in its default and its own states.
  expect([...doc.querySelectorAll('#component-switch [data-case]')].map((each) => each.getAttribute("data-case"))).toEqual(["default", "selected", "hover", "pressed", "focus", "disabled"]);
});

test("every variable the stylesheet reads is one the page defines, so no role is unresolved", () => {
  const defined = new Set([...base.html.slice(base.html.indexOf(":root {")).matchAll(/(--[\w-]+):/g)].map((match) => match[1]));
  const read = new Set([...CSS.matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]));
  expect([...read].filter((name) => !defined.has(name))).toEqual([]);
  expect(read.size).toBeGreaterThan(30);
});

test("the page is Apple's in the light and the dark mode, with each mode's variables", () => {
  expect(varOf(base.html, "color-surface-default")).toBe("#ffffff");
  expect(varOf(base.html, "color-surface-default", "[data-theme=\"dark\"] {")).toBe("#000000");
  expect(base.html).toContain("@media (prefers-color-scheme: dark)");
  expect(varOf(base.html, "color-accent-default")).toBe("#0088ff");
  expect(varOf(base.html, "color-accent-default", "[data-theme=\"dark\"] {")).toBe("#0091ff");
});

// The same theme in two modes: the base's set is named for each mode in the core's resolver document. The night mode
// states its own surface, tint and on-colour, since the theme's light ones cannot read there.
const TWO_MODES = `${BRAND}
[modes]
default = "day"
scheme = "light"

[modes.night]
media = "(prefers-color-scheme: dark)"
scheme = "dark"

[modes.night.palette]
paper = "#10151c"
rust = "#e8825a"

[modes.night.roles]
color.on-accent.default = "#000000"
`;
const twoModes = (options: Record<string, string>) => {
  const dir = project(TWO_MODES, options);
  const run = breacan(dir, "build");
  expect(run.exitCode, run.out).toBe(0);
  return page(dir);
};

test("in a two-mode theme the blend changes each mode's values, and lists them by mode", () => {
  const modes = (html: string, path: string) => [...html.matchAll(/data-changed="([^"]+)" data-mode="([^"]+)"/g)].filter((match) => match[1] === path).map((match) => match[2]).sort();
  const apple = twoModes({ ios: "apple" });
  // The theme set its surface, tint and control corner, and the blend takes Apple's over them in each mode.
  expect(modes(apple, "color.surface.default")).toEqual(["day", "night"]);
  expect(modes(apple, "color.accent.default")).toEqual(["day", "night"]);
  expect(modes(apple, "corner.control")).toEqual(["day", "night"]);
  expect(varOf(apple, "color-surface-raised")).toBe("#f2f2f7");
  expect(varOf(apple, "color-surface-raised", '[data-theme="night"] {')).toBe("#1c1c1e");
  expect(varOf(apple, "font-body", '[data-theme="night"] {')).toContain("SF Pro");
  expect([...twoModes({ ios: "theme" }).matchAll(/data-changed=/g)]).toEqual([]);
  const shape = twoModes({ ios: "theme, shape=apple" });
  expect(modes(shape, "corner.control")).toEqual(["day", "night"]);
  expect(modes(shape, "color.surface.default")).toEqual([]);
});

test("an old look, dial, keep or take fails and says what to write instead", () => {
  const fail = (options: Record<string, string>) => {
    const run = breacan(project(BRAND, options), "build");
    expect(run.exitCode).not.toBe(0);
    return run.out;
  };
  expect(fail({ look: "branded" })).toContain('the option "look" is gone; set iOS\'s blend instead, under platforms in breacan.config.ts: platforms: { ios: "branded" }, or run breacan blend ios branded');
  expect(fail({ dial: "native" })).toContain('the option "dial" is gone; set iOS\'s blend instead');
  expect(fail({ dial: "signature" })).toContain('"theme" for the old signature');
  expect(fail({ keep: "type" })).toContain('the option "keep" is gone; set iOS\'s blend instead, under platforms in breacan.config.ts, naming the part as theme');
  expect(fail({ take: "type" })).toContain('the option "take" is gone; set iOS\'s blend instead, under platforms in breacan.config.ts, naming the part as apple');
  expect(fail({ nope: "x" })).toContain("nope");
});

test("a theme whose own roles fail on the platform's family fails in the core, naming the platform", () => {
  const theme = 'name = "harbour"\n\n[modes]\ndefault = "night"\nscheme = "dark"\n\n[roles]\ncolor.text.accent = "#878787"\n';
  const run = breacan(project(theme, { ios: "tinted" }), "build");
  expect(run.exitCode).toBe(1);
  expect(run.out).toContain('the mode "night" of the system apple does not hold');
});

test("the surfaces and text the page draws meet the roles' contrast floors in every mode", () => {
  for (const [block, floor] of [[":root {", 4.5], ['[data-theme="dark"] {', 4.5]] as const) {
    const hex = (name: string) => varOf(base.html, name, block)!;
    for (const surface of ["default", "raised", "overlay", "sunken"]) {
      for (const text of ["default", "muted", "accent"]) expect(contrast(hex(`color-text-${text}`), hex(`color-surface-${surface}`)), `${text} on ${surface}`).toBeGreaterThanOrEqual(floor);
      expect(contrast(hex("color-text-subtle"), hex(`color-surface-${surface}`))).toBeGreaterThanOrEqual(3);
    }
    expect(contrast(hex("color-on-accent-default"), hex("color-accent-default"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hex("color-on-accent-muted"), hex("color-accent-muted"))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(hex("color-on-status-danger-default"), hex("color-status-danger-default"))).toBeGreaterThanOrEqual(4.5);
  }
});

test("Apple's check holds iOS only where its blend draws Apple's colours: iOS following another system has nothing to hold", () => {
  // Every role a contrast floor reads, black on black and each an alias, which keeps its value at increased contrast,
  // so every pair fails wherever it is held.
  const paths = [...new Set(ROLES.flatMap((role) => (role.contrast && !role.optional ? [role.path, ...role.contrast.on] : [])))];
  const context = (set: string) => ({
    theme: { contrast: [], pairs: [] },
    platforms: { ios: { blend: "theme", permutations: [{ mode: { name: "light", scheme: "light" }, tokens: paths.map((path) => ({ path, segments: path.split("."), type: "color", value: srgb("#000000"), alias: "palette.ink", set })) }] } },
  }) as never;
  expect(increasedContrast.run(context("tartan"))).toEqual([]);
  const held = increasedContrast.run(context("apple")) as { platform: string; at: string }[];
  expect(held.length).toBeGreaterThan(0);
  expect(held.every((each) => each.platform === "ios" && each.at === "floor")).toBe(true);
});

test("the recheck holds the theme's required pairs where the blend's tokens have both", () => {
  const colour = (path: string, hex: string) => ({ path, segments: path.split("."), type: "color", value: srgb(hex) }) as never;
  const tokens = [colour("palette.ink", "#777777"), colour("palette.page", "#ffffff")];
  const pairs = [{ fg: "palette.ink", bg: "palette.page", min: 4.5 }, { fg: "palette.none", bg: "palette.page", min: 4.5 }];
  expect(pairProblems(tokens, "light", "blend apple", pairs)).toEqual([{ message: "palette.ink reads 4.48:1 on palette.page, below the 4.5:1 that the required pair needs (mode light, blend apple)", token: "palette.ink", bg: "palette.page", mode: "light", rule: "pair" }]);
});

// The blend (docs/blend.md): BRAND's own rust tint and 2px control corner over Apple's base. A theme on tartan with a blue
// accent of its own, for the blend's colour part.
const BLUE = `name = "harbour"


[roles]
color.accent.default = "#1d4ed8"
color.on-accent.default = "#ffffff"
`;
const blended = (theme: string, blend: string) => {
  const dir = project(theme, { ios: blend });
  const run = breacan(dir, "build");
  expect(run.exitCode, run.out).toBe(0);
  return page(dir);
};

test("the blend takes each part it names from Apple, even where the theme set its own, and keeps the theme's in the rest", () => {
  // Apple's systemBlue (#0088ff in light, values.ts) and its control corner.
  const apple = blended(BRAND, "apple");
  expect(varOf(apple, "color-accent-default")).toBe("#0088ff");
  expect(varOf(apple, "corner-control")).not.toBe("2px");
  // Theme keeps the theme's tint and corner; Branded keeps them too and takes Apple's spacing.
  for (const blend of ["theme", "branded"]) {
    const html = blended(BRAND, blend);
    expect(varOf(html, "color-accent-default")).toBe("#9c3a15");
    expect(varOf(html, "corner-control")).toBe("2px");
  }
  // Only the parts it names: Apple's colour, the theme's corner.
  const colour = blended(BRAND, "theme, colour=apple");
  expect(varOf(colour, "color-accent-default")).toBe("#0088ff");
  expect(varOf(colour, "corner-control")).toBe("2px");
  // Each value the blend took from Apple is listed with its symbol.
  expect(colour).toMatch(/color\.accent\.default/);
});

test("a type part takes Apple's text styles whole, face included, though the theme set one field of a style", () => {
  const theme = `${BRAND}type.body.tracking = "0.02rem"\n`;
  const own = blended(theme, "theme");
  expect(varOf(own, "type-body-tracking")).toBe("0.02rem");
  const apple = blended(theme, "theme, type=apple");
  expect(varOf(apple, "type-body-tracking")).not.toBe("0.02rem");
  expect(varOf(apple, "font-body")).toContain("SF Pro");
  expect(varOf(apple, "type-body")).toContain("SF Pro");
});

test("a bad blend fails the build, naming the platform and what a blend can be", () => {
  const shape = 'a blend is one preset (apple, tinted, branded, theme), then each part that differs from it, once, such as "branded, colour=apple"';
  const out = (blend: string) => {
    const run = breacan(project(BRAND, { ios: blend }), "build");
    expect(run.exitCode).toBe(1);
    return run.out;
  };
  // The first blend is a preset; a bare list of parts is no blend.
  expect(out("colour, type")).toContain(`breacan.config.ts: platforms.ios: "colour, type" starts with "colour", which is not a preset; ${shape}`);
  expect(out("branded, tinted")).toContain(`breacan.config.ts: platforms.ios: "branded, tinted" has "tinted" after its preset; ${shape}`);
  expect(out("branded, colour=apple, colour=theme")).toContain(`breacan.config.ts: platforms.ios: "branded, colour=apple, colour=theme" sets colour twice; ${shape}`);
  // The old word for the theme's side fails and names the new one.
  expect(out("yours")).toContain('says yours, which is now theme: write "theme"');
  expect(out("branded, colour=yours")).toContain('which is now theme: write "branded, colour=theme"');
  expect(out("branded, colours=apple")).toContain('breacan.config.ts: platforms.ios: "colours=apple" is not a preset (apple, tinted, branded, theme) or a part set to apple or theme, such as colour=apple; the parts are colour, type, shape, spacing, motion, elevation, icons');
});

test("breacan blend sets iOS's colour to Apple from the CLI: the accent turns systemBlue, the config holds it, and check passes", () => {
  const dir = project(BLUE, { ios: "branded" });
  const blend = (...args: string[]) => {
    const done = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "blend", ...args], { cwd: dir });
    return { exitCode: done.exitCode, out: `${done.stdout}${done.stderr}` };
  };
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(varOf(page(dir), "color-accent-default")).toBe("#1d4ed8");
  const shown = blend("ios");
  expect(shown.exitCode, shown.out).toBe(0);
  expect(shown.out).toContain("ios  follows apple: branded");
  expect(shown.out).toMatch(/colour\s+theme/);
  const set = blend("ios", "colour=apple");
  expect(set.exitCode, set.out).toBe(0);
  expect(set.out).toContain('set ios to "branded, colour=apple" under platforms in breacan.config.ts');
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('platforms: { ios: "branded, colour=apple" }');
  expect(varOf(page(dir), "color-accent-default")).toBe("#0088ff");
  expect(breacan(dir, "check").exitCode).toBe(0);
  // A bad blend changes nothing.
  const before = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  const bad = blend("ios", "colour=material");
  expect(bad.exitCode).toBe(1);
  expect(bad.out).toContain('platforms.ios: "colour=material" is not a preset (apple, tinted, branded, theme) or a part set to apple or theme, such as colour=apple; the parts are colour, type, shape, spacing, motion, elevation, icons');
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(before);
  expect(blend().out).toContain("ios  follows apple: branded, colour=apple");
});

test("platforms: { ios: { follows: \"apple\", blend: \"tinted\" } } builds and breacan blend shows it; the old setting key and breacan look fail with the line to write", () => {
  const dir = project(BLUE);
  const config = (entry: string) => writeFileSync(join(dir, "breacan.config.ts"), `import apple from "@breacan/apple";\nimport { defineConfig } from "breacan";\n\nexport default defineConfig({ addons: [apple], platforms: { ios: ${entry} } });\n`);
  const run = (...args: string[]) => {
    const done = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
    return { exitCode: done.exitCode, stdout: `${done.stdout}`, stderr: `${done.stderr}` };
  };
  config('{ follows: "apple", blend: "tinted" }');
  const built = run("build");
  expect(built.exitCode, built.stderr).toBe(0);
  // Tinted keeps the theme's colour: the accent is the theme's blue, not Apple's.
  expect(varOf(page(dir), "color-accent-default")).toBe("#1d4ed8");
  expect(JSON.parse(run("check", "--json").stdout).platforms.ios).toEqual({ follows: "apple", blend: "tinted" });
  const shown = run("blend", "ios");
  expect(shown.exitCode, shown.stderr).toBe(0);
  expect(shown.stdout).toContain("ios  follows apple: tinted");
  expect(shown.stdout).toMatch(/colour\s+theme/);
  expect(shown.stdout).toMatch(/type\s+apple/);
  // The old key fails, naming the line to write, and the build writes nothing.
  const receipt = readFileSync(join(dir, "breacan.receipt.json"), "utf8");
  config('{ follows: "apple", setting: "tinted" }');
  const old = run("build");
  expect(old.exitCode).toBe(1);
  expect(old.stderr).toContain('breacan.config.ts: platforms.ios: the key "setting" is gone, renamed to blend; write ios: { follows: "apple", blend: "tinted" }');
  expect(readFileSync(join(dir, "breacan.receipt.json"), "utf8")).toBe(receipt);
  // The old command fails, naming the command to run, and changes nothing.
  config('{ follows: "apple", blend: "tinted" }');
  const before = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  const looked = run("look", "ios", "branded");
  expect(looked.exitCode).toBe(1);
  expect(looked.stderr).toBe('breacan: the command "look" is gone, renamed to blend; run breacan blend with the same arguments\n');
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(before);
});

test("a blend that breaks the theme's contrast rules fails the build, and breacan blend puts the config's bytes back", () => {
  // The theme requires its accent at 5:1 on the page; Apple's systemBlue reads about 3.6:1 there.
  const theme = `${BLUE}\n[[contrast.pairs]]\nfg = "color.accent.default"\nbg = "color.surface.default"\nmin = 5\nwhy = "the accent is link text"\n`;
  const dir = project(theme, { ios: "branded" });
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = readFileSync(join(dir, "breacan.config.ts"));
  const done = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "blend", "ios", "colour=apple"], { cwd: dir });
  const out = `${done.stdout}${done.stderr}`;
  expect(done.exitCode).toBe(1);
  expect(out).toContain('breacan.config.ts: platforms.ios: the blend "branded, colour=apple" does not hold');
  expect(out).toContain("color.accent.default");
  expect(readFileSync(join(dir, "breacan.config.ts")).equals(before)).toBe(true);
});

test("breacan blend refuses a breacan.config.ts that links outside the project, and writes nothing", () => {
  const dir = project(BLUE, { ios: "branded" });
  const outside = mkdtempSync(join(tmpdir(), "breacan-outside-"));
  dirs.push(outside);
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  writeFileSync(join(outside, "breacan.config.ts"), config);
  rmSync(join(dir, "breacan.config.ts"));
  symlinkSync(join(outside, "breacan.config.ts"), join(dir, "breacan.config.ts"));
  // The config resolves its imports from where it really is.
  symlinkSync(join(dir, "node_modules"), join(outside, "node_modules"));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const done = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "blend", "ios", "colour=apple"], { cwd: dir });
  expect(done.exitCode).toBe(1);
  expect(`${done.stdout}${done.stderr}`).toContain("blend: the config file breacan.config.ts leads outside the project");
  expect(readFileSync(join(outside, "breacan.config.ts"), "utf8")).toBe(config);
});

test("the language is its platform base's chain alone: a base the theme starts from that sets the accent does not reach Apple's colour", () => {
  const dir = project('name = "rusty"\nfoundation = "rust"\n', { ios: "apple" });
  writeFileSync(join(dir, "rust.ts"), `import { defineAddon, defineBase } from "breacan";\nexport default defineAddon({ name: "rust", parts: [defineBase({ name: "rust", base: "tartan", tokens: () => ({ tokens: { color: { accent: { default: { $type: "color", $value: "#9c3a15" } }, "on-accent": { default: { $type: "color", $value: "#ffffff" } } } } }) })] });\n`);
  writeFileSync(join(dir, "breacan.config.ts"), `import apple from "@breacan/apple";\nimport rust from "./rust.ts";\nimport { defineConfig } from "breacan";\n\nexport default defineConfig({ addons: [rust, apple], platforms: { ios: "apple" } });\n`);
  const run = breacan(dir, "build");
  expect(run.exitCode, run.out).toBe(0);
  expect(varOf(page(dir), "color-accent-default")).toBe("#0088ff");
  // Theme keeps the base's rust.
  writeFileSync(join(dir, "breacan.config.ts"), readFileSync(join(dir, "breacan.config.ts"), "utf8").replace('ios: "apple"', 'ios: "theme"'));
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(varOf(page(dir), "color-accent-default")).toBe("#9c3a15");
});

test("with no blend set, the Apple page draws the theme's: the theme's tint and corner, and nothing changed", () => {
  const { html } = built({});
  expect(varOf(html, "color-accent-default")).toBe("#9c3a15");
  expect(varOf(html, "corner-control")).toBe("2px");
  expect(html).toContain('data-blend-changes="0"');
});

test("a theme that reads on Apple's colours but not on their increased-contrast swatches fails the build before it writes anything, fails the check, and holds nothing with iOS off", () => {
  // Navy reads on systemBlue (#0088ff) and not on its increased-contrast swatch.
  const dir = project('name = "navy"\nfoundation = "apple"\n\n[roles]\ncolor.on-accent.default = "#001838"\n');
  const config = (platforms: string) => writeFileSync(join(dir, "breacan.config.ts"), `import apple from "@breacan/apple";\nimport web from "breacan/web";\nimport { defineConfig } from "breacan";\n\nexport default defineConfig({ addons: [web, apple], platforms: ${platforms} });\n`);
  config('{ ios: "theme" }');
  const run = breacan(dir, "build");
  expect(run.exitCode, run.out).toBe(1);
  expect(run.out).toContain("@breacan/apple/increased-contrast: color.on-accent.default reads");
  expect(run.out).toContain("at increased contrast");
  expect(run.out).toContain("Set the theme's roles to read on Apple's increased-contrast colours.");
  // The build stopped before the Web output wrote its stylesheet.
  expect(existsSync(join(dir, "src/styles/tokens.css"))).toBe(false);
  // With iOS off the check has nothing to hold, so the build writes; with iOS back on, breacan check fails on it.
  config("{ ios: false }");
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(existsSync(join(dir, "src/styles/tokens.css"))).toBe(true);
  config('{ ios: "theme" }');
  const check = breacan(dir, "check");
  expect(check.exitCode).toBe(1);
  expect(check.out).toContain("@breacan/apple/increased-contrast: color.on-accent.default reads");

});
