// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page, on the fixture, through the real CLI and Chrome: the bases, the modes, each platform's chain, dial
// and coverage, every output with the files its build wrote, and every value the theme sets over its base.
import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
// A derived colour, in the default mode and in night, so the page has a table of each kind to list.
const DERIVED = '\n[derived]\nsea-wash = { tint = "sea", over = "paper", amount = 0.16 }\n\n[modes.night.derived]\nsea-wash = { tint = "sea", over = "ink", amount = 0.3 }\n';
type Toml = Record<string, any>;
const flat = (table: Toml, at: string[] = []): string[] => Object.entries(table).flatMap(([key, value]) =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? flat(value, [...at, key]) : [[...at, key].join(".")]);
// What the theme's own file sets in a mode, derived from every table in it: the plain tables hold for every mode, and a mode's own
// tables replace the same path. Each row is its path and the table that holds it.
const expectedRows = (toml: Toml, mode: string, first: string) => {
  const tables = (scope: Toml, prefix: string) => [
    ...["palette", "roles", "components", "tokens", "fonts"].map((name): [string, string[]] => [`${prefix}${name}`, flat(scope[name] ?? {})]),
    ["derived", Object.keys(scope.derived ?? {})] as [string, string[]],
    ...Object.entries<Toml>(scope.platform ?? {}).flatMap(([platform, value]) => ["roles", "components", "tokens"].map((name): [string, string[]] => [`platform.${platform}.${name}`, flat(value[name] ?? {})])),
  ].map(([name, paths]): [string, string[]] => [prefix && name === "derived" ? `${prefix}derived` : name.startsWith("platform.") && prefix ? `${prefix}${name}` : name, paths]);
  const rows = new Map<string, [string, string]>();
  for (const [table, paths] of tables(toml, "")) for (const path of paths) rows.set(`${table}\0${path}`, [path, `[${table}]`]);
  if (mode !== first) for (const [table, paths] of tables(toml.modes[mode] ?? {}, `modes.${mode}.`)) for (const path of paths) rows.set(`${table.replace(`modes.${mode}.`, "")}\0${path}`, [path, `[${table}]`]);
  return [...rows.values()].sort((a, b) => a.join().localeCompare(b.join()));
};
// What studio shows of a line `breacan check` prints: studio rebuilds, so it does not tell the reader to run the build.
const plain = (line: string) => line.replace(/^breacan: /, "").replace(/[;,]?\s*(?:change the kit's inputs and )?run breacan build(?: to make it, then commit it)?\.?$/, "").trim();
const COLOURS = ROLES.filter((role) => role.type === "color" && !role.optional);
// A platform base's own table, as the coverage tests count it: a role by source, a published one resolved or not.
const covered = (table: Record<string, { source: string }>) => ["published", "derived", "judged", "kept"].map((source) => COLOURS.filter((role) => table[role.path]?.source === source).length);
const tableOf = (page: import("playwright-core").Page, id: string) => page.$$eval(`#${id} tbody tr`, (list) => list.map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent)));

