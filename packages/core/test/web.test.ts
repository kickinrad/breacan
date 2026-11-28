// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The component spec and the web renderer: the spec names only core roles and keeps the role data's contrast pairs,
// and the web output's page, built from a fixture theme, shows every component and screen with every role resolved.
import { afterAll, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Window } from "happy-dom";
import { contrast } from "../src/color.mjs";
import { componentTokens, componentTree, problems, SPEC, TRANSPARENT, type Spec } from "../src/components.ts";
import { roleAt } from "../src/roles.ts";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, out: `${stdout}${stderr}` };
};
// The web fixture built once, as a project that ran `bun add breacan` and listed the web addon.
const built = (() => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-web-"));
  dirs.push(dir);
  cpSync(join(import.meta.dir, "fixtures/web"), dir, { recursive: true });
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  const run = breacan(dir, "build");
  return { dir, run };
})();
const html = () => readFileSync(join(built.dir, "ports/web/index.html"), "utf8");
const document = () => {
  const window = new Window();
  window.document.write(html());
  return window.document;
};

test("the spec has 15 components and 4 screens, and names only core roles of the right family", () => {
  expect(Object.keys(SPEC.components)).toHaveLength(15);
  expect(Object.keys(SPEC.screens)).toHaveLength(4);
  expect(problems(SPEC)).toEqual([]);
  for (const token of componentTokens()) expect(token.path).toMatch(/^comp\.[a-z-]+\.[a-z-]+\.[a-z-]+$/);
});

test("a spec with a bad role, family, property or screen fails, naming each", () => {
  const bad: Spec = {
    components: {
      button: { job: "", example: {}, interactive: "knob", parts: { root: { background: "color.surfce.default", corner: "space.md", width: "size.touch" } } },
    },
    screens: { one: { job: "", layout: { stack: [{ component: "slider" }, { component: "button", variant: "ghost" }] } } },
  };
  expect(problems(bad)).toEqual([
    "button: interactive names no part: knob",
    "comp.button.root.background: color.surfce.default is no core role",
    "comp.button.root.corner: space.md is a dimension, not a corner",
    "comp.button.root.width: unknown property width",
    "screen one: no component slider",
    "screen one: button has no variant ghost",
  ]);
});

test("the component tokens are a DTCG tree of role aliases", () => {
  const tree = componentTree() as any;
  expect(tree.comp.button.root.background).toEqual({ $type: "color", $value: "{color.accent.default}" });
  expect(tree.comp["button-outlined"].root["border-color"].$value).toBe("{color.border.strong}");
  expect(tree.comp.checkbox.indicator["checked-background"].$value).toBe("{color.accent.default}");
  expect(tree.comp["icon-button"].root.background.$value.alpha).toBe(0);
});

// Each part's colours, after a variant's or a state's overrides, as the renderer draws them.
const drawn = () => Object.entries(SPEC.components).flatMap(([name, component]) => {
  const overrides = { default: {}, ...component.variants, ...component.when };
  return Object.entries(overrides).flatMap(([over, parts]) => Object.entries(component.parts).map(([part, props]) =>
    ({ at: `${name} ${over} ${part}`, ...props, ...(parts as Record<string, Record<string, string>>)[part] })));
});

test("every colour a part draws text with keeps the role data's contrast pairs", () => {
  const broken: string[] = [];
  for (const { at, background, color } of drawn()) {
    if (!color) continue;
    const pair = roleAt(color)?.contrast;
    if (!pair) broken.push(`${at}: ${color} has no contrast pair`);
    else if (background && background !== TRANSPARENT && !pair.on.includes(background)) broken.push(`${at}: ${color} does not read on ${background}`);
  }
  expect(broken).toEqual([]);
});

test("the web output builds, checks and draws every component and screen", () => {
  expect(built.run.out).toContain("wrote ports/web/index.html");
  expect(built.run.out).toContain("wrote ports/web/components.css");
  expect(built.run.exitCode).toBe(0);
  expect(breacan(built.dir, "check").exitCode).toBe(0);
  const page = document();
  const shown = [...page.querySelectorAll("[data-component]")].map((section) => section.getAttribute("data-component"));
  expect(shown).toEqual(Object.keys(SPEC.components));
  for (const name of Object.keys(SPEC.components)) expect(page.querySelector(`[data-component="${name}"] .bc-${name}`)).not.toBeNull();
  const screens = [...page.querySelectorAll("[data-screen]")].map((section) => section.getAttribute("data-screen"));
  expect(screens).toEqual(Object.keys(SPEC.screens));
  for (const screen of page.querySelectorAll("[data-screen] .bc-stage")) expect(screen.querySelector("[class^='bc-'], [class*=' bc-']")).not.toBeNull();
});

test("every interactive component shows each interaction state and its own states", () => {
  const page = document();
  for (const [name, component] of Object.entries(SPEC.components)) {
    const cases = [...page.querySelectorAll(`[data-component="${name}"] [data-case]`)].map((each) => each.getAttribute("data-case"));
    const want = ["default", ...Object.keys(component.variants ?? {}), ...Object.keys(component.when ?? {}), ...(component.interactive ? ["hover", "pressed", "focus", "disabled"] : [])];
    expect(cases).toEqual(want);
  }
});

test("no role or component token in the page is left unresolved", () => {
  const css = [...document().querySelectorAll("style")].map((style) => style.textContent).join("\n");
  const defined = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1]));
  // A var() with a fallback, such as the slider's inline --value, may be unset.
  const used = new Set([...css.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((match) => match[1]));
  expect([...used].filter((name) => !defined.has(name))).toEqual([]);
  for (const token of componentTokens()) expect(defined.has(`--${token.path.replaceAll(".", "-")}`)).toBe(true);
});

test("every control has a name and every id is unique", () => {
  const page = document();
  const unnamed: string[] = [];
  for (const control of page.querySelectorAll("input, select, progress")) {
    const id = control.getAttribute("id");
    const named = control.closest("label") || (id && page.querySelector(`label[for="${id}"]`)) || control.getAttribute("aria-label");
    if (!named) unnamed.push(control.outerHTML.slice(0, 80));
  }
  for (const button of page.querySelectorAll("button")) if (!button.textContent?.trim() && !button.getAttribute("aria-label")) unnamed.push(button.outerHTML.slice(0, 80));
  expect(unnamed).toEqual([]);
  const ids = [...page.querySelectorAll("[id]")].map((each) => each.getAttribute("id"));
  expect(ids.length).toBe(new Set(ids).size);
});

test("the fixture's resolved colours meet each pair's ratio", () => {
  const tokens = readFileSync(join(built.dir, "styles/tokens.css"), "utf8");
  const hex = (role: string) => tokens.match(new RegExp(`--${role.replaceAll(".", "-")}: (#[0-9a-f]{6});`))?.[1];
  const low: string[] = [];
  for (const { at, background, color } of drawn()) {
    if (!color || !background || background === TRANSPARENT) continue;
    const [fg, bg] = [hex(color), hex(background)];
    const ratio = roleAt(color)!.contrast!.ratio;
    if (fg && bg && contrast(fg, bg) < ratio) low.push(`${at}: ${color} on ${background} is ${contrast(fg, bg).toFixed(2)}`);
  }
  expect(low).toEqual([]);
});
