// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The ios output: the spec's components and screens drawn as iOS controls, built by the CLI from a fixture theme and
// parsed in happy-dom, the coverage marker each component gets from the spec's Apple row, and the dial's four levels
// over a theme with its own look.
import { afterAll, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Window } from "happy-dom";
import { SPEC } from "breacan/components";
import { contrast } from "breacan/color";
import { readDial } from "../src/output.ts";
import { CSS } from "../src/render.ts";

const core = join(import.meta.dir, "../../core");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// A project on the apple addon: `theme` replaces theme.toml and `options` is the ios output's block in the config.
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
  const sections = [...document(base.html).querySelectorAll("[data-component]")];
  expect(sections.map((each) => each.getAttribute("data-component"))).toEqual(Object.keys(SPEC.components));
  for (const section of sections) {
    const name = section.getAttribute("data-component")!;
    const status = SPEC.components[name]!.platforms.apple.status;
    expect(section.querySelector("[data-coverage]")?.getAttribute("data-coverage"), name).toBe(status);
    expect(section.querySelectorAll(`[data-apple="${status}"]`).length, `${name} draws`).toBeGreaterThan(0);
  }
  expect([...document(base.html).querySelectorAll("[data-screen]")].map((each) => each.getAttribute("data-screen"))).toEqual(Object.keys(SPEC.screens));
});

test("a component Apple lacks carries the no-native-control marker, and one it has names its control", () => {
  const doc = document(base.html);
  const marker = (name: string) => doc.querySelector(`#component-${name} .ios-native`)!.textContent!;
  for (const name of ["chip", "banner"]) expect(marker(name), name).toContain("No native control");
  expect(marker("switch")).toContain("Apple: Toggle (switch style)");
  expect(marker("tabs")).toContain("Derived from Apple's Segmented control");
  const lacking = Object.entries(SPEC.components).filter(([, each]) => ["kept", "none"].includes(each.platforms.apple.status)).map(([name]) => name);
  expect(lacking).toEqual(["chip", "banner"]);
  expect([...doc.querySelectorAll(".ios-native strong")].filter((each) => each.textContent!.includes("No native control")).length).toBe(lacking.length);
});

test("the real controls are real elements: a switch, a static segmented control, an alert, a range and a progress", () => {
  const doc = document(base.html);
  expect(doc.querySelectorAll('input[role="switch"]').length).toBeGreaterThan(0);
  // Tabs are a static specimen of a segmented control: no tab roles and no tabindex, since the keyboard pattern is not built.
  expect(doc.querySelectorAll(".ios-tabs__tab").length).toBeGreaterThan(0);
  expect(doc.querySelectorAll('[role="tablist"], [role="tab"], [role="tabpanel"], [tabindex]').length).toBe(0);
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

test("the dial: native takes Apple's foundations and keeps the theme's tint, tinted keeps colour, branded keeps type and shape, signature keeps all", () => {
  const at = (dial: string) => built({ dial }).html;
  const native = at("native");
  // Apple's white surface and SF Pro and 10 px control corner; the brand's rust tint.
  expect(varOf(native, "color-surface-default")).toBe("#ffffff");
  expect(varOf(native, "font-body")).toContain("SF Pro");
  expect(varOf(native, "corner-control")).toBe("10px");
  expect(varOf(native, "color-accent-default")).toBe("#9c3a15");
  const tinted = at("tinted");
  expect(varOf(tinted, "color-surface-default")).toBe("#fbf7f0");
  expect(varOf(tinted, "font-body")).toContain("SF Pro");
  expect(varOf(tinted, "corner-control")).toBe("10px");
  const branded = at("branded");
  expect(varOf(branded, "color-surface-default")).toBe("#fbf7f0");
  expect(varOf(branded, "font-body")).not.toContain("SF Pro");
  expect(varOf(branded, "corner-control")).toBe("2px");
  expect(varOf(branded, "size-touch")).toBe("44px");
  const signature = at("signature");
  expect(varOf(signature, "corner-control")).toBe("2px");
  expect(varOf(signature, "icon-set")).toBe("Lucide");
  expect(varOf(tinted, "icon-set")).toBe("SF Symbols");
  expect(signature).toContain("Dial signature: Apple's nothing");
});

test("keep and take move one foundation against the level", () => {
  expect(varOf(built({ dial: "native", keep: "shape" }).html, "corner-control")).toBe("2px");
  const taken = built({ dial: "signature", take: "type" }).html;
  expect(varOf(taken, "font-body")).toContain("SF Pro");
  expect(varOf(taken, "corner-control")).toBe("2px");
});

test("a bad dial, a misspelled foundation or one in both lists fails and names its option", () => {
  const fail = (options: Record<string, string>) => {
    const run = breacan(project(BRAND, options), "build");
    expect(run.exitCode).not.toBe(0);
    return run.out;
  };
  expect(fail({ dial: "native-ish" })).toContain("option dial must be one of native, tinted, branded, signature");
  expect(fail({ keep: "colours" })).toContain("option keep names colours, which is not a foundation");
  expect(fail({ keep: "type", take: "type" })).toContain("options keep and take both name type");
  expect(fail({ nope: "x" })).toContain("nope");
  expect(() => readDial("tinted", "", "bogus")).toThrow("option take names bogus");
});

test("a build refuses a tint that cannot read on Apple's surfaces, and names the pair, the mode and the dial", () => {
  // Gray text on white reads at 4.95:1, so the theme holds, but Apple's raised surface is #f2f2f7 and it reads below 4.5:1 there.
  const theme = `${BRAND}color.surface.raised = "#ffffff"\ncolor.surface.sunken = "#ffffff"\ncolor.text.accent = "#707070"\n`;
  const dir = project(theme, { dial: "native" });
  const run = breacan(dir, "build");
  expect(run.exitCode).toBe(1);
  expect(run.out).toMatch(/color\.text\.accent reads 4\.\d\d:1 on color\.surface\.raised, below 4\.5:1 \(mode default, dial native\)/);
  // Kept from the theme, the same tint holds.
  const kept = project(theme, { dial: "tinted" });
  expect(breacan(kept, "build").exitCode).toBe(0);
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