test("the Theme page lists the bases, modes, each platform's chain, dial and coverage, every output with its files, and the values the theme sets", async () => {
  const dir = project(CONFIG);
  onMaterial(dir);
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}${DERIVED}`);
  const built = breacan(dir, "build");
  expect(built.exitCode, built.out).toBe(0);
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
  const shown = await page.$$eval("#theme-outputs li[data-output]", (items) => items.map((item) => [item.getAttribute("data-output"), [...item.querySelectorAll("a")].map((link) => [...link.childNodes].filter((node) => !(node instanceof Element && node.classList.contains("hint"))).map((node) => node.textContent).join(""))]));
  expect(await page.textContent("#theme-outputs a .hint")).toBe(" (opens in a new tab)");
  expect(shown).toEqual(receipt.writers.map((name) => [name, receipt.outputs.filter((each) => each.output === name).map((each) => each.path)]));
  expect(shown.map(([name]) => name)).toEqual(["css", "web", "md-sys", "material", "apple"]);
  for (const href of await page.$$eval("#theme-outputs a", (links) => links.map((link) => link.getAttribute("href")!))) {
    const response = await fetch(new URL(href, url));
    expect([href, response.status, await response.text()]).toEqual([href, 200, readFileSync(join(dir, decodeURIComponent(href.slice("/file/".length))), "utf8")]);
  }
  // A file the outputs did not write does not open.
  for (const path of ["theme.toml", "breacan.receipt.json", "..%2Ftheme.toml", "%E0%A4%A"]) expect([path, (await fetch(new URL(`/file/${path}`, url))).status]).toEqual([path, 404]);

  // Every value the theme sets over its base, mode by mode, derived from every table in theme.toml: none left out, none a base gives.
  const toml = Bun.TOML.parse(read(dir, "theme.toml")) as Toml;
  const listed = (mode: string) => page.$$eval(`#theme-overrides [data-mode="${mode}"] tbody tr`, (list) => list.map((row) => { const cells = [...row.querySelectorAll("td")]; return [cells[0]!.textContent!, cells[2]!.textContent!]; }));
  for (const mode of ["day", "night"]) expect((await listed(mode)).sort((a, b) => a.join().localeCompare(b.join())), mode).toEqual(expectedRows(toml, mode, "day"));
  expect(await page.$$eval("#theme-overrides caption", (list) => list.map((each) => each.textContent))).toEqual(["Values set for the mode day.", "Values set for the mode night."]);
  const cell = (mode: string, path: string) => page.$$eval(`#theme-overrides [data-mode="${mode}"] tbody tr`, (list, wanted) => list.map((row) => [...row.querySelectorAll("td")].map((each) => each.textContent)).find(([name]) => name === wanted), path);
  expect(await cell("day", "palette.sea")).toBeUndefined();
  expect(await cell("day", "sea")).toEqual(["sea", "#0b5cad", "[palette]"]);
  expect(await cell("night", "sea")).toEqual(["sea", "#6cb6ff", "[modes.night.palette]"]);
  expect((await cell("day", "sea-wash"))![2]).toBe("[derived]");
  expect((await cell("night", "sea-wash"))![2]).toBe("[modes.night.derived]");
  expect((await cell("night", "sea-wash"))![1]).toMatch(/^#[0-9a-f]{6}$/);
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

// Which platform each fixture output serves, as the config declares it; the rest serve none.
const PLATFORM_OF: Record<string, string | undefined> = { "md-sys": "material", material: "material", apple: "apple" };

test("the Theme page opens on the three layers with their counts, and sets each output file under the platform of the output that wrote it", async () => {
  const dir = project(CONFIG);
  onMaterial(dir);
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}${DERIVED}`);
  const built = breacan(dir, "build");
  expect(built.exitCode, built.out).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-layers");
  const receipt = JSON.parse(read(dir, "breacan.receipt.json")) as { contrast?: unknown[]; outputs: { path: string; output: string }[] };
  const filesOf = (...names: string[]) => receipt.outputs.filter((each) => names.includes(each.output)).length;
  const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;
  const text = (selector: string) => page.textContent(`#theme-layers ${selector}`);

  // Three steps, in order: the base chain and the roles it gives, the values theme.toml sets in each mode and its exceptions,
  // and each platform with its dial and the files its outputs write. The two role counts add up to every core role.
  expect(await page.$$eval("#theme-layers [data-layer]", (list) => list.map((each) => each.getAttribute("data-layer")))).toEqual(["base", "theme", "platforms"]);
  expect(await page.$$eval("#theme-layers h3", (list) => list.map((each) => each.textContent))).toEqual(["Starts from", "Your theme", "Platforms"]);
  expect(await text("#theme-layers-chain")).toBe("material ← neutral");
  const toml = Bun.TOML.parse(read(dir, "theme.toml")) as Toml;
  // Where the roles' values come from: the roles theme.toml's [roles] and [tokens] state are the theme's, and the rest the chain's,
  // which add up to every core role. A palette colour is no role, so [palette] and [derived] are counted apart.
  const roleSet = ROLES.filter((role) => [...flat(toml.roles ?? {}), ...flat(toml.tokens ?? {})].includes(role.path)).length;
  const palette = flat(toml.palette ?? {}).length + Object.keys(toml.derived ?? {}).length;
  expect(roleSet).toBeGreaterThan(0);
  expect(palette).toBeGreaterThan(0);
  const [fromBase, set] = [await text('[data-part="roles"]'), await text('[data-part="set"]')];
  expect(fromBase).toBe(`${plural(ROLES.length - roleSet, "role")} from material ← neutral`);
  expect(set).toBe(`${plural(roleSet, "role")} set, plus ${plural(palette, "palette colour")}`);
  expect(Number(fromBase!.match(/^\d+/)![0]) + Number(set!.match(/^\d+/)![0])).toBe(ROLES.length);
  expect(await text('[data-part="values"]')).toBe(["day", "night"].map((mode) => `${mode}: ${plural(expectedRows(toml, mode, "day").length, "value")}`).join(", "));
  expect(await text('[data-part="exceptions"]')).toBe(plural(receipt.contrast?.length ?? 0, "contrast exception"));
  expect(await page.$$eval("#theme-layers [data-platform]", (list) => list.map((each) => [each.getAttribute("data-platform"), each.textContent]))).toEqual([
    ["material", `material: no dial, ${plural(filesOf("md-sys", "material"), "file")}`],
    ["apple", `apple: dial tinted, keep type, take none, ${plural(filesOf("apple"), "file")}`],
    ["", `web: as is, it draws your theme with no platform, ${plural(filesOf("web"), "file")}`],
  ]);
  // Each title leads to the section that holds its detail.
  for (const [layer, section] of [["base", "bases"], ["theme", "overrides"], ["platforms", "platforms"]]) {
    await page.click(`#theme-layers [data-layer="${layer}"] h3 a`);
    expect(await page.evaluate(() => document.activeElement?.id), layer).toBe(`theme-${section}-heading`);
  }

  // Every file sits under the output that wrote it, as the receipt names the writer, and that output under the platform it serves.
  expect(await page.$$eval("#theme-outputs .group h4", (list) => list.map((each) => each.textContent))).toEqual(["Your theme", "Material platform", "Apple platform"]);
  const placed = await page.$$eval("#theme-outputs a", (links) => links.map((link) => [decodeURIComponent(link.getAttribute("href")!.slice("/file/".length)), link.closest("li[data-output]")!.getAttribute("data-output"), link.closest(".group")!.getAttribute("data-layer")]));
  expect(placed.length).toBe(receipt.outputs.length);
  for (const { path, output } of receipt.outputs) expect(placed.find(([file]) => file === path), path).toEqual([path, output, PLATFORM_OF[output] ?? "theme"]);
  // The platform the page groups by is the one the output's own part declares.
  const served = Object.fromEntries(((await (await fetch(new URL("/api/theme", url))).json()) as { outputs: { name: string; platform?: string }[] }).outputs.map((each) => [each.name, each.platform]));
  expect(served).toEqual({ css: undefined, web: undefined, "md-sys": "material", material: "material", apple: "apple" });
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
  expect(await page.textContent('#theme-layers [data-part="exceptions"]')).toBe(`${misses.length} contrast exception${misses.length === 1 ? "" : "s"}`);
  // Each problem the check prints, once, under its kind.
  expect(await page.$$eval("#theme-check li", (items) => items.map((each) => each.textContent))).toEqual(printed.map(plain));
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
  // The page says it without telling the reader to run the build.
  const page = await open(url);
  expect(await page.getAttribute("#check", "data-count")).toBe("1");
  await page.click("#check");
  await page.waitForSelector("#theme-overrides");
  expect(await page.$$eval("#theme-check .problems li", (items) => items.map((each) => each.textContent))).toEqual(printed.map(plain));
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
  expect(lines.filter((line) => line.startsWith("On ")).every((line) => /^On color\.[\w.-]+, needs 4\.5:1: .+\.$/.test(line))).toBe(true);
  // Each place has its own ratio, as the check prints it: apple reads the same colours differently from material.
  const printedRatio = (place: string, surface: string) => {
    const block = failed.out.replaceAll("breacan: ", "").split(/\n(?=the mode )/).find((each) => each.startsWith(`the mode ${place} does not hold:`));
    return block!.match(new RegExp(`^color\\.text\\.muted \\(#\\w+\\) reads ([\\d.]+):1 on color\\.surface\\.${surface} `, "m"))?.[1];
  };
  const surfaceLine = lines.find((line) => line.startsWith("On color.surface.default"))!;
  for (const [place, label] of [['"day"', "day"], ['"day" of the platform material', "day (material)"], ['"day" of the platform apple', "day (apple)"]]) {
    expect(surfaceLine, label).toContain(`${label} ${printedRatio(place!, "default")}:1`);
  }
  expect(new Set(["day", "day (material)", "day (apple)"].map((label) => surfaceLine.match(new RegExp(`${label.replace(/[()]/g, "\\$&")} ([\\d.]+):1`))![1])).size).toBeGreaterThan(1);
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
  // The Check section says the edit once; the outputs say nothing more about it, and nothing tells the reader to run the build.
  expect(await page.$$eval("#theme-check li", (items) => items.map((each) => each.textContent))).toEqual(["theme.toml changed since the last build"]);
  expect(await page.$$eval("#theme-outputs .build", (items) => items.length)).toBe(0);
  expect(await page.innerText("#theme")).not.toContain("run breacan build");
  await page.setViewportSize({ width: 390, height: 800 });
  // No line breaks inside a name: a break falls at a space, a dot, a slash or a bracket.
  const midword = await page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.getElementById("theme")!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const range = document.createRange();
      let top: number | undefined;
      for (let at = 0; at < node.data.length; at++) {
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        const rect = range.getClientRects()[0];
        if (!rect || rect.width === 0) continue;
        if (top !== undefined && rect.top > top + 2 && at > 0 && /[A-Za-z0-9-]/.test(node.data[at - 1]!) && /[A-Za-z0-9-]/.test(node.data[at]!)) found.push(node.data.slice(Math.max(0, at - 8), at + 8));
        top = rect.top;
      }
    }
    return found;
  });
  expect(midword).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.close();
}, 60_000);

