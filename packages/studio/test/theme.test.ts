// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page, on the fixture, through the real CLI and Chrome: the bases, the modes, each platform's chain, dial
// and coverage, every output with the files its build wrote, and every value the theme sets over its base.
import { expect, test } from "bun:test";
import { readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ROLES } from "breacan";
import { rows as appleRows } from "../../apple/src/index.ts";
import material from "../../material/mapping.json" with { type: "json" };
import { attempt } from "../src/views/theme/server.ts";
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
    ["material", ...covered(material.roles).map(String), String(COLOURS.length), "none", "material ← neutral"],
    ["apple", ...covered(appleRows).map(String), String(COLOURS.length), "dial: tinted, keep: type, take: none", "apple ← neutral"],
  ]);
  // Each term the counts use is said in a plain line.
  expect(await page.$$eval("#theme-legend dt", (terms) => terms.map((each) => each.textContent))).toEqual(["Published", "Derived", "Judged", "Kept"]);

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
  // The night rows come from the night table: its own value for a role it sets, and the table that holds each value.
  const night = await page.$$eval('#theme-overrides [data-mode="night"] tbody tr', (list) => list.map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent)));
  expect(night.find(([path]) => path === "color.accent.default")).toEqual(["color.accent.default", "#6cb6ff (sea)", "[roles]"]);
  expect(night.find(([path]) => path === "color.on-accent.default")).toEqual(["color.on-accent.default", "#1b2430 (ink)", "[modes.night.roles]"]);
  const day = await page.$$eval('#theme-overrides [data-mode="day"] tbody tr', (list) => list.map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent)));
  expect(day.find(([path]) => path === "color.on-accent.default")).toEqual(["color.on-accent.default", "#f7f9fb (paper)", "[roles]"]);
  // A role links to the Palette page in its mode.
  expect(await page.getAttribute('#theme-overrides [data-mode="night"] tbody tr a', "href")).toBe("#view=palette&mode=night");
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

// The fixture with a component token, a platform's own role and a night-only role set, so the page has them to list.
const MORE = '\n[components]\ncomp.button.root.corner = "4px"\n\n[platform.material.roles]\n"md.sys.color.surface-container-lowest" = "#fafafa"\n\n[modes.night.components]\ncomp.button.root.corner = "8px"\n';

test("the Theme page lists the component and platform values the theme sets, each in its own table", async () => {
  const dir = project(CONFIG);
  onMaterial(dir);
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}${MORE}`);
  const built = breacan(dir, "build");
  expect(built.exitCode, built.out).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-overrides");
  const rows = (mode: string) => page.$$eval(`#theme-overrides [data-mode="${mode}"] tbody tr`, (list) => list.map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent)));
  expect(await rows("day")).toEqual(expect.arrayContaining([
    ["comp.button.root.corner", "4px", "[components]"],
    ["md.sys.color.surface-container-lowest", "#fafafa", "[platform.material.roles]"],
  ]));
  // Night's own component value replaces day's, and says which table holds it.
  expect(await rows("night")).toEqual(expect.arrayContaining([["comp.button.root.corner", "8px", "[modes.night.components]"]]));
  expect((await rows("night")).filter(([path]) => path === "comp.button.root.corner")).toHaveLength(1);
  // A component token links to its part in the inspector, in its mode.
  expect(await page.getAttribute('#theme-overrides [data-mode="night"] a[href*="view=component"]', "href")).toBe("#view=component&name=button&part=root&mode=night");
  await page.close();
}, 60_000);

test("/file opens only a file inside the project: not a path the receipt names outside it, and not a link that leads out", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  writeFileSync(join(dir, "../secret.txt"), "the secret");
  const outside = join(dir, "../secret.txt");
  // A receipt marked building that lists a sibling file and a link to it, as an edited or foreign receipt could.
  const held = JSON.parse(read(dir, "breacan.receipt.json"));
  symlinkSync(outside, join(dir, "link.txt"));
  held.outputs.push({ path: "../secret.txt", sha256: "0", output: "css" }, { path: "link.txt", sha256: "0", output: "css" });
  held.building = true;
  writeFileSync(join(dir, "breacan.receipt.json"), JSON.stringify(held));
  const { url } = await studio(dir);
  for (const path of ["..%2Fsecret.txt", "../secret.txt", "link.txt"]) {
    const response = await fetch(new URL(`/file/${path}`, url));
    expect([path, response.status, await response.text()]).toEqual([path, 404, "Not found"]);
  }
  // A file inside the project that the receipt lists still opens.
  expect((await fetch(new URL("/file/styles/tokens.css", url))).status).toBe(200);
}, 60_000);

