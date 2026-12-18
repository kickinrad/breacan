// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The component spec and the web renderer: the spec's grammar and checks, its platform coverage, the contrast of
// every colour pair it draws, theme.toml's [components], and the web output's page, built by the CLI from a fixture
// theme and parsed in happy-dom.
import { afterAll, expect, test } from "bun:test";
import { appendFileSync, existsSync, writeFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { Window } from "happy-dom";
import { contrast } from "../src/color.mjs";
import { axes, combos, componentTokens, componentTree, drawnPairs, PLATFORMS, problems, SPEC, STATES, type Spec } from "../src/components.ts";
import { renderComponent } from "../src/web.ts";
import { defineBase, type BasePart } from "../src/addon.ts";
import { builtins } from "../src/builtins.ts";
import { roleAt } from "../src/roles.ts";
import { apply, compile, loadBases, type Theme, permutationsOf } from "../src/theme.ts";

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
// The web renderer's page, as studio draws it, through the fixture's `page` command.
const pageOf = (dir: string) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "page"], { cwd: dir });
  if (exitCode !== 0) throw new Error(`page: ${stderr}`);
  return stdout.toString();
};
const builtPage = pageOf(built.dir);
const document = () => {
  const window = new Window();
  window.document.write(builtPage);
  return window.document;
};
const css = (dir: string) => read(dir, "styles/components.css");
const varOf = (text: string, name: string) => text.match(new RegExp(`--${name}: ([^;]+);`))?.[1];