test("a role link opens the Palette page on that role's field, and Rebuild writes an output edited by hand again", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-overrides");
  const day = (name: string) => page.locator('#theme-overrides [data-mode="day"] a', { hasText: new RegExp(`^${name.replaceAll(".", "\\.")}$`) });
  await day("color.accent.default").click();
  await page.waitForSelector("#editor:not([hidden])");
  // The field of the role in that row has the focus, not the top of the page.
  await page.waitForFunction((name) => document.activeElement?.getAttribute("aria-label") === name, "color.accent.default");
  expect(await page.evaluate(() => document.activeElement!.tagName)).toBe("SELECT");
  // A role in a group the page keeps folded: the group opens, and the field has the focus.
  await page.goto(`${url}#view=theme`);
  await page.waitForSelector("#theme-overrides");
  expect(await page.evaluate(() => [...document.querySelectorAll("#editor [data-role]")].find((row) => (row as HTMLElement).dataset.role === "corner.control")?.closest("details")?.open)).toBe(false);
  await day("corner.control").click();
  await page.waitForFunction((name) => document.activeElement?.getAttribute("aria-label") === name, "corner.control");
  expect(await page.evaluate(() => document.activeElement!.closest("details")!.open)).toBe(true);
  expect(await page.evaluate(() => { const rect = document.activeElement!.getBoundingClientRect(); return rect.width > 0 && rect.height > 0; })).toBe(true);
  // A palette colour's link focuses its own field.
  await page.goto(`${url}#view=theme`);
  await page.waitForSelector("#theme-overrides");
  await day("sea").click();
  await page.waitForFunction(() => document.activeElement?.id === "palette-sea");
  // A hand edit to an output: Check says it once, and Rebuild puts the file back.
  writeFileSync(join(dir, "styles/tokens.css"), `${read(dir, "styles/tokens.css")}\n`);
  await page.goto(`${url}#view=theme`);
  await page.reload();
  await page.waitForSelector("#theme-rebuild");
  expect(await page.$$eval("#theme-check li", (items) => items.map((each) => each.textContent))).toEqual(["styles/tokens.css was edited by hand"]);
  await page.click("#theme-rebuild");
  // The build reloads the page's facts, and Check now passes.
  await page.waitForFunction(() => document.getElementById("theme-check")?.textContent?.includes("Check passes"));
  expect(breacan(dir, "check").exitCode).toBe(0);
  await page.waitForSelector('#check[data-count="0"]');
  await page.close();
}, 60_000);

