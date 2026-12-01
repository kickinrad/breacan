// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Material renderer and the published component tokens, through a real build of the tokyo-material fixture: the
// page draws all 15 components and 4 screens as Material 3, each marked with its row in the spec's coverage table, and
// the base publishes Material's lengths for the spec's tokens, each cited by its vendored path.
import { expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import { PROPERTIES, SPEC, componentTokens } from "breacan/components";
import { scratch } from "../../../tests/helpers.ts";
import components from "../components.json";
import { tokenAt } from "../src/colors.ts";
import { publishedComponents } from "../src/components.ts";
import { shadowCss } from "../src/elevation.ts";
import { settle, springEasing } from "../src/motion.ts";

const core = join(import.meta.dir, "../../core");
const dir = scratch("breacan-material-render-");
cpSync(join(import.meta.dir, "fixtures/tokyo-material"), dir, { recursive: true });
mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
symlinkSync(core, join(dir, "node_modules/breacan"));
symlinkSync(join(import.meta.dir, ".."), join(dir, "node_modules/@breacan/material"));
const built = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: dir, stderr: "pipe" });
const read = (path: string) => readFileSync(join(dir, path), "utf8");

test("the build writes the renderer's page and stylesheet, and the check holds them", () => {
  expect(built.stderr.toString()).toBe("");
  expect(built.exitCode).toBe(0);
  for (const file of ["components.css", "index.html"]) expect(existsSync(join(dir, "ports/material", file))).toBe(true);
  expect(Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "check"], { cwd: dir }).exitCode).toBe(0);
});

test("the page draws every component and screen, each section carrying its coverage row and Material page as data, under no description", () => {
  const window = new Window();
  window.document.write(read("ports/material/index.html"));
  const { document } = window;
  expect([...document.querySelectorAll("section[data-component]")].map((each) => each.getAttribute("data-component"))).toEqual(Object.keys(SPEC.components));
  expect(document.querySelectorAll("[data-screen]").length).toBe(Object.keys(SPEC.screens).length);
  for (const [name, { platforms: { material } }] of Object.entries(SPEC.components)) {
    const section = document.querySelector(`#component-${name}`)!;
    expect(section.getAttribute("data-source"), name).toBe(material.status);
    expect(section.getAttribute("data-source-cite"), name).toBe(material.cite);
    expect(section.getAttribute("data-source-name") ?? undefined, name).toBe(material.name);
  }
  expect(document.querySelector("#component-select")!.getAttribute("data-source")).toBe("derived");
  // No section has a description line under its title: the source is data, for studio's badge.
  expect(document.querySelectorAll("section > h2 + p").length).toBe(0);
});

test("the stylesheet and the page carry Material's anatomy over the web renderer's token rules", () => {
  expect(read("ports/material/components.css")).toContain("/* Material 3 anatomy */");
  expect(read("ports/material/components.css")).toContain("--comp-button-root-background");
  expect(read("ports/material/index.html")).toContain('.bc-chip[data-selected="true"]::before');
});

