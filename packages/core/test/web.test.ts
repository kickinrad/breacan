// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The component spec and the web renderer: the spec's grammar and checks, its platform coverage, the contrast of
// every colour pair it draws, theme.toml's [components], and the web output's page, built by the CLI from a fixture
// theme and parsed in happy-dom.
import { afterAll, expect, test } from "bun:test";
import { appendFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Window } from "happy-dom";
import { contrast } from "../src/color.mjs";
import { axes, combos, componentTokens, componentTree, PLATFORMS, problems, SPEC, STATES, TRANSPARENT, type ComponentSpec, type Parts, type Spec } from "../src/components.ts";
import { defineBase, type BasePart } from "../src/addon.ts";
import { builtins } from "../src/builtins.ts";
import { roleAt } from "../src/roles.ts";
import { apply, compile, loadBases, type Theme } from "../src/theme.ts";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, out: `${stdout}${stderr}` };
};
// A copy of the web fixture, as a project that ran `bun add breacan` and listed the web addon; `theme` is appended to
// its theme.toml.
const project = (theme = "") => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-web-"));
  dirs.push(dir);
  cpSync(join(import.meta.dir, "fixtures/web"), dir, { recursive: true });
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  if (theme) appendFileSync(join(dir, "theme.toml"), `\n${theme}\n`);
  return dir;
};
const built = (() => {
  const dir = project();
  return { dir, run: breacan(dir, "build") };
})();
const read = (dir: string, path: string) => readFileSync(join(dir, path), "utf8");
const document = () => {
  const window = new Window();
  window.document.write(read(built.dir, "ports/web/index.html"));
  return window.document;
};
const css = (dir: string) => read(dir, "ports/web/components.css");
const varOf = (text: string, name: string) => text.match(new RegExp(`--${name}: ([^;]+);`))?.[1];

test("the spec has 15 components and 4 screens, each token path in the grammar", () => {
  expect(Object.keys(SPEC.components)).toEqual(["button", "icon-button", "text-field", "select", "checkbox", "radio", "switch", "slider", "chip", "tabs", "card", "list-item", "dialog", "banner", "progress"]);
  expect(Object.keys(SPEC.screens)).toEqual(["sign-in", "settings", "list-detail", "dashboard"]);
  expect(problems(SPEC)).toEqual([]);
  for (const token of componentTokens()) {
    const component = SPEC.components[token.component]!;
    expect(token.path).toBe(["comp", token.component, ...axes(component).map((axis) => token.combo[axis.name]), token.part, ...token.states, token.property].join("."));
  }
});

test("a spec with a clashing name, a bad role, prop, override or node fails, naming each", () => {
  const bad = {
    components: {
      knob: {
        job: "", interactive: "dial",
        props: { look: { type: "enum", values: ["plain", "loud"], axis: true }, label: { type: "string", required: true } },
        parts: { root: { background: "color.surfce.default", corner: "space.md", width: "size.touch", wobble: "1px" }, selected: { color: "1px" } },
        variants: [{ when: { look: "quiet" }, parts: { root: { color: "color.text.default" } } }],
        states: { "disabled.selected": { root: { background: "color.fill.default" } } },
        example: { label: 3 },
        platforms: { material: { status: "published" } },
      },
    },
    screens: {
      one: { job: "", layout: { stack: [
        { component: "slider" },
        { component: "knob", label: "x", look: "loud", colour: "red" },
        { "radio-group": "Pick", value: "c", children: [{ component: "knob", label: "a" }] },
      ] } },
    },
  } as unknown as Spec;
  expect(problems(bad)).toEqual(expect.arrayContaining([
    "the name selected is both a state and a part",
    "knob: interactive names no part: dial",
    "knob.root: color.surfce.default is no core role",
    "knob.root: space.md is a dimension, not a corner",
    "knob.root: unknown property wobble",
    "knob.selected: color takes a role, not a length",
    "knob quiet: look has no value quiet",
    "knob quiet: root.color is not one the part sets",
    "screen one radio-group Pick: no radio has the value c",
    "knob disabled.selected: states are selected, invalid, hover, pressed, focus, disabled, in that order",
    "knob: platforms.material cites the platform's page",
    "knob: platforms.apple needs a status (published, derived, kept, none)",
    "knob example: label must be a string",
    "screen one: no component slider",
    "screen one knob: unknown prop colour (props: look, label)",
    "screen one radio-group Pick: each child is a radio with a value",
  ]));
});