test("a rebuild comes only from the studio page", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const post = (headers: Record<string, string>) => fetch(new URL("/api/rebuild", url), { method: "POST", headers, body: "{}" });
  expect((await post({ "Content-Type": "application/json" })).status).toBe(403);
  expect((await post({ "Content-Type": "application/json", Origin: "http://evil.example" })).status).toBe(403);
  expect((await post({ "Content-Type": "application/json", Origin: url.slice(0, -1) })).status).toBe(200);
});

test("studio opens on a theme.toml that does not parse, or names a base that is missing, and the Theme page says why", async () => {
  for (const [broken, reason] of [["[roles\n", /theme\.toml does not build, and no build has drawn yet: .+/], ['name = "harbour"\nbase = "nowhere"\n', /no build has drawn yet: .*nowhere/]] as const) {
    const dir = project(CONFIG);
    writeFileSync(join(dir, "theme.toml"), broken);
    const { url } = await studio(dir);
    const page = await open(`${url}#view=theme`);
    await page.waitForSelector("#theme-modes");
    expect(await page.getAttribute("#check", "data-count")).toBe("build");
    expect(await page.textContent("#theme-check pre.build")).toMatch(reason);
    expect(await page.textContent("#status")).toContain("does not build");
    // A text that does not parse has no modes or values to list, and the page says so rather than "none".
    if (broken.startsWith("[roles")) {
      expect(await page.textContent("#theme-modes")).toContain("Not read while theme.toml does not parse.");
      expect(await page.textContent("#theme-overrides")).toContain("Not read while theme.toml does not parse.");
      expect(await page.textContent("#theme-overrides")).not.toContain("The theme sets none.");
      expect(await page.$("#theme-mode-table")).toBeNull();
    }
    // Fixed on disk, studio builds it, and the page has facts again.
    writeFileSync(join(dir, "theme.toml"), read(project(CONFIG), "theme.toml"));
    await page.waitForSelector('#check[data-count="0"]', { timeout: 30_000 });
    await page.close();
  }
}, 90_000);

