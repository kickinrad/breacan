// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page, on the fixture, through the real CLI and Chrome: the bases, the modes, each platform's chain, dial
// and coverage, every output with the files its build wrote, and every value the theme sets over its base.
import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROLES } from "breacan";
import { rows as appleRows } from "../../apple/src/index.ts";
import material from "../../material/mapping.json" with { type: "json" };
import { breacan, open, project, read, setup, studio } from "./harness.ts";

setup();

// The fixture's config with the apple output's dial set, so the page has one to show.
const CONFIG = `import { defineConfig } from "breacan";
import web from "breacan/web";
import material from "@breacan/material";
import apple from "@breacan/apple";
import studio from "@breacan/studio";

export default defineConfig({
  addons: [web, material, apple, studio],
  options: { breacan: { path: "styles/tokens.css" }, "@breacan/apple": { dial: "tinted", keep: "type" } },
});
`;
const onMaterial = (dir: string) => writeFileSync(join(dir, "theme.toml"), read(dir, "theme.toml").replace('name = "harbour"\n', 'name = "harbour"\nbase = "material"\n'));
const COLOURS = ROLES.filter((role) => role.type === "color" && !role.optional);
// A platform base's own table, as the coverage tests count it: a role by source, a published one resolved or not.
const covered = (table: Record<string, { source: string }>) => ["published", "derived", "judged", "kept"].map((source) => COLOURS.filter((role) => table[role.path]?.source === source).length);
const tableOf = (page: import("playwright-core").Page, id: string) => page.$$eval(`#${id} tbody tr`, (list) => list.map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent)));

test("the Theme page lists the bases, modes, each platform's chain, dial and coverage, every output with its files, and the values the theme sets", async () => {
  const dir = project(CONFIG);
  onMaterial(dir);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-overrides");

  expect(await page.textContent("#theme-chain")).toBe("material ← neutral");
  expect(await tableOf(page, "theme-mode-table")).toEqual([["day (default)", "light", "none"], ["night", "dark", "(prefers-color-scheme: dark)"]]);

  // Each platform: its chain, the apple output's dial, and the counts of its base's own table.
  expect(await tableOf(page, "theme-platform-table")).toEqual([
    ["material", "none", "material ← neutral", ...covered(material.roles).map(String), String(COLOURS.length)],
    ["apple", "dial: tinted, keep: type, take: none", "apple ← neutral", ...covered(appleRows).map(String), String(COLOURS.length)],
  ]);

  // Every output of the config with the files its build wrote, as the receipt names them, and each file opens.
  const receipt = JSON.parse(read(dir, "breacan.receipt.json")) as { writers: string[]; outputs: { path: string; output: string }[] };
  const shown = await page.$$eval("#theme-outputs li[data-output]", (items) => items.map((item) => [item.getAttribute("data-output"), [...item.querySelectorAll("a")].map((link) => link.textContent)]));
  expect(shown).toEqual(receipt.writers.map((name) => [name, receipt.outputs.filter((each) => each.output === name).map((each) => each.path)]));
  expect(shown.map(([name]) => name)).toEqual(["css", "web", "md-sys", "material", "apple"]);
  for (const href of await page.$$eval("#theme-outputs a", (links) => links.map((link) => link.getAttribute("href")!))) {
    const response = await fetch(new URL(href, url));
    expect([href, response.status, await response.text()]).toEqual([href, 200, readFileSync(join(dir, decodeURIComponent(href.slice("/file/".length))), "utf8")]);
  }
  // A file the outputs did not write does not open.
  for (const path of ["theme.toml", "breacan.receipt.json", "..%2Ftheme.toml", "%E0%A4%A"]) expect([path, (await fetch(new URL(`/file/${path}`, url))).status]).toEqual([path, 404]);

  // Every value the theme sets over its base, mode by mode: its [roles] and the mode's own, and none that a base gives.
  const toml = Bun.TOML.parse(read(dir, "theme.toml")) as { roles: Record<string, string>; modes: { night: { roles: Record<string, string> } } };
  const flat = (table: Record<string, unknown>, at: string[] = []): string[] => Object.entries(table).flatMap(([key, value]) =>
    typeof value === "object" && value !== null ? flat(value as Record<string, unknown>, [...at, key]) : [[...at, key].join(".")]);
  const paths = async (mode: string) => page.$$eval(`#theme-overrides [data-mode="${mode}"] tbody tr`, (list) => list.map((row) => row.querySelector("td")!.textContent));
  expect((await paths("day")).sort()).toEqual(flat(toml.roles).sort());
  expect((await paths("night")).sort()).toEqual([...new Set([...flat(toml.roles), ...flat(toml.modes.night.roles)])].sort());
  const night = await tableOf(page, "theme-overrides");
  expect(night.find(([path]) => path === "color.accent.default")).toEqual(["color.accent.default", "#0b5cad (sea)", "theme"]);
  await page.close();
}, 60_000);

