// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Material renderer and the published component tokens, through a real build of the tokyo-material fixture: the
// page draws all 15 components and 4 screens as Material 3, each marked with its row in the spec's coverage table, and
// the base publishes Material's lengths for the spec's tokens, each cited by its vendored path.
import { expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import { PROPERTIES, SPEC, componentTokens } from "breacan/components";
import { scratch } from "../../../tests/helpers.ts";
import components from "../components.json";
import { tokenAt } from "../src/colors.ts";
import { publishedComponents } from "../src/components.ts";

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

test("the page draws every component and screen, each component marked with its coverage row and its Material page", () => {
  const window = new Window();
  window.document.write(read("ports/material/index.html"));
  const { document } = window;
  expect([...document.querySelectorAll("[data-component]")].map((each) => each.getAttribute("data-component"))).toEqual(Object.keys(SPEC.components));
  expect(document.querySelectorAll("[data-screen]").length).toBe(Object.keys(SPEC.screens).length);
  for (const [name, { platforms: { material } }] of Object.entries(SPEC.components)) {
    const line = document.querySelector(`#component-${name} .bc-coverage`)!;
    expect(line.getAttribute("data-coverage"), name).toBe(material.status);
    expect(line.querySelector("a")!.getAttribute("href"), name).toBe(material.cite);
  }
  // Material has no banner, so the spec's own design is drawn and the page says so.
  expect(document.querySelector("#component-banner .bc-coverage")!.textContent).toContain("has no banner");
  expect(document.querySelector("#component-select .bc-coverage")!.getAttribute("data-coverage")).toBe("derived");
});

test("the stylesheet and the page carry Material's anatomy over the web renderer's token rules", () => {
  expect(read("ports/material/components.css")).toContain("/* Material 3 anatomy */");
  expect(read("ports/material/components.css")).toContain("--comp-button-root-background");
  expect(read("ports/material/index.html")).toContain('.bc-chip[aria-pressed="true"]::before');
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
