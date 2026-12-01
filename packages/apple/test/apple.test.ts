// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The apple output: the spec's components and screens drawn as iOS controls, built by the CLI from a fixture theme and
// parsed in happy-dom, the source each section carries from the spec's Apple row, and the dial's four levels
// over a theme with its own look.
import { afterAll, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Window } from "happy-dom";
import { SPEC } from "breacan/components";
import { contrast, srgb } from "breacan/color";
import { pairProblems, readDial } from "../src/output.ts";
import { CSS } from "../src/render.ts";

const core = join(import.meta.dir, "../../core");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// A project on the apple addon: `theme` replaces theme.toml and `options` is the apple output's block in the config.
const project = (theme: string, options: Record<string, string> = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-ios-"));
  dirs.push(dir);
  cpSync(join(import.meta.dir, "fixtures/apple"), dir, { recursive: true });
  writeFileSync(join(dir, "theme.toml"), theme);
  writeFileSync(join(dir, "breacan.config.ts"), `import apple from "@breacan/apple";\nimport { defineConfig } from "breacan";\n\nexport default defineConfig({ addons: [apple], options: { "@breacan/apple": ${JSON.stringify(options)} } });\n`);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  symlinkSync(join(import.meta.dir, ".."), join(dir, "node_modules/@breacan/apple"));
  return dir;
};
const breacan = (dir: string, verb: string) => {
  const done = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), verb], { cwd: dir });
  return { exitCode: done.exitCode, out: `${done.stdout}${done.stderr}` };
};
const page = (dir: string) => readFileSync(join(dir, "ports/apple/index.html"), "utf8");
const document = (html: string) => {
  const window = new Window();
  window.document.write(html);
  return window.document;
};
const varOf = (html: string, name: string, block = ":root {") => html.slice(html.indexOf(block)).match(new RegExp(`--${name}: ([^;]+);`))?.[1];