test("the spec has 15 components and 4 screens, each token path in the grammar", () => {
  expect(Object.keys(SPEC.components)).toEqual(["button", "icon-button", "text-field", "select", "checkbox", "radio", "switch", "slider", "chip", "tabs", "card", "list-item", "dialog", "banner", "progress"]);
  expect(Object.keys(SPEC.screens)).toEqual(["sign-in", "settings", "list-detail", "dashboard"]);
  expect(problems(SPEC)).toEqual([]);
  for (const token of componentTokens()) {
    const component = SPEC.components[token.component]!;
    const marks = axes(component).filter((axis) => token.combo[axis.name] !== axis.values[0]).map((axis) => token.combo[axis.name]);
    expect(token.path).toBe(["comp", token.component, ...marks, token.part, ...token.states, token.property].join("."));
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
    "knob: platforms.material cites the system's page",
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
  expect(button.root.background).toEqual({ $type: "color", $value: "{color.accent.default}" });
  expect(button.outlined.root.corner.$value).toBe("{comp.button.root.corner}");
  expect(button.outlined.danger.root.color.$value).toBe("{color.text.danger}");
  expect(button.outlined.danger.root.background.$value).toBe("{comp.button.outlined.root.background}");
  expect(button.danger.root.background.$value).toBe("{color.status.danger.default}");
  expect(button.tonal.danger.root["padding-inline"].$value).toBe("{comp.button.root.padding-inline}");
  expect(button.root.height.$value).toEqual({ value: 40, unit: "px" });
  expect(tree.comp.switch.thumb.selected.size.$value).toEqual({ value: 24, unit: "px" });
  expect(tree.comp["icon-button"].root.background.$value.alpha).toBe(0);
  // Every combination has every property its part sets.
  const paths = new Set(componentTokens().map((token) => token.path));
  for (const marks of [[], ["tonal"], ["outlined"], ["text"], ["danger"], ["tonal", "danger"], ["outlined", "danger"], ["text", "danger"]]) {
    for (const property of Object.keys(SPEC.components.button!.parts.root!)) expect(paths.has(["comp.button", ...marks, "root", property].join("."))).toBe(true);
  }
});

test("an axis value on two axes of a component fails", () => {
  const twice = structuredClone(SPEC);
  twice.components.button!.props.tone!.values = ["neutral", "text"];
  expect(problems(twice)).toContain("button: the axis value text is on two axes");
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

test("no part draws a hairline border and a drop shadow together", () => {
  // A thin border under a wide shadow reads as two edges (Impeccable's gpt-thin-border-wide-shadow): a part is either
  // outlined or raised, in every combination.
  const tokens = componentTokens().filter((token) => !token.states.length);
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  const valueOf = (token: (typeof tokens)[number]): string | undefined => (token.alias ? valueOf(byPath.get(token.alias)!) : token.value);
  const both = Object.values(Object.groupBy(tokens, (token) => `${token.component} ${token.part} ${JSON.stringify(token.combo)}`))
    .filter((group) => group!.some((token) => token.property === "elevation") && group!.some((token) => token.property === "border-width" && valueOf(token) !== "0px"))
    .map((group) => `${group![0]!.component}.${group![0]!.part} ${JSON.stringify(group![0]!.combo)}`);
  expect(both).toEqual([]);
});

test("every colour the spec draws reads on its background by the role data's pairs", () => {
  // A text pair's colour must list its background; a border pair is only one whose role has contrast data.
  const broken = drawnPairs().filter(({ color, background }) => !roleAt(color.role)?.contrast?.on.includes(background.role)).map(({ at, color, background }) => `${at}: ${color.role} on ${background.role}`);
  expect(broken).toEqual([]);
  expect(drawnPairs().filter(({ text }) => !text).length).toBeGreaterThan(0);
});

test("the fixture's colours meet each drawn pair's ratio", () => {
  const tokens = read(built.dir, "styles/tokens.css");
  const hex = (role: string) => varOf(tokens, role.replaceAll(".", "-"));
  const low = drawnPairs().flatMap(({ at, color, background }) => {
    const [fg, bg] = [hex(color.role), hex(background.role)];
    const ratio = roleAt(color.role)!.contrast!.ratio;
    if (!fg || !bg) return [`${at}: the fixture gives ${fg ? background.role : color.role} no hex`];
    return contrast(fg, bg) < ratio ? [`${at}: ${color.role} on ${background.role} is ${contrast(fg, bg).toFixed(2)}`] : [];
  });
  expect(low).toEqual([]);
});

test("tabs are a static specimen: no tablist, tab or tabpanel roles, no tab stops, the selection in data-selected", () => {
  const html = builtPage;
  expect(html).not.toMatch(/role="(?:tablist|tab|tabpanel)"/);
  const tabs = document().querySelector(".bc-tabs");
  expect(tabs).not.toBeNull();
  expect(tabs!.querySelectorAll("[tabindex]")).toHaveLength(0);
  expect(tabs!.querySelectorAll("button")).toHaveLength(0);
  const selected = [...tabs!.querySelectorAll(".bc-tabs__tab")].filter((tab) => tab.getAttribute("data-selected") === "true");
  expect(selected).toHaveLength(1);
  expect(css(built.dir)).toContain('.bc-tabs__tab[data-selected="true"]::after');
});

test("compact controls expand their touch target with a ::after overlay instead of outer margin", () => {
  const sheet = css(built.dir);
  expect(sheet).toContain('.bc-chip::after { content: ""; position: absolute; inset-block: min(0px, calc((100% - var(--comp-chip-root-target)) / 2)); inset-inline: 0; }');
  expect(sheet).toContain('.bc-button::after { content: ""; position: absolute; inset-block: min(0px, calc((100% - var(--comp-button-root-target)) / 2)); inset-inline: 0; }');
  expect(sheet).toContain('.bc-icon-button::after { content: ""; position: absolute; inset: min(0px, calc((100% - var(--comp-icon-button-root-target)) / 2)); }');
  expect(sheet).not.toMatch(/\.bc-(?:chip|button|icon-button)\s*\{\s*margin(?:-block)?:/);
});

test("the page shows interactive-looking controls as static specimens: no script-driven ARIA, no dead links", () => {
  const html = builtPage;
  expect(html).not.toMatch(/aria-pressed|aria-selected|role="(?:tablist|tab|tabpanel|menu|menuitem|listbox|option|slider|combobox)"|href="#"/);
  expect(document().querySelectorAll("a").length).toBe(0);
  const chips = [...document().querySelectorAll(".bc-chip")];
  expect(chips.length).toBeGreaterThan(0);
  expect(chips.every((chip) => ["true", "false"].includes(chip.getAttribute("data-selected") ?? ""))).toBe(true);
});

// The renderer contract: a command asks the core which renderers there are and for a page, with a part's real options.
const RENDER_CONFIG = `import { defineAddon, defineCommand, defineConfig, defineOutput } from "breacan";
import web from "breacan/web";
const probe = defineAddon({ name: "probe", parts: [
  defineOutput({ name: "plain", write: () => [{ path: "plain.txt", content: "x" }] }),
  defineOutput({ name: "bare", write: () => [], render: () => "<p>x</p>" }),
  defineCommand({ name: "pages", summary: "s", run: async ({ renderers, render, parts }) => {
    const out: Record<string, unknown> = { renderers: renderers(), outputs: parts("output").map((part) => [part.name, typeof part.render === "function"]) };
    const page = await render("tartan");
    out.web = page.html;
    out.files = page.files ?? null;
    for (const name of ["plain", "bare", "nope"]) out[name] = await render(name).then(() => "rendered", (error) => error.message);
    console.log(JSON.stringify(out));
  } }),
] });
export default defineConfig({ addons: [web, probe], options: { web: { path: "site" } } });
`;

test("a renderer is listed, Tartan's first, and the core draws its page from the part's own options", () => {
  const dir = project();
  writeFileSync(join(dir, "breacan.config.ts"), RENDER_CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const said = breacan(dir, "pages");
  expect(said.exitCode).toBe(0);
  const out = JSON.parse(said.out.trim().split("\n").at(-1)!);
  expect(out.renderers).toEqual(["tartan", "bare"]);
  // The web output writes components.css and draws nothing: Tartan's renderer, on the core's tartan base, does.
  expect(out.outputs).toEqual([["web", false], ["plain", false], ["bare", true]]);
  // No build writes the page: it inlines the stylesheet the Web output writes, less its generated header, and the output
  // writes components.css at its path option's place.
  expect(existsSync(join(dir, "site/index.html"))).toBe(false);
  expect(existsSync(join(dir, "site/components.css"))).toBe(true);
  expect(out.web).toContain(read(dir, "site/tokens.css").replace(/^\/\* Generated by [^\n]*\*\/\n/, ""));
  expect(out.web).toContain("--color-surface-default");
  expect(out.files).toBeNull();
  // The contract: each component's section says which component it is, and the stylesheet pins each mode by data-theme.
  expect(out.web).toMatch(/<section[^>]* data-component="tabs"/);
  expect(out.plain).toBe('the output "plain" has no renderer (renderers: tartan, bare)');
  expect(out.bare).toBe('the renderer of the output "bare" must return an object with a string html, { html, files?, anatomy }, not a bare string');
  expect(out.nope).toBe('there is no renderer "nope" (renderers: tartan, bare)');
});

test("the web output builds and checks, and the theme's stylesheet keeps no component token", () => {
  expect(built.run.out).not.toContain("index.html");
  expect(built.run.out).toContain("wrote styles/components.css");
  expect(built.run.exitCode).toBe(0);
  expect(breacan(built.dir, "check").exitCode).toBe(0);
  expect(read(built.dir, "styles/tokens.css")).not.toContain("--comp-");
  // A token that aliases a role reads the role's variable, so it follows the modes the stylesheet writes.
  expect(varOf(css(built.dir), "comp-button-root-background")).toBe("var(--color-accent-default)");
  expect(read(built.dir, "styles/tokens.css")).toContain("--color-accent-default: #0f6e74;");
});

test("a rebuild removes the page an older build wrote, and the check then passes", () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const old = "<!-- Generated by Breacán from p, output web: do not edit -->\n<p>old</p>\n";
  writeFileSync(join(dir, "styles/index.html"), old);
  const held = JSON.parse(read(dir, "breacan.receipt.json"));
  held.outputs.push({ path: "styles/index.html", sha256: createHash("sha256").update(old).digest("hex"), header: true, output: "web" });
  writeFileSync(join(dir, "breacan.receipt.json"), `${JSON.stringify(held, null, 2)}\n`);
  const rebuilt = breacan(dir, "build");
  expect(rebuilt.out).toContain("removed styles/index.html, which the build no longer writes");
  expect(existsSync(join(dir, "styles/index.html"))).toBe(false);
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("components sets a token, and the variants that follow it move too", () => {
  const dir = project('[components]\n"comp.button.root.corner" = "corner.full"\n"comp.chip.root.height" = "36px"\n"comp.card.root.background" = "paper"\n"comp.card.root.padding-block" = "1.5rem"');
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(varOf(css(dir), "comp-button-outlined-danger-root-corner")).toBe("var(--comp-button-root-corner)");
  expect(varOf(css(dir), "comp-button-root-corner")).toBe("var(--corner-full)");
  expect(varOf(css(dir), "comp-chip-root-height")).toBe("36px");
  expect(varOf(css(dir), "comp-card-root-background")).toBe("var(--palette-paper)");
  expect(varOf(css(dir), "comp-card-root-padding-block")).toBe("1.5rem");
});

test("a mode's [modes.<name>.components] reaches the stylesheet as a @media block of what differs, and a dotted value is a token path, else another mode's colour", () => {
  const dir = project([
    '[modes]\ndefault = "night"\nscheme = "light"\n',
    '[modes.day]\nmedia = "(prefers-color-scheme: dark)"\nscheme = "light"\n',
    '[components]\n"comp.chip.root.height" = "36px"\n',
    '[modes.day.components]\n"comp.chip.root.height" = "40px"\n"comp.card.root.background" = "night.paper"\n"comp.card.root.border-color" = "color.border.strong"',
  ].join("\n"));
  expect(breacan(dir, "build").exitCode).toBe(0);
  // The page honours data-theme for every mode: a pin for each, from the stylesheet and components.css.
  const pageHtml = pageOf(dir);
  for (const mode of ["night", "day"]) expect(pageHtml).toContain(`[data-theme="${mode}"] {`);
  const text = css(dir);
  const media = text.slice(text.indexOf("@media (prefers-color-scheme: dark) {"), text.indexOf("}\n}") + 3);
  expect(varOf(text.slice(0, text.indexOf("@media")), "comp-chip-root-height")).toBe("36px");
  expect(varOf(media, "comp-chip-root-height")).toBe("40px");
  expect(varOf(media, "comp-card-root-background")).toBe("#f7f9fb");
  expect(varOf(media, "comp-card-root-border-color")).toBe("var(--color-border-strong)");
  // What an alias reads follows the mode on its own, so no other token is repeated.
  expect(media).not.toContain("--comp-button-root-background");
  expect(breacan(dir, "check").exitCode).toBe(0);
  // A mode's own palette colour is a token in that mode, so a component can alias it by path.
  const own = project('[modes]\ndefault = "night"\nscheme = "light"\n[modes.day]\nmedia = "(prefers-color-scheme: dark)"\nscheme = "light"\n[modes.day.palette]\nfoo = "#f0f4f8"\n[modes.day.components]\n"comp.card.root.background" = "palette.foo"');
  expect(breacan(own, "build").exitCode).toBe(0);
  expect(varOf(css(own).slice(css(own).indexOf("@media")), "comp-card-root-background")).toBe("var(--palette-foo)");
  const fails = (theme: string) => breacan(project(theme), "build").out;
  expect(fails('[modes]\ndefault = "night"\nscheme = "light"\n[modes.day]\nmedia = "(x)"\nscheme = "light"\n[modes.day.components]\n"comp.chip.root.heigth" = "40px"')).toContain("modes.day.components comp.chip.root.heigth is not a component token");
  expect(fails('[modes]\ndefault = "night"\nscheme = "light"\n[modes.day]\nmedia = "(x)"\nscheme = "light"\n[modes.day.roles]\n"comp.chip.root.height" = "40px"')).toContain("modes.day.roles comp.chip.root.height is a component token; set it under modes.day.components");
  expect(fails('[modes]\ndefault = "night"\nscheme = "light"\n[modes.day]\nmedia = "(x)"\nscheme = "light"\n[modes.day.components]\n"comp.card.root.background" = "dusk.paper"')).toContain("modes.day.components comp.card.root.background");
});

test("a bad components or [system.<name>.components] entry fails, naming it", () => {
  const fails = (theme: string, message: string) => {
    const { exitCode, out } = breacan(project(theme), "build");
    expect(exitCode).not.toBe(0);
    expect(out).toContain(message);
  };
  fails('[components]\n"comp.button.filled.root.corner" = "corner.full"', "components comp.button.filled.root.corner is not a component token");
  fails('[components]\n"comp.text-field.placeholder.color" = "color.fill.default"', "comp.text-field.placeholder.color (#e6eaef) reads 1.00:1 on comp.text-field.input.background (#e6eaef), below the 4.5:1 that color.text.muted needs");
  fails('[components]\n"comp.chip.root.background" = "corner.full"', "components comp.chip.root.background is a color, but corner.full is a dimension");
  fails('[components]\n"comp.chip.root.background" = "4px"', "components comp.chip.root.background is a color, not a dimension");
  fails('[roles.comp.chip.root]\nheight = "4px"', "roles comp.chip.root.height is a component token; set it under components");
  fails('[system.plat.components]\n"comp.chip.root.height" = "4px"', "system.plat.components comp.chip.root.height is in the component spec; set it under components");
  fails('[system.plat.components]\n"comp.fab.root.size.big" = "56px"', "system.plat.components comp.fab.root.size.big is not a component token base plat has");
  fails('[system.tartan.components]\n"comp.fab.root.size" = "56px"', "the system tartan names a base that is not a design system (systems: plat)");
});

test("the page shows every component in every combination and state, and every screen", () => {
  const page = document();
  expect([...page.querySelectorAll("section[data-component]")].map((each) => each.getAttribute("data-component"))).toEqual(Object.keys(SPEC.components));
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

test("[system.<name>.components] sets a component token the platform base has of its own", async () => {
  const fab = defineBase({ name: "fabbed", base: "tartan", tokens: () => ({ tokens: { comp: { fab: { root: { size: { $type: "dimension", $value: { value: 56, unit: "px" } } } } } } }) });
  const bases = [...builtins.parts.filter((part): part is BasePart => part.kind === "base"), fab];
  const theme: Theme = { file: "theme.toml", name: "t", base: "fabbed", palette: {}, roles: {}, platform: {}, platformComponents: { fabbed: { "comp.fab.root.size": "64px" } } };
  const loaded = await loadBases(theme, bases, (base, mode) => base.tokens({ options: {}, scheme: mode.scheme, read: async () => "", log() {}, warn() {} }));
  expect(permutationsOf(theme, loaded)[0].components.find((token) => token.path === "comp.fab.root.size")?.value).toEqual({ value: 64, unit: "px" });
});

test("a base's value for a spec token wins over the spec's", async () => {
  const round = defineBase({ name: "round", base: "tartan", tokens: () => ({ tokens: { comp: { button: { root: { corner: { $type: "dimension", $value: { value: 999, unit: "px" } } } } } } }) });
  const bases = [...builtins.parts.filter((part): part is BasePart => part.kind === "base"), round];
  const theme: Theme = { file: "theme.toml", name: "t", base: "round", palette: {}, roles: {}, platform: {} };
  const loaded = await loadBases(theme, bases, (base, mode) => base.tokens({ options: {}, scheme: mode.scheme, read: async () => "", log() {}, warn() {} }));
  const [{ tokens, components }] = permutationsOf(theme, loaded);
  expect(components.find((token) => token.path === "comp.button.outlined.root.corner")?.value).toEqual({ value: 999, unit: "px" });
  expect(tokens.some((token) => token.path.startsWith("comp."))).toBe(false);
  const wrong = defineBase({ name: "wrong", base: "tartan", tokens: () => ({ tokens: { comp: { button: { root: { corner: { $type: "color", $value: { colorSpace: "srgb", components: [0, 0, 0] } } } } } } }) });
  const chain: Theme = { ...theme, base: "wrong" };
  await expect(loadBases(chain, [...bases, wrong], (base, mode) => base.tokens({ options: {}, scheme: mode.scheme, read: async () => "", log() {}, warn() {} })))
    .rejects.toThrow("base wrong: comp.button.root.corner is a dimension component token, not a color");
});

test("renderComponent refuses a prop the component does not declare, naming it", () => {
  expect(() => renderComponent("icon-button", { label: "Go", icon: "rocket" })).toThrow("icon-button: icon must be one of search, archive, delete, close");
  expect(() => renderComponent("chip", { label: "A", colour: "red" })).toThrow("chip: unknown prop colour");
  expect(renderComponent("button", { label: "Go", emphasis: "outlined" })).toContain('class="bc-button bc-button--outlined"');
  expect(renderComponent("button", { label: "Go" })).toContain('class="bc-button"');
});