test("the page keeps the renderer contract: static specimens, a data-theme pin for every mode, and a section for every component", () => {
  const html = read("ports/material/index.html");
  expect(html).not.toMatch(/<script|role="tab(list|panel)?"|aria-pressed|aria-current|href="#"/);
  for (const mode of ["night", "day"]) expect(html).toContain(`[data-theme="${mode}"] {`);
  expect(html).toContain("@media (prefers-color-scheme: light) {");
  expect(html).toContain("color-scheme: dark;");
  // Both modes' Material colours reach the page, so pinning a mode changes what it draws.
  expect(html).toMatch(/\[data-theme="day"\] \{[^}]*--color-surface-default: #ebebeb;/);
  expect(html).toMatch(/\[data-theme="night"\] \{[^}]*--color-surface-default: #141414;/);
});

test("the stylesheet raises each part on Material's two-layer shadows and moves on M3 Expressive's springs", () => {
  const sheet = read("ports/material/components.css");
  for (const part of [".bc-card", ".bc-dialog", ".bc-select .bc-select__field::picker(select)"]) expect(sheet).toContain(`\n${part} { box-shadow: 0 calc(`);
  // A card's level 1, 1px high, is material-web's 0 1px 2px key and 0 1px 3px 1px ambient shadows.
  expect(shadowCss("1px")).toContain("color-mix(in srgb, var(--md-sys-color-shadow) 30%, transparent), 0 ");
  const effects = tokenAt("md.sys.motion.spring.expressive.default.effects.stiffness").$value;
  expect(effects).toBe(1600);
  expect(sheet).toContain(`:where([class^="bc-"], [class*=" bc-"]) { --motion-easing-standard: ${springEasing(1, 1600)}; --motion-duration-short: ${settle(1, 1600)}ms; }`);
  expect(sheet).toContain(`.bc-switch__track::before { --motion-easing-standard: ${springEasing(0.6, 800)}; --motion-duration-short: ${settle(0.6, 800)}ms; }`);
});

test("an output that names the platform draws Material's values for a theme that does not start from material", () => {
  const plain = scratch("breacan-material-plain-");
  cpSync(join(import.meta.dir, "fixtures/tokyo-material"), plain, { recursive: true });
  writeFileSync(join(plain, "theme.toml"), 'name = "plain"\n');
  mkdirSync(join(plain, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(plain, "node_modules/breacan"));
  symlinkSync(join(import.meta.dir, ".."), join(plain, "node_modules/@breacan/material"));
  const result = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: plain, stderr: "pipe" });
  expect(result.stderr.toString()).toBe("");
  const html = readFileSync(join(plain, "ports/material/index.html"), "utf8");
  // Material's primary and its published switch track, though the theme's own base is neutral.
  expect(html).toContain("--color-accent-default: #6750a4;");
  expect(html).toContain("--comp-switch-track-width: 52px;");
  expect(readFileSync(join(plain, "ports/md-sys/md-sys.css"), "utf8")).toContain("--md-sys-shape-corner-small: var(--corner-control);");
});

test("the base publishes Material's lengths for the spec's tokens: each key is a spec token, each cited token exists, and the built variables hold the values", () => {
  const spec = new Map(componentTokens().map((token) => [token.path, token]));
  for (const [path, token] of Object.entries(components.tokens)) {
    expect(spec.has(path), path).toBe(true);
    expect(tokenAt(token).$value, token).toBeDefined();
    expect(PROPERTIES[spec.get(path)!.property]!.type).toBe("dimension");
  }
  const sheet = read("ports/material/components.css");
  expect(sheet).toContain("--comp-switch-track-width: 52px;");
  expect(sheet).toContain("--comp-switch-track-height: 32px;");
  expect(sheet).toContain("--comp-button-root-height: 40px;");
  expect(sheet).toContain("--comp-button-root-corner: var(--corner-full);");
  expect(sheet).toContain("--comp-card-root-elevation: var(--elevation-raised);");
  expect(sheet).toContain("--comp-text-field-input-corner: 4px;");
  expect(sheet).toContain("--comp-tabs-tab-height: 48px;");
});

test("a component Material publishes or builds from pieces has published tokens, and one it lacks has none", () => {
  const tree = JSON.stringify(publishedComponents());
  for (const [name, { platforms: { material } }] of Object.entries(SPEC.components)) {
    const has = Object.keys(components.tokens).some((path) => path.startsWith(`comp.${name}.`));
    expect(has, name).toBe(material.status !== "kept");
    expect(tree.includes(`"${name}":`), name).toBe(has);
  }
});

test("the package carries what it reads: its vendored copy equals material/, and its source imports nothing outside the package", () => {
  const here = join(import.meta.dir, "..");
  expect(readFileSync(join(here, "material.tokens.json"), "utf8")).toBe(readFileSync(join(here, "../../material/material.tokens.json"), "utf8"));
  for (const file of readdirSync(join(here, "src"))) {
    const text = readFileSync(join(here, "src", file), "utf8");
    for (const [, from] of text.matchAll(/from "(\.[^"]+)"/g)) expect(join(here, "src", from!).startsWith(here), `${file}: ${from}`).toBe(true);
  }
});

test("each Material output follows its own Look: the springs only with Material's motion, and Material's accent only with its colour", () => {
  const looked = (options: string) => {
    const at = scratch("breacan-material-look-");
    cpSync(join(import.meta.dir, "fixtures/tokyo-material"), at, { recursive: true });
    writeFileSync(join(at, "breacan.config.ts"), `import material from "@breacan/material";\nimport { defineConfig } from "breacan";\nexport default defineConfig({ addons: [material], options: { "@breacan/material": ${options} } });\n`);
    mkdirSync(join(at, "node_modules/@breacan"), { recursive: true });
    symlinkSync(core, join(at, "node_modules/breacan"));
    symlinkSync(join(import.meta.dir, ".."), join(at, "node_modules/@breacan/material"));
    const result = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: at, stderr: "pipe" });
    expect(result.exitCode, result.stderr.toString()).toBe(0);
    return (path: string) => readFileSync(join(at, path), "utf8");
  };
  const springs = `--motion-easing-standard: ${springEasing(1, 1600)}`;
  // Yours keeps the theme's motion: no spring in the stylesheet or the page.
  const yours = looked('{ webLook: "yours" }');
  expect(yours("ports/material/components.css")).not.toContain(springs);
  expect(yours("ports/material/index.html")).not.toContain(springs);
  // Material's colour replaces the theme's accent (Tokyo blue ink) with Material's primary in the page; the md-sys output
  // keeps its own Look, which keeps the theme's error colour.
  const material = looked('{ webLook: "material" }');
  expect(material("ports/material/index.html")).toContain(springs);
  expect(yours("ports/material/index.html")).toMatch(/:root \{[^}]*--color-accent-default: #7ea6fb;/);
  expect(material("ports/material/index.html")).toMatch(/:root \{[^}]*--color-accent-default: #(?!7ea6fb)[0-9a-f]{6};/);
  expect(material("ports/md-sys/md-sys.css")).toContain("--md-sys-color-error: #f79178;");
});