// A theme with a look of its own, on the neutral base: a warm surface, a rust tint and its own corner.
const BRAND = `name = "harbour"
base = "neutral"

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
  const dir = project('name = "ios"\nbase = "apple"\n');
  const run = breacan(dir, "build");
  return { dir, run, html: run.exitCode === 0 ? page(dir) : "" };
})();

test("the apple base builds, writes the page, and check passes", () => {
  expect(base.run.exitCode, base.run.out).toBe(0);
  expect(base.run.out).toContain("ports/apple/index.html");
  expect(breacan(base.dir, "check").exitCode).toBe(0);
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

test("the dial replaces only what the base chain gave: the theme's own values stay, and each replacement is listed", () => {
  const at = (dial: string) => built({ dial }).html;
  const native = at("native");
  // The theme set its surface, tint and control corner, so they stay. The base chain gave the rest: Apple's raised surface, SF Pro, a 12 px container.
  expect(varOf(native, "color-surface-default")).toBe("#fbf7f0");
  expect(varOf(native, "color-accent-default")).toBe("#9c3a15");
  expect(varOf(native, "corner-control")).toBe("2px");
  expect(varOf(native, "color-surface-raised")).toBe("#f2f2f7");
  expect(varOf(native, "font-body")).toContain("SF Pro");
  expect(varOf(native, "corner-container")).toBe("12px");
  const listed = (html: string) => [...html.matchAll(/data-changed="([^"]+)" data-mode="([^"]+)"/g)].map((match) => match[1]);
  expect(listed(native)).toContain("color.surface.raised");
  expect(listed(native)).toContain("corner.container");
  expect(listed(native)).not.toContain("color.surface.default");
  expect(listed(native)).not.toContain("corner.control");
  expect(listed(native)).not.toContain("color.accent.default");
  expect(native).toContain("<code>Color(.secondarySystemBackground)</code>");
  const tinted = at("tinted");
  expect(varOf(tinted, "color-surface-raised")).toBe("#f6f8fa");
  expect(varOf(tinted, "font-body")).toContain("SF Pro");
  expect(varOf(tinted, "corner-container")).toBe("12px");
  expect(listed(tinted)).not.toContain("color.surface.raised");
  const branded = at("branded");
  expect(varOf(branded, "font-body")).not.toContain("SF Pro");
  expect(varOf(branded, "corner-container")).toBe("8px");
  expect(varOf(branded, "size-touch")).toBe("44px");
  const signature = at("signature");
  expect(varOf(signature, "icon-set")).toBe("Lucide");
  expect(varOf(tinted, "icon-set")).toBe("SF Symbols");
  expect(listed(signature)).toEqual([]);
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

test("in a two-mode theme the dial changes each mode's values at every level, and lists them by mode", () => {
  const modes = (html: string, path: string) => [...html.matchAll(/data-changed="([^"]+)" data-mode="([^"]+)"/g)].filter((match) => match[1] === path).map((match) => match[2]).sort();
  const native = twoModes({ dial: "native" });
  expect(modes(native, "color.surface.raised")).toEqual(["day", "night"]);
  expect(modes(native, "corner.container")).toEqual(["day", "night"]);
  expect(modes(native, "color.surface.default")).toEqual([]);
  expect(varOf(native, "color-surface-raised")).toBe("#f2f2f7");
  expect(varOf(native, "color-surface-raised", '[data-theme="night"] {')).toBe("#1c1c1e");
  expect(varOf(native, "font-body", '[data-theme="night"] {')).toContain("SF Pro");
  const tinted = twoModes({ dial: "tinted" });
  expect(modes(tinted, "color.surface.raised")).toEqual([]);
  expect(modes(tinted, "corner.container")).toEqual(["day", "night"]);
  expect(varOf(tinted, "color-surface-raised", '[data-theme="night"] {')).not.toBe("#1c1c1e");
  const branded = twoModes({ dial: "branded" });
  expect(modes(branded, "corner.container")).toEqual([]);
  expect(modes(branded, "size.touch")).toEqual([]);
  expect(modes(branded, "motion.duration.short")).toEqual([]);
  const signature = twoModes({ dial: "signature" });
  expect([...signature.matchAll(/data-changed=/g)]).toEqual([]);
  // Taking a foundation at signature changes both modes.
  expect(modes(twoModes({ dial: "signature", take: "shape" }), "corner.container")).toEqual(["day", "night"]);
});

test("keep and take move one foundation against the level", () => {
  expect(varOf(built({ dial: "native", keep: "shape" }).html, "corner-container")).toBe("8px");
  const taken = built({ dial: "signature", take: "type" }).html;
  expect(varOf(taken, "font-body")).toContain("SF Pro");
  expect(varOf(taken, "corner-container")).toBe("8px");
});

test("a bad dial, a misspelled part or one in both lists fails and names its option", () => {
  const fail = (options: Record<string, string>) => {
    const run = breacan(project(BRAND, options), "build");
    expect(run.exitCode).not.toBe(0);
    return run.out;
  };
  expect(fail({ dial: "native-ish" })).toContain('the option dial is "native-ish"; it can be native, tinted, branded, signature');
  expect(fail({ dial: "native", keep: "colours" })).toContain("the option keep names colours, which is not a part of the look; the parts are colour, type, shape, spacing, motion, elevation, icons");
  expect(fail({ keep: "type" })).toContain("the options keep and take move the dial's parts, and the dial is unset; set look instead");
  expect(fail({ dial: "native", keep: "type", take: "type" })).toContain("the options keep and take both name type; name each part in one of them");
  expect(fail({ nope: "x" })).toContain("nope");
  expect(() => readDial("tinted", "", "bogus")).toThrow("the option take names bogus");
});

test("a build refuses a theme tint that cannot read on the Apple surfaces the dial brings in, and names the pair, the mode and the dial", () => {
  // In the dark scheme a gray accent reads 4.51:1 on the neutral surfaces, so the theme holds. Its accent text follows the accent
  // and stays the theme's, and the dial's Apple surfaces are lighter, so it reads 3.88:1 on them.
  const theme = 'name = "harbour"\nbase = "neutral"\n\n[modes]\ndefault = "night"\nscheme = "dark"\n\n[roles]\ncolor.accent.default = "#878787"\n';
  const run = breacan(project(theme, { dial: "native" }), "build");
  expect(run.exitCode).toBe(1);
  expect(run.out).toMatch(/color\.text\.accent reads 3\.\d\d:1 on color\.surface\.(raised|overlay), below 4\.5:1 \(mode night, dial native\)/);
  // Kept from the theme, the same accent holds.
  expect(breacan(project(theme, { dial: "tinted" }), "build").exitCode).toBe(0);
});

test("a theme whose own roles fail on the platform's family fails in the core, naming the platform", () => {
  const theme = 'name = "harbour"\nbase = "neutral"\n\n[modes]\ndefault = "night"\nscheme = "dark"\n\n[roles]\ncolor.text.accent = "#878787"\n';
  const run = breacan(project(theme, { dial: "tinted" }), "build");
  expect(run.exitCode).toBe(1);
  expect(run.out).toContain('the mode "night" of the platform apple does not hold');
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

test("the dial's recheck holds the theme's required pairs where the dialled tokens have both", () => {
  const colour = (path: string, hex: string) => ({ path, segments: path.split("."), type: "color", value: srgb(hex) }) as never;
  const tokens = [colour("palette.ink", "#777777"), colour("palette.page", "#ffffff")];
  const pairs = [{ fg: "palette.ink", bg: "palette.page", min: 4.5 }, { fg: "palette.none", bg: "palette.page", min: 4.5 }];
  expect(pairProblems(tokens, "light", "dial native", pairs)).toEqual(["palette.ink reads 4.48:1 on palette.page, below the 4.5:1 that [[contrast.pairs]] requires (mode light, dial native)"]);
});

// The Look (docs/look.md): BRAND's own rust tint and 2px control corner over Apple's base. A theme on neutral with a blue
// accent of its own, for the Look's colour part.
const BLUE = `name = "harbour"
base = "neutral"