test("the component tokens are a full matrix, each variant aliasing the token it follows", () => {
  const tree = componentTree() as any;
  const button = tree.comp.button;
  expect(button.filled.neutral.root.background).toEqual({ $type: "color", $value: "{color.accent.default}" });
  expect(button.outlined.neutral.root.corner.$value).toBe("{comp.button.filled.neutral.root.corner}");
  expect(button.outlined.danger.root.color.$value).toBe("{color.text.danger}");
  expect(button.outlined.danger.root.background.$value).toBe("{comp.button.outlined.neutral.root.background}");
  expect(button.tonal.danger.root["padding-inline"].$value).toBe("{comp.button.filled.neutral.root.padding-inline}");
  expect(button.filled.neutral.root.height.$value).toEqual({ value: 40, unit: "px" });
  expect(tree.comp.switch.thumb.selected.size.$value).toEqual({ value: 24, unit: "px" });
  expect(tree.comp["icon-button"].standard.root.background.$value.alpha).toBe(0);
  // Every combination has every property its part sets.
  const paths = new Set(componentTokens().map((token) => token.path));
  for (const combo of combos(SPEC.components.button!)) for (const property of Object.keys(SPEC.components.button!.parts.root!)) {
    expect(paths.has(`comp.button.${combo.emphasis}.${combo.tone}.root.${property}`)).toBe(true);
  }
});

test("every component maps to Material and Apple, with a cite or a note", () => {
  const share = (platform: string) => {
    const rows = Object.values(SPEC.components).map((component) => component.platforms[platform as "material"]);
    expect(rows.every((row) => row.cite?.startsWith("https://"))).toBe(true);
    return rows.filter((row) => row.status === "published").length / rows.length;
  };
  for (const platform of PLATFORMS) expect(Object.values(SPEC.components).every((component) => component.platforms[platform])).toBe(true);
  expect(share("material")).toBeGreaterThanOrEqual(0.8);
  expect(share("apple")).toBeGreaterThanOrEqual(0.5);
});

// Each part's properties for every combination and state, after the variants and states that apply, as drawn.
const drawn = (component: ComponentSpec) => {
  const variants = (component.variants ?? []).map((variant, order) => ({ ...variant, order }))
    .sort((a, b) => Object.keys(a.when).length - Object.keys(b.when).length || a.order - b.order);
  return combos(component).flatMap((combo) => ["", ...Object.keys(component.states ?? {})].map((state) => {
    const parts: Parts = structuredClone(component.parts);
    const merge = (each: Parts) => { for (const [part, props] of Object.entries(each)) Object.assign(parts[part]!, props); };
    for (const variant of variants) if (Object.entries(variant.when).every(([axis, value]) => combo[axis] === value)) merge(variant.parts);
    if (state) merge(component.states![state]!);
    return { at: [...Object.values(combo), state].filter(Boolean).join(" "), parts };
  }));
};
// The pairs a part draws. Its text or icon (when it sets a colour, a type or an icon size) is the nearest colour up
// its `in` chain on the nearest background under it; its border is on the nearest background around it. The page's
// own surface is under everything. A text pair must be one its role lists; a border's role may have no contrast
// data, such as a divider, and then gives no ratio.
const pairs = () => Object.entries(SPEC.components).flatMap(([name, component]) => drawn(component).flatMap(({ at, parts }) =>
  Object.keys(parts).flatMap((part) => {
    const chain = [part];
    while (chain.at(-1) !== "root" && parts.root) chain.push(parts[chain.at(-1)!]!.in ?? "root");
    const first = (property: string, from = chain) => from.map((each) => parts[each]?.[property]).find((value) => value !== undefined && value !== TRANSPARENT);
    const where = `${name} ${at} ${part}`.replace(/\s+/g, " ");
    const found: { at: string; color: string; background: string; text: boolean }[] = [];
    const draws = ["color", "type", "icon-size"].some((property) => parts[part]![property] !== undefined) && parts[part]!.color !== TRANSPARENT;
    const color = first("color");
    if (draws && color) found.push({ at: where, color, background: first("background") ?? "color.surface.default", text: true });
    const border = parts[part]!["border-color"];
    if (border && border !== TRANSPARENT && roleAt(border)?.contrast) found.push({ at: `${where} border`, color: border, background: first("background", chain.slice(1)) ?? "color.surface.default", text: false });
    return found;
  })));

test("every colour the spec draws reads on its background by the role data's pairs", () => {
  const broken = pairs().filter(({ color, background }) => !roleAt(color)?.contrast?.on.includes(background)).map(({ at, color, background }) => `${at}: ${color} on ${background}`);
  expect(broken).toEqual([]);
  expect(pairs().filter(({ text }) => !text).length).toBeGreaterThan(0);
});

test("the fixture's colours meet each drawn pair's ratio", () => {
  const tokens = read(built.dir, "styles/tokens.css");
  const hex = (role: string) => varOf(tokens, role.replaceAll(".", "-"));
  const low = pairs().flatMap(({ at, color, background }) => {
    const [fg, bg] = [hex(color), hex(background)];
    const ratio = roleAt(color)!.contrast!.ratio;
    if (!fg || !bg) return [`${at}: the fixture gives ${fg ? background : color} no hex`];
    return contrast(fg, bg) < ratio ? [`${at}: ${color} on ${background} is ${contrast(fg, bg).toFixed(2)}`] : [];
  });
  expect(low).toEqual([]);
});