test("a fact that fails with a thrown string keeps the string, so no page reads the failure as an empty answer", async () => {
  expect(await attempt(() => Promise.reject("the sea is dry"))).toEqual({ error: "the sea is dry" });
  expect(await attempt(() => Promise.reject(new Error("the sea is deep")))).toEqual({ error: "the sea is deep" });
});

test("the badge and the Theme page read the check afresh, so a file edited by hand shows without a build", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const before = await (await fetch(new URL("/api/state", url))).json() as { problems: unknown[] };
  expect(before.problems).toEqual([]);
  writeFileSync(join(dir, "styles/tokens.css"), `${read(dir, "styles/tokens.css")}\n`);
  const printed = breacan(dir, "check").out.trim().split("\n").map((line) => line.replace(/^breacan: /, ""));
  const after = await (await fetch(new URL("/api/state", url))).json() as { problems: { message: string }[] };
  expect(after.problems.map((each) => each.message)).toEqual(printed);
  const page = await open(url);
  expect(await page.getAttribute("#check", "data-count")).toBe("1");
  await page.click("#check");
  await page.waitForSelector("#theme-overrides");
  expect(await page.$$eval("#theme-check .problems li", (items) => items.map((each) => each.textContent))).toEqual(printed);
  await page.close();
}, 60_000);

// A grey for muted text reads below the floor of its role, and the components that read it fail with it.
const FAILING = (dir: string) => read(dir, "theme.toml").replace('corner.control = "6px"', 'corner.control = "6px"\ncolor.text.muted = "mid"').replace('sea = "#0b5cad" # the accent', 'sea = "#0b5cad" # the accent\nmid = "#777777"');

test("studio opens on a theme that misses a contrast floor, and the Theme page groups the pairs, folded, each linked", async () => {
  const dir = project(CONFIG);
  onMaterial(dir);
  writeFileSync(join(dir, "theme.toml"), FAILING(dir));
  const failed = breacan(dir, "check");
  expect(failed.exitCode).toBe(1);
  const raw = failed.out.trim().split("\n").filter((line) => / reads [\d.]+:1 on /.test(line));
  expect(raw.length).toBeGreaterThan(20);
  // No earlier build exists, and studio still starts.
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-modes");
  expect(await page.getAttribute("#check", "data-count")).toBe("build");
  // The build's message says it in one line, not as the wall of pairs.
  const message = (await page.textContent("#theme-check pre.build"))!;
  expect(message.split("\n")).toHaveLength(1);
  expect(message).toContain("no build has drawn yet");
  // One folded group for the role, however many places the pair fails in, with the places named.
  expect(await page.$$eval("#theme-check details.contrast", (list) => list.map((each) => [each.getAttribute("data-role"), (each as HTMLDetailsElement).open]))).toEqual([["color.text.muted", false]]);
  const lines = await page.$$eval("#theme-check details.contrast .pairs > li", (items) => items.map((each) => each.textContent!));
  expect(lines.length).toBeLessThan(raw.length / 2);
  expect(lines.filter((line) => line.startsWith("On ")).every((line) => /^On color\.[\w.-]+: [\d.]+:1, needs 4\.5:1 \(.+\)\.$/.test(line))).toBe(true);
  expect(lines.some((line) => line.includes("(material)") && line.includes("(apple)"))).toBe(true);
  // The role links to the Palette page, and a component part it reaches to the inspector.
  expect(await page.getAttribute("#theme-check summary a", "href")).toBe("#view=palette&mode=day");
  expect(await page.$$eval('#theme-check .pairs a[href*="view=component"]', (links) => links.map((each) => each.getAttribute("href")))).toEqual(expect.arrayContaining(["#view=component&name=text-field&part=placeholder&mode=day"]));
  // The frames say there is no build to show yet, and why.
  await page.goto(`${url}#view=screen&name=sign-in`);
  await page.reload();
  const drawn = await (await (await page.waitForSelector('iframe[data-renderer="web"]'))!.contentFrame())!.waitForSelector("body[data-error]");
  expect(await drawn.textContent()).toContain("No build has drawn yet");
  await page.close();
}, 60_000);

test("an error the outputs share is said once above the list, and a narrow page breaks no heading mid-word", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}\n# edited\n`);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-overrides");
  expect(await page.$$eval("#theme-outputs .build", (items) => items.map((each) => each.textContent))).toEqual([expect.stringContaining("theme.toml changed since the last build")]);
  expect(await page.$$eval("#theme-outputs li[data-output] > .build", (items) => items.length)).toBe(0);
  await page.setViewportSize({ width: 390, height: 800 });
  // Every header cell and heading sits on one line, whole words only.
  const broken = await page.$$eval("#theme th, #theme h2, #theme h3, #theme h4", (cells) => cells.filter((cell) => {
    const range = document.createRange();
    range.selectNodeContents(cell);
    return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size > 1;
  }).map((cell) => cell.textContent));
  expect(broken).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.close();
}, 60_000);
