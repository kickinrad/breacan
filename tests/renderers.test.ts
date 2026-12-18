// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What a command such as studio reads from the core, through the real CLI on a theme on Material with Tartan's,
// Material and Apple renderers: each page's anatomy table, which finds every part of every component in that page;
// the marks on each component instance, which name its component token path; and the theme's facts, its base chains
// and every problem `breacan check` reports, as data.
import { expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import type { AnatomyTable } from "breacan";
import { axes, componentTokens, INTERACTION, SPEC, STATES, type ScreenNode } from "breacan/components";
import { read, root, scratch } from "./helpers.ts";

const core = join(root, "packages/core");
const RENDERERS = ["tartan", "material", "apple"];
const CONFIG = `import { writeFileSync } from "node:fs";
import { defineAddon, defineCommand, defineConfig, defineOutput } from "breacan";
import web, { anatomyTable } from "breacan/web";
import material from "@breacan/material";
import apple from "@breacan/apple";
const probe = defineAddon({ name: "probe", parts: [
  defineOutput({ name: "loud", write: ({ log, warn }) => { log("loud wrote"); warn("loud warned"); return []; } }),
  defineOutput({ name: "bad", write: () => [], render: () => ({ html: "<p>x</p>", anatomy: { button: { root: [{ selector: ".x" }] } } }) }),
  defineOutput({ name: "pseudo", write: () => [], render: async () => ({ html: "<p>x</p>", anatomy: { ...anatomyTable(), button: { root: [{ selector: ".x::after" }] } } }) }),
  defineOutput({ name: "unmarked", write: () => [], render: async () => ({ html: '<section data-component="button"><button data-component="button" data-variant="">x</button></section>', anatomy: anatomyTable() }) }),
  defineOutput({ name: "bare", write: () => [], render: async () => ({ html: '<section data-component="button"><button>x</button></section>', anatomy: anatomyTable() }) }),
  defineOutput({ name: "notes", write: () => [], panel: { title: "Notes", page: async ({ mode, theme }) => ({ html: "<p data-mode=" + JSON.stringify(mode.name + ":" + mode.scheme) + ">" + theme.name + "</p>", files: [{ path: "notes.css", content: "p{margin:0}" }] }) } }),
  defineOutput({ name: "throws", write: () => [], panel: { title: "Throws", page: () => { throw new Error("no data"); } } }),
  defineOutput({ name: "untitled", write: () => [], panel: process.env.UNTITLED ? { page: () => ({ html: "<p>x</p>" }) } : { title: "Untitled", page: () => ({ html: "<p>x</p>" }) } }),
  defineOutput({ name: "bare-panel", write: () => [], panel: { title: "Bare", page: () => "<p>x</p>" } }),
  defineOutput({ name: "null-panel", write: () => [], panel: { title: "Null", page: () => null } }),
  defineOutput({ name: "no-html", write: () => [], panel: { title: "No html", page: () => ({ files: [] }) } }),
  defineOutput({ name: "files-panel", write: () => [], panel: { title: "Files", page: () => ({ html: "<p>x</p>", files: "a.css" }) } }),
  defineOutput({ name: "files-render", write: () => [], render: () => ({ html: "<p>x</p>", anatomy: {}, files: [{ path: "a.css", content: 1 }] }) }),
  defineOutput({ name: "self", write: () => [{ path: "self.txt", content: "x" }], panel: { title: "Self", page: async ({ output }) => ({ html: "<p>" + (await output("self")).length + "</p>" }) } }),
  defineCommand({ name: "panels", summary: "s", run: async ({ panels, panel, render }) => {
    const said = { listed: (() => { try { return panels(); } catch (error) { return error.message; } })(), day: await panel("notes"), night: await panel("notes", "night") };
    const failed = {};
    for (const [key, name, mode] of [["throws", "throws"], ["bare", "bare-panel"], ["null", "null-panel"], ["nohtml", "no-html"], ["filespanel", "files-panel"], ["self", "self"], ["none", "web"], ["unknown", "nope"], ["mode", "notes", "dusk"]]) failed[key] = await panel(name, mode).catch((error) => error.message);
    failed.filesrender = await render("files-render").catch((error) => error.message);
    console.log(JSON.stringify({ ...said, failed }));
  } }),
  defineCommand({ name: "pages", summary: "s", run: async ({ render }) => {
    const pages = {};
    for (const name of ${JSON.stringify(RENDERERS)}) pages[name] = await render(name);
    for (const name of ["bad", "pseudo", "unmarked", "bare"]) pages[name] = await render(name).catch((error) => error.message);
    console.log(JSON.stringify(pages));
  } }),
  defineCommand({ name: "facts", summary: "s", run: async ({ theme, problems }) => {
    const { bases, systemBases } = await theme();
    console.log(JSON.stringify({ bases, systemBases, problems: await problems() }));
  } }),
  // A problems() asked right after a build waits for it and sees its tree; one asked after a hand edit sees the edit.
  defineCommand({ name: "kept", summary: "s", run: async ({ build, problems }) => {
    const edit = () => writeFileSync("styles/tokens.css", "edited\\n");
    edit();
    const cached = await problems();
    const [, during] = await Promise.all([build(), problems()]);
    edit();
    console.log(JSON.stringify({ cached, during, kept: await problems() }));
  } }),
] });
export default defineConfig({ addons: [web, material, apple, probe], options: { web: { path: "styles" } }, platforms: { ios: "theme" } });
`;

// Two modes on the material base, a palette and a few roles.
const THEME = `name = "harbour"
foundation = "material"

[modes]
default = "day"
scheme = "light"

[modes.night]
media = "(prefers-color-scheme: dark)"
scheme = "dark"

[modes.night.palette]
sea = "#6cb6ff"

[modes.night.roles]
color.on-accent.default = "ink"

[palette]
paper = "#f7f9fb"
ink = "#1b2430"
sea = "#0b5cad"

[roles]
color.accent.default = "sea"
color.text.accent = "sea"
color.on-accent.default = "paper"
`;

// A project that ran `bun add` for breacan, material and apple.
const project = () => {
  const dir = scratch("breacan-renderers-");
  writeFileSync(join(dir, "theme.toml"), THEME);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  for (const addon of ["material", "apple"]) symlinkSync(join(root, "packages", addon), join(dir, `node_modules/@breacan/${addon}`));
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const last = (text: string) => JSON.parse(text.trim().split("\n").at(-1)!);
const built = () => {
  const dir = project();
  const said = breacan(dir, "build");
  expect(said.stderr).toBe("warning: loud: loud warned\n");
  expect(said.stdout).toContain("loud: loud wrote");
  return dir;
};
const pagesOf = (dir: string) => {
  const said = breacan(dir, "pages");
  expect(said.stderr).toBe("");
  expect(said.exitCode).toBe(0);
  const { bad, pseudo, unmarked, bare, ...pages } = last(said.stdout);
  return { pages: pages as Record<string, { html: string; anatomy: AnatomyTable }>, failed: { bad, pseudo, unmarked, bare } as Record<string, string> };
};
const documentOf = (html: string) => {
  const window = new Window();
  window.document.write(html);
  return window.document;
};
// The components a screen node draws, nested ones too.
const drawn = (node: unknown): string[] => {
  if (Array.isArray(node)) return node.flatMap(drawn);
  if (!node || typeof node !== "object") return [];
  const own = "component" in node ? [(node as { component: string }).component] : [];
  return [...own, ...Object.values(node).flatMap(drawn)];
};
const statesIn = (element: { querySelectorAll(selector: string): Iterable<{ getAttribute(name: string): string | null }> }) =>
  [...element.querySelectorAll(".bc-tabs__tab, .ios-tabs__tab")].map((each) => each.getAttribute("data-state"));

test("each renderer's anatomy table finds every part of every component in its own page, and a bad table or marks fail naming them", () => {
  const { pages, failed } = pagesOf(built());
  expect(failed).toEqual({
    bad: 'the renderer of the output "bad" gives no selector for icon-button\'s root in its anatomy table',
    pseudo: 'the renderer of the output "pseudo" gives button\'s root a selector that is not { selector, pseudo? }: selector finds the element, and pseudo carries the "::" part',
    unmarked: 'the renderer of the output "unmarked" marks an instance of button with no data-state',
    bare: `the renderer of the output "bare" marks no instance of ${Object.keys(SPEC.components).join(", ")} with data-variant and data-state (docs/addons.md#renderers)`,
  });
  for (const name of RENDERERS) {
    const document = documentOf(pages[name]!.html);
    for (const [component, { parts }] of Object.entries(SPEC.components)) {
      const own = pages[name]!.anatomy[component];
      expect(Object.keys(own ?? {}), `${name}: ${component}`).toEqual(Object.keys(parts));
      for (const [part, selectors] of Object.entries(own!)) {
        expect(selectors.length, `${name}: ${component}'s ${part}`).toBeGreaterThan(0);
        // Studio draws in Chromium, so every part has an entry it can list there: the element itself, or a pseudo-element
        // other than Firefox's own.
        expect(selectors.some(({ pseudo }) => pseudo === undefined || !pseudo.startsWith("::-moz-")), `${name}: ${component}'s ${part}`).toBe(true);
        for (const { selector, pseudo } of selectors) {
          expect(selector, `${name}: ${component}'s ${part}`).not.toContain("::");
          if (pseudo !== undefined) expect(pseudo, `${name}: ${component}'s ${part}`).toMatch(/^::[\w-]+(\([\w-]+\))?$/);
          expect(document.querySelector(selector), `${name}: ${component}'s ${part} at ${selector}`).not.toBeNull();
        }
      }
    }
  }
});

test("each component instance in each page names its component, variant and states, which give a component token path", () => {
  const { pages } = pagesOf(built());
  const paths = componentTokens(SPEC).map((token) => token.path);
  for (const name of RENDERERS) {
    const document = documentOf(pages[name]!.html);
    for (const instance of document.querySelectorAll("[data-variant]")) {
      const component = instance.getAttribute("data-component")!;
      const spec = SPEC.components[component]!;
      const where = `${name}: ${instance.outerHTML.slice(0, 100)}`;
      expect(spec, where).toBeDefined();
      const variant = instance.getAttribute("data-variant")!.split(" ").filter(Boolean).map((each) => each.split("=") as [string, string]);
      expect(variant.map(([axis]) => axis), where).toEqual(axes(spec).map((axis) => axis.name));
      axes(spec).forEach((axis, at) => expect(axis.values, where).toContain(variant[at]![1]));
      const prefix = ["comp", component, ...axes(spec).flatMap((axis, at) => (variant[at]![1] === axis.values[0] ? [] : [variant[at]![1]]))].join(".");
      expect(paths.some((path) => path.startsWith(`${prefix}.`)), `${where} → ${prefix}`).toBe(true);
      const states = instance.getAttribute("data-state")!.split(" ").filter(Boolean);
      expect(STATES.filter((state) => states.includes(state)), where).toEqual(states as (typeof STATES)[number][]);
      for (const state of states) {
        const own = Object.hasOwn(spec.states ?? {}, state) || Object.values(spec.props).some((prop) => prop.state === state);
        expect(own || (spec.interactive !== undefined && (INTERACTION as readonly string[]).includes(state)), `${where}: ${state}`).toBe(true);
      }
    }
    // Every gallery case holds an instance of its own component, and every screen each component it draws.
    for (const component of Object.keys(SPEC.components)) {
      for (const figure of document.querySelectorAll(`section[data-component="${component}"] figure[data-case]`)) {
        expect(figure.querySelector(`[data-component="${component}"][data-variant]`), `${name}: ${component} ${figure.getAttribute("data-case")}`).not.toBeNull();
      }
    }
    for (const [screen, { layout, overlay }] of Object.entries(SPEC.screens)) {
      const marked = new Set([...document.querySelectorAll(`[data-screen="${screen}"] [data-variant]`)].map((each) => each.getAttribute("data-component")));
      for (const component of drawn([layout, overlay])) expect(marked.has(component), `${name}: ${screen} ${component}`).toBe(true);
    }
    // A tab carries its own state: the current tab is selected, and a case's state shows on the second tab.
    const tabs = (state: string) => document.querySelector(`section[data-component="tabs"] figure[data-case="${state}"] [data-component="tabs"]`)!;
    expect(tabs("default").getAttribute("data-state"), name).toBe("");
    expect(statesIn(tabs("default")).filter((each) => each === "selected"), name).toHaveLength(1);
    expect(statesIn(tabs("hover"))[1], name).toBe("hover");
    expect(statesIn(tabs("selected"))[1], name).toBe("selected");
  }
});

test("the facts call gives the base chains, and every problem breacan check prints, as data and without printing", () => {
  const dir = built();
  const facts = breacan(dir, "facts");
  expect(facts.stderr).toBe("");
  expect(facts.stdout.trim().split("\n")).toHaveLength(1);
  expect(JSON.parse(facts.stdout)).toEqual({ bases: ["material", "tartan"], systemBases: { material: ["material", "tartan"], apple: ["apple", "tartan"] }, problems: [] });

  // A pair the theme requires reads below its floor in every mode of the theme's family and Material's: the check lists
  // each one. Apple's label on its background reads 21:1, so Apple's family holds.
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}\n[[contrast.pairs]]\nfg = "color.text.default"\nbg = "color.surface.default"\nmin = 20\n`);
  const check = breacan(dir, "check");
  expect(check.exitCode).toBe(1);
  const printed = check.stderr.trim().replace(/^breacan: /, "").split("\n");
  const headers = printed.filter((line) => line.endsWith("does not hold:"));
  const families = [undefined, "material"].flatMap((platform) => ["day", "night"].map((mode) => ({ mode, ...(platform && { platform }) })));
  expect(headers).toEqual(families.map(({ mode, platform }) => `the mode "${mode}"${platform ? ` of the system ${platform}` : ""} does not hold:`));
  const { problems } = last(breacan(dir, "facts").stdout);
  expect(problems.map((each: { message: string }) => each.message)).toEqual(printed.filter((line) => !headers.includes(line)));
  expect(problems).toEqual(families.map((family) => expect.objectContaining({
    kind: "contrast", id: `contrast:required:${family.platform ? `${family.platform}/` : ""}${family.mode === "day" ? "default" : family.mode}:color.text.default:color.surface.default`, check: "required", token: "color.text.default", bg: "color.surface.default", needs: 20, ...family,
    message: expect.stringMatching(/^color\.text\.default \(#[0-9a-f]{6}\) reads [\d.]+:1 on color\.surface\.default/),
  })));
});

test("the facts call names every file that no longer matches the receipt", () => {
  const dir = built();
  for (const file of ["styles/tokens.css", "styles/components.css"]) writeFileSync(join(dir, file), "edited\n");
  const printed = breacan(dir, "check").stderr.trim().split("\n").filter((line) => !line.startsWith("warning: ")).map((line) => line.replace(/^breacan: /, ""));
  expect(printed).toHaveLength(2);
  expect(last(breacan(dir, "facts").stdout).problems).toEqual(["styles/components.css", "styles/tokens.css"].map((file) => ({ kind: "receipt", id: `receipt:${file}`, file, message: printed.find((line) => line.startsWith(file)) })));
});

test("the facts call waits for a build asked for before it, and reads the tree afresh on each call", () => {
  const said = breacan(built(), "kept");
  // The build warns once; the checks problems() runs print nothing.
  expect(said.stderr).toBe("warning: loud: loud warned\n");
  const { cached, during, kept } = last(said.stdout);
  expect(cached).toEqual([{ kind: "receipt", id: "receipt:styles/tokens.css", file: "styles/tokens.css", message: expect.stringContaining("styles/tokens.css") }]);
  expect(during).toEqual([]);
  expect(kept).toEqual(cached);
});

test("a panel is listed by title without running, draws each mode, and a missing panel, bad mode, bad title or throwing panel fails naming the output", () => {
  const dir = built();
  const said = breacan(dir, "panels");
  expect(said.stderr).toBe("");
  expect(said.exitCode).toBe(0);
  const { listed, day, night, failed } = last(said.stdout);
  // The throwing panel is still listed.
  expect(listed).toEqual([["notes", "Notes"], ["throws", "Throws"], ["untitled", "Untitled"], ["bare-panel", "Bare"], ["null-panel", "Null"], ["no-html", "No html"], ["files-panel", "Files"], ["self", "Self"]].map(([name, title]) => ({ name, title, addon: "probe" })));
  const untitled = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "panels"], { cwd: dir, env: { ...process.env, UNTITLED: "1" } });
  // A malformed panel fails when the project loads, naming its addon and output, so no call reaches a sibling.
  expect(untitled.exitCode).not.toBe(0);
  // It fails a build too, before anything is written.
  const build = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: dir, env: { ...process.env, UNTITLED: "1" } });
  expect(build.exitCode).not.toBe(0);
  expect(build.stderr.toString()).toContain('the panel of the output "untitled" must be { title, page }');
  expect(untitled.stderr.toString()).toContain('probe: the panel of the output "untitled" must be { title, page }: title names its entry in studio, and page(context) draws it');
  expect(day.html).toBe('<p data-mode="day:light">harbour</p>');
  expect(night.html).toBe('<p data-mode="night:dark">harbour</p>');
  // The files are the same in every mode.
  expect(day.files).toEqual(night.files);
  expect(failed).toEqual({
    throws: 'the panel of the output "throws" failed: no data',
    bare: 'the panel of the output "bare-panel" must return an object with a string html, { html, files? }, not a bare string',
    null: 'the panel of the output "null-panel" must return an object with a string html, { html, files? }, not null',
    nohtml: 'the panel of the output "no-html" must return an object with a string html, { html, files? }',
    filespanel: 'the panel of the output "files-panel" returns files that are not a list of { path, content }: path is a string, and content is a string or bytes',
    filesrender: 'the renderer of the output "files-render" returns files that are not a list of { path, content }: path is a string, and content is a string or bytes',
    self: 'the panel of the output "self" failed: a panel cannot ask for its own output ("self"): call its writer code directly',
    none: 'the output "web" has no panel (panels: notes, throws, untitled, bare-panel, null-panel, no-html, files-panel, self)',
    unknown: expect.stringContaining('there is no panel "nope"'),
    mode: 'the panel of the output "notes" was asked for the mode "dusk", which the theme lacks (modes: day, night)',
  });
});