test("before the first build, each output says there is no receipt once, and Check names it once", async () => {
  const dir = project(CONFIG);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-overrides");
  expect(await page.$$eval("#theme-check li", (items) => items.map((each) => each.textContent))).toEqual(["breacan.receipt.json is missing"]);
  // Each output has no files to list, and the line above is not said again under each of them.
  expect(await page.$$eval("#theme-outputs .build", (items) => items.length)).toBe(0);
  expect(await page.$$eval("#theme-outputs li[data-output] a", (items) => items.length)).toBe(0);
  await page.close();
}, 60_000);

test("a failure in night only links its summary to night's Palette page", async () => {
  const dir = project(CONFIG);
  // Dark grey muted text on night's dark surfaces misses its floor in night alone.
  const theme = read(dir, "theme.toml").replace('[modes.night.roles]', '[modes.night.roles]\ncolor.text.muted = "dim"').replace('[modes.night.palette]', '[modes.night.palette]\ndim = "#333333"');
  writeFileSync(join(dir, "theme.toml"), theme);
  expect(breacan(dir, "check").out).not.toContain('the mode "day"');
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-check details.contrast");
  expect(await page.getAttribute("#theme-check summary a", "href")).toBe("#view=palette&mode=night");
  await page.close();
}, 60_000);

test("/file never holds a request open on a pipe the receipt lists, and refuses it", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  rmSync(join(dir, "styles/tokens.css"));
  expect(Bun.spawnSync(["mkfifo", join(dir, "styles/tokens.css")]).exitCode).toBe(0);
  const { url } = await studio(dir);
  expect((await fetch(new URL("/file/styles/tokens.css", url), { signal: AbortSignal.timeout(10_000) })).status).toBe(404);
  const outputs = await (await fetch(new URL("/api/theme", url), { signal: AbortSignal.timeout(10_000) })).json() as { outputs: { name: string; files?: string[]; error?: string }[] };
  const css = outputs.outputs.find((each) => each.name === "css")!;
  expect(css.files).toEqual([]);
  expect(css.error).toContain("styles/tokens.css for the output \"css\", which is not a regular file");
}, 60_000);