[roles]
color.accent.default = "#1d4ed8"
color.on-accent.default = "#ffffff"
`;
const looked = (theme: string, look: string) => {
  const dir = project(theme, { look });
  const run = breacan(dir, "build");
  expect(run.exitCode, run.out).toBe(0);
  return page(dir);
};

test("the Look takes each part it names from Apple, even where the theme set its own, and keeps yours in the rest", () => {
  // Apple's systemBlue (#0088ff in light, values.ts) and its control corner.
  const apple = looked(BRAND, "apple");
  expect(varOf(apple, "color-accent-default")).toBe("#0088ff");
  expect(varOf(apple, "corner-control")).not.toBe("2px");
  // Yours keeps the theme's tint and corner; Branded keeps them too and takes Apple's spacing.
  for (const look of ["yours", "branded"]) {
    const html = looked(BRAND, look);
    expect(varOf(html, "color-accent-default")).toBe("#9c3a15");
    expect(varOf(html, "corner-control")).toBe("2px");
  }
  // Only the parts it names: Apple's colour, the theme's corner.
  const colour = looked(BRAND, "yours, colour=apple");
  expect(varOf(colour, "color-accent-default")).toBe("#0088ff");
  expect(varOf(colour, "corner-control")).toBe("2px");
  // Each value the Look took from Apple is listed with its symbol.
  expect(colour).toMatch(/color\.accent\.default/);
});

test("a type part takes Apple's text styles whole, face included, though the theme set one field of a style", () => {
  const theme = `${BRAND}type.body.tracking = "0.02rem"\n`;
  const yours = looked(theme, "yours");
  expect(varOf(yours, "type-body-tracking")).toBe("0.02rem");
  const apple = looked(theme, "yours, type=apple");
  expect(varOf(apple, "type-body-tracking")).not.toBe("0.02rem");
  expect(varOf(apple, "font-body")).toContain("SF Pro");
  expect(varOf(apple, "type-body")).toContain("SF Pro");
});

test("a bad Look fails the build, naming the output, the option and what a Look can be", () => {
  const shape = 'a Look is one preset (apple, tinted, branded, yours), then each part that differs from it, once, such as "branded, colour=apple"';
  const out = (look: string) => {
    const run = breacan(project(BRAND, { look }), "build");
    expect(run.exitCode).toBe(1);
    return run.out;
  };
  // The first setting is a preset; a bare list of parts is no Look.
  expect(out("colour, type")).toContain(`output apple, option look: "colour, type" starts with "colour", which is not a preset; ${shape}`);
  expect(out("branded, tinted")).toContain(`output apple, option look: "branded, tinted" has "tinted" after its preset; ${shape}`);
  expect(out("branded, colour=apple, colour=yours")).toContain(`output apple, option look: "branded, colour=apple, colour=yours" sets colour twice; ${shape}`);
  expect(out("branded, colours=apple")).toContain('output apple, option look: "colours=apple" is not a preset (apple, tinted, branded, yours) or a part set to apple or yours, such as colour=apple; the parts are colour, type, shape, spacing, motion, elevation, icons');
});

test("breacan look sets the iOS Look's colour to Apple from the CLI: the accent turns systemBlue, the config holds it, and check passes", () => {
  const dir = project(BLUE, { look: "branded" });
  const look = (...args: string[]) => {
    const done = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "look", ...args], { cwd: dir });
    return { exitCode: done.exitCode, out: `${done.stdout}${done.stderr}` };
  };
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(varOf(page(dir), "color-accent-default")).toBe("#1d4ed8");
  const shown = look("apple");
  expect(shown.exitCode, shown.out).toBe(0);
  expect(shown.out).toContain("apple  look (apple): branded");
  expect(shown.out).toMatch(/colour\s+yours/);
  const set = look("apple", "colour=apple");
  expect(set.exitCode, set.out).toBe(0);
  expect(set.out).toContain('set look of @breacan/apple to "branded, colour=apple" in breacan.config.ts');
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('"look":"branded, colour=apple"');
  expect(varOf(page(dir), "color-accent-default")).toBe("#0088ff");
  expect(breacan(dir, "check").exitCode).toBe(0);
  // A bad setting changes nothing.
  const before = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  const bad = look("apple", "colour=material");
  expect(bad.exitCode).toBe(1);
  expect(bad.out).toContain('look: "colour=material" is not a preset (apple, tinted, branded, yours) or a part set to apple or yours, such as colour=apple; the parts are colour, type, shape, spacing, motion, elevation, icons');
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(before);
  expect(look().out).toContain("apple  look (apple): branded, colour=apple");
});

test("a Look that breaks the theme's contrast rules fails the build, and breacan look puts the config's bytes back", () => {
  // The theme requires its accent at 5:1 on the page; Apple's systemBlue reads about 3.6:1 there.
  const theme = `${BLUE}\n[[contrast.pairs]]\nfg = "color.accent.default"\nbg = "color.surface.default"\nmin = 5\nwhy = "the accent is link text"\n`;
  const dir = project(theme, { look: "branded" });
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = readFileSync(join(dir, "breacan.config.ts"));
  const done = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "look", "apple", "colour=apple"], { cwd: dir });
  const out = `${done.stdout}${done.stderr}`;
  expect(done.exitCode).toBe(1);
  expect(out).toContain('output apple: the Look "branded, colour=apple" (option look) does not hold');
  expect(out).toContain("color.accent.default");
  expect(readFileSync(join(dir, "breacan.config.ts")).equals(before)).toBe(true);
});

test("breacan look refuses a breacan.config.ts that links outside the project, and writes nothing", () => {
  const dir = project(BLUE, { look: "branded" });
  const outside = mkdtempSync(join(tmpdir(), "breacan-outside-"));
  dirs.push(outside);
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  writeFileSync(join(outside, "breacan.config.ts"), config);
  rmSync(join(dir, "breacan.config.ts"));
  symlinkSync(join(outside, "breacan.config.ts"), join(dir, "breacan.config.ts"));
  // The config resolves its imports from where it really is.
  symlinkSync(join(dir, "node_modules"), join(outside, "node_modules"));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const done = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "look", "apple", "colour=apple"], { cwd: dir });
  expect(done.exitCode).toBe(1);
  expect(`${done.stdout}${done.stderr}`).toContain("look: the config file breacan.config.ts leads outside the project");
  expect(readFileSync(join(outside, "breacan.config.ts"), "utf8")).toBe(config);
});

test("the language is its platform base's chain alone: a base the theme starts from that sets the accent does not reach Apple's colour", () => {
  const dir = project('name = "rusty"\nbase = "rust"\n', { look: "apple" });
  writeFileSync(join(dir, "rust.ts"), `import { defineAddon, defineBase } from "breacan";\nexport default defineAddon({ name: "rust", parts: [defineBase({ name: "rust", base: "neutral", tokens: () => ({ tokens: { color: { accent: { default: { $type: "color", $value: "#9c3a15" } }, "on-accent": { default: { $type: "color", $value: "#ffffff" } } } } }) })] });\n`);
  writeFileSync(join(dir, "breacan.config.ts"), `import apple from "@breacan/apple";\nimport rust from "./rust.ts";\nimport { defineConfig } from "breacan";\n\nexport default defineConfig({ addons: [rust, apple], options: { "@breacan/apple": { look: "apple" } } });\n`);
  const run = breacan(dir, "build");
  expect(run.exitCode, run.out).toBe(0);
  expect(varOf(page(dir), "color-accent-default")).toBe("#0088ff");
  // Yours keeps the base's rust.
  writeFileSync(join(dir, "breacan.config.ts"), readFileSync(join(dir, "breacan.config.ts"), "utf8").replace('look: "apple"', 'look: "yours"'));
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(varOf(page(dir), "color-accent-default")).toBe("#9c3a15");
});

test("an output with two Looks for one platform fails when the project loads, naming both options", () => {
  const dir = project(BLUE);
  writeFileSync(join(dir, "twice.ts"), `import { defineAddon, defineOutput } from "breacan";\nexport default defineAddon({ name: "twice", parts: [defineOutput({ name: "twice", platform: "apple", options: { a: { type: "string", default: "yours" }, b: { type: "string", default: "yours" } }, looks: { a: "apple", b: "apple" }, write: () => [] })] });\n`);
  writeFileSync(join(dir, "breacan.config.ts"), `import apple from "@breacan/apple";\nimport twice from "./twice.ts";\nimport { defineConfig } from "breacan";\n\nexport default defineConfig({ addons: [apple, twice] });\n`);
  const run = breacan(dir, "build");
  expect(run.exitCode).toBe(1);
  expect(run.out).toContain('twice: the output "twice" has two Looks for the platform apple, "a" and "b"; give it one');
});

test("with neither look nor dial set, the Apple page draws yours: the theme's tint and corner, and nothing changed", () => {
  const { html } = built({});
  expect(varOf(html, "color-accent-default")).toBe("#9c3a15");
  expect(varOf(html, "corner-control")).toBe("2px");
  expect(html).toContain('data-dial-changes="0"');
});