test("the web output builds and checks, and the theme's stylesheet keeps no component token", () => {
  expect(built.run.out).toContain("wrote ports/web/index.html");
  expect(built.run.out).toContain("wrote ports/web/components.css");
  expect(built.run.exitCode).toBe(0);
  expect(breacan(built.dir, "check").exitCode).toBe(0);
  expect(read(built.dir, "styles/tokens.css")).not.toContain("--comp-");
  expect(varOf(css(built.dir), "comp-button-filled-neutral-root-background")).toBe("#0f6e74");
});

test("[components] sets a token, and the variants that follow it move too", () => {
  const dir = project('[components]\n"comp.button.filled.neutral.root.corner" = "corner.full"\n"comp.chip.root.height" = "36px"\n"comp.card.root.background" = "paper"\n"comp.card.root.padding-block" = "1.5rem"');
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(varOf(css(dir), "comp-button-outlined-danger-root-corner")).toBe("9999px");
  expect(varOf(css(dir), "comp-chip-root-height")).toBe("36px");
  expect(varOf(css(dir), "comp-card-root-background")).toBe("#f7f9fb");
  expect(varOf(css(dir), "comp-card-root-padding-block")).toBe("1.5rem");
});

test("a bad [components] or [platform.<name>.components] entry fails, naming it", () => {
  const fails = (theme: string, message: string) => {
    const { exitCode, out } = breacan(project(theme), "build");
    expect(exitCode).not.toBe(0);
    expect(out).toContain(message);
  };
  fails('[components]\n"comp.button.root.corner" = "corner.full"', "[components] comp.button.root.corner is not a component token");
  fails('[components]\n"comp.chip.root.background" = "corner.full"', "[components] comp.chip.root.background is a color, but corner.full is a dimension");
  fails('[components]\n"comp.chip.root.background" = "4px"', "[components] comp.chip.root.background is a color, not a dimension");
  fails('[roles.comp.chip.root]\nheight = "4px"', "[roles] comp.chip.root.height is a component token; set it under [components]");
  fails('[platform.neutral.components]\n"comp.chip.root.height" = "4px"', "[platform.neutral.components] comp.chip.root.height is in the component spec; set it under [components]");
  fails('[platform.neutral.components]\n"comp.fab.root.size" = "56px"', "[platform.neutral.components] comp.fab.root.size is not a component token base neutral has");
});

test("the page shows every component in every combination and state, and every screen", () => {
  const page = document();
  expect([...page.querySelectorAll("[data-component]")].map((each) => each.getAttribute("data-component"))).toEqual(Object.keys(SPEC.components));
  for (const [name, component] of Object.entries(SPEC.components)) {
    const cases = [...page.querySelectorAll(`[data-component="${name}"] [data-case]`)].map((each) => each.getAttribute("data-case"));
    const named = combos(component).slice(1).map((combo) => axes(component).filter((axis) => combo[axis.name] !== axis.values[0]).map((axis) => combo[axis.name]).join(" "));
    expect(cases).toEqual(["default", ...named, ...Object.keys(component.states ?? {}), ...(component.interactive ? STATES.slice(2) : [])]);
    expect(page.querySelector(`[data-component="${name}"] .bc-${name}`)).not.toBeNull();
  }
  expect([...page.querySelectorAll("[data-screen]")].map((each) => each.getAttribute("data-screen"))).toEqual(Object.keys(SPEC.screens));
  expect(page.querySelector('[data-screen="dashboard"] .bc-overlay .bc-dialog__backdrop dialog[open]')).not.toBeNull();
  expect(page.querySelector('[data-screen="settings"] .bc-radio-group input[value="standard"]')?.hasAttribute("checked")).toBe(true);
});

test("no role or component token in the page is left unresolved", () => {
  const style = [...document().querySelectorAll("style")].map((each) => each.textContent).join("\n");
  const defined = new Set([...style.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1]));
  // A var() with a fallback, such as the slider's inline --value, may be unset.
  const used = new Set([...style.matchAll(/var\((--[a-z0-9-]+)\)/g)].map((match) => match[1]));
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

test("[platform.<name>.components] sets a component token the platform base has of its own", async () => {
  const fab = defineBase({ name: "fabbed", base: "neutral", tokens: () => ({ tokens: { comp: { fab: { root: { size: { $type: "dimension", $value: { value: 56, unit: "px" } } } } } } }) });
  const bases = [...builtins.parts.filter((part): part is BasePart => part.kind === "base"), fab];
  const theme: Theme = { file: "theme.toml", name: "t", base: "fabbed", palette: {}, roles: {}, platform: {}, platformComponents: { fabbed: { "comp.fab.root.size": "64px" } } };
  const loaded = await loadBases(theme, bases, (base) => base.tokens({ options: {}, mode: "default", read: async () => "", log() {}, warn() {} }));
  const tokens = apply(compile(theme, loaded))[0].tokens;
  expect(tokens.find((token) => token.path === "comp.fab.root.size")?.value).toEqual({ value: 64, unit: "px" });
});