test("the Theme page shows the contrast exceptions the build measured, and what the check finds, in full", async () => {
  const dir = project(CONFIG);
  // A grey for muted text reads below its floor on some surfaces; each pair it misses, which the build names, gets an exception.
  const theme = `${read(dir, "theme.toml").replace('corner.control = "6px"', 'corner.control = "6px"\ncolor.text.muted = "mid"').replace('sea = "#0b5cad" # the accent', 'sea = "#0b5cad" # the accent\nmid = "#777777"')}`;
  writeFileSync(join(dir, "theme.toml"), theme);
  const misses = [...new Set([...breacan(dir, "build").out.matchAll(/^color\.text\.muted \(#\w+\) reads [\d.]+:1 on (color\.[\w.-]+) /gm)].map((found) => found[1]!))];
  expect(misses.length).toBeGreaterThan(0);
  const exceptions = misses.map((bg, at) => `\n[contrast.exceptions.quiet-${at}]\nfg = "color.text.muted"\nbg = "${bg}"\nmin = 2\nwhy = "Muted text on ${bg}."\n`).join("");
  writeFileSync(join(dir, "theme.toml"), `${theme}${exceptions}`);
  const built = breacan(dir, "build");
  expect(built.exitCode).toBe(0);
  const printed = (writeFileSync(join(dir, "styles/tokens.css"), `${read(dir, "styles/tokens.css")}\n`), breacan(dir, "check").out.trim().split("\n").filter((line) => !line.startsWith("contrast exception ")));
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-contrast");
  expect(await page.$$eval("#theme-contrast li", (items) => items.map((each) => each.textContent))).toEqual(misses.map((bg, at) =>
    expect.stringMatching(new RegExp(`^quiet-${at}: color\\.text\\.muted on ${bg.replaceAll(".", "\\.")} may read 2:1, below its [\\d.]+:1 floor\\. It reads [\\d.]+:1 in \\w+\\. Muted text on ${bg.replaceAll(".", "\\.")}\\.$`))));
  // Each problem the check prints, once, under its kind.
  expect(await page.$$eval("#theme-check li", (items) => items.map((each) => each.textContent))).toEqual(printed.map((line) => line.replace(/^breacan: /, "")));
  expect(await page.$$eval("#theme-check h4", (items) => items.map((each) => each.textContent))).toEqual(["Files"]);
  await page.close();
}, 60_000);

test("when theme.toml does not build, the Theme page says why and each fact it cannot read says so", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-platforms");
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}\n[roles]\ncolor.nope = "sea"\n`);
  await page.waitForSelector('#check[data-count="build"]');
  expect(await page.textContent("#theme-check pre.build")).toContain("does not build");
  expect(await page.textContent("#theme-platforms .build")).toBe("Not read while theme.toml does not build.");
  // The other facts still draw: the modes come from the last good build.
  expect((await tableOf(page, "theme-mode-table")).length).toBe(2);
  await page.close();
}, 60_000);