test("every read of the state is the check as it stands: a tree that changes under it is never answered from an earlier read", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const state = async () => ((await (await fetch(new URL("/api/state", url))).json()) as { problems: { message: string }[] }).problems.map((each) => each.message);
  const printed = () => breacan(dir, "check").out.trim().split("\n").map((line) => line.replace(/^breacan: /, "")).filter((line) => line && !line.endsWith("does not hold:"));
  expect(await state()).toEqual([]);
  // A file edited by hand, then put back: each read agrees with the check at that moment.
  const before = read(dir, "styles/tokens.css");
  writeFileSync(join(dir, "styles/tokens.css"), `${before}\n`);
  expect(await state()).toEqual(printed());
  expect((await state()).length).toBe(1);
  writeFileSync(join(dir, "styles/tokens.css"), before);
  expect(await state()).toEqual([]);
  // The theme names a kit that is not there, then it is, then it breaks a contrast floor: the read has every problem each time.
  writeFileSync(join(dir, "theme.toml"), read(dir, "theme.toml").replace('name = "harbour"\n', 'name = "harbour"\nbase = "./kit/theme.toml"\n'));
  // Studio rebuilds when theme.toml changes: wait until it has tried and failed, so it does not build the kit that comes next.
  for (let waited = 0; ((await (await fetch(new URL("/api/state", url))).json()) as { problem?: string }).problem === undefined; waited++) { expect(waited).toBeLessThan(100); await Bun.sleep(100); }
  const missing = await state();
  expect(missing).toEqual(printed());
  mkdirSync(join(dir, "kit"), { recursive: true });
  writeFileSync(join(dir, "kit/theme.toml"), 'name = "kit"\n');
  const withKit = await state();
  expect(withKit).toEqual(printed());
  expect(withKit).not.toEqual(missing);
  writeFileSync(join(dir, "kit/theme.toml"), 'name = "kit"\n\n[palette]\ngrey = "#777777"\n\n[roles]\ncolor.text.muted = "grey"\n');
  const broken = printed();
  expect(broken.length).toBeGreaterThan(withKit.length + 10);
  expect(await state()).toEqual(broken);
}, 60_000);

test("a kit created where theme.toml names one changes what studio reports, with theme.toml untouched", async () => {
  const dir = project(CONFIG);
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml").replace('name = "harbour"\n', 'name = "harbour"\nbase = "./kit/theme.toml"\n')}`);
  const { url } = await studio(dir);
  const state = async () => (await (await fetch(new URL("/api/state", url))).json()) as { problems: { kind: string; message: string }[] };
  const missing = await state();
  expect(missing.problems).toHaveLength(1);
  expect(missing.problems[0]!.message).toContain("kit");
  // The kit appears. The same read now finds the theme, and says what `breacan check` says.
  mkdirSync(join(dir, "kit"), { recursive: true });
  writeFileSync(join(dir, "kit/theme.toml"), 'name = "kit"\n');
  const printed = breacan(dir, "check").out.trim().split("\n").map((line) => line.replace(/^breacan: /, ""));
  expect(printed.join("\n")).not.toBe(missing.problems[0]!.message);
  expect((await state()).problems.map((each) => each.message)).toEqual(printed);
}, 60_000);

test("the badge counts what breacan check prints after the config is edited, not what the config said at start", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const state = async () => (await (await fetch(new URL("/api/state", url))).json()) as { problems: { message: string }[] };
  expect((await state()).problems).toEqual([]);
  // The css output moves: the tree no longer matches, and the check says so, in a process that read the old config.
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG.replace('path: "styles/tokens.css"', 'path: "styles/other.css"'));
  const printed = breacan(dir, "check").out.trim().split("\n").map((line) => line.replace(/^breacan: /, ""));
  expect(printed.length).toBeGreaterThan(1);
  expect((await state()).problems.map((each) => each.message)).toEqual(printed);
  const page = await open(`${url}#view=theme`);
  expect(await page.getAttribute("#check", "data-count")).toBe(String(printed.length));
  // A config that does not load is what the check reports, and a fixed one clears it.
  writeFileSync(join(dir, "breacan.config.ts"), "export default {;");
  const broken = breacan(dir, "check");
  expect((await state()).problems.map((each) => each.message)).toEqual(broken.out.trim().split("\n").map((line) => line.replace(/^breacan: /, "")));
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG);
  expect((await state()).problems).toEqual([]);
  await page.close();
}, 60_000);
