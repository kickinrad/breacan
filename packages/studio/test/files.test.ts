// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Files place, through the real CLI and Chrome: a card for each output in its group, each with what it is for,
// whether its files are current, and its files, an app's each with the platforms it runs on; and no controls.
import { expect, test } from "bun:test";
import { mkdirSync, renameSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { breacan, browser, here, open, project, read, setup, studio, tokyoKit } from "./harness.ts";

setup();

// An addon of the project's own: a tool, and an app on iOS and Android with a file for each.
const BRAND = `import { defineAddon, defineOutput } from "breacan";
export default defineAddon({ name: "brand", parts: [defineOutput({
  name: "brand", group: "tools", summary: "The brand colour as a TypeScript module.",
  write: () => [{ path: "src/brand.ts", content: "export const brand = 1;\\n" }],
}), defineOutput({
  name: "phone", title: "Phone", group: "apps", platforms: ["ios", "android"],
  write: ({ platforms }) => Object.keys(platforms).map((platform) => ({ path: \`src/phone/tokens.\${platform}.ts\`, content: "export {};\\n" })),
})] });
`;
const CONFIG = `import { defineConfig } from "breacan";
import web from "breacan/web";
import dtcg from "breacan/dtcg";
import designMd from "@breacan/design-md";
import studio from "@breacan/studio";
import brand from "./design/brand.ts";

export default defineConfig({
  addons: [web, dtcg, designMd, brand, studio],
  options: { web: { path: "styles" } },
});
`;
// The fixture with a tool, an agent output and the project's own outputs.
const full = () => {
  const dir = project(CONFIG);
  mkdirSync(join(dir, "design"));
  writeFileSync(join(dir, "design/brand.ts"), BRAND);
  symlinkSync(join(here, "../../design-md"), join(dir, "node_modules/@breacan/design-md"));
  return dir;
};

const card = (page: Page, output: string) => page.locator(`#files article[data-output="${output}"]`);
const groups = (page: Page) => page.$$eval("#files section.group", (list) => list.map((each) => [each.querySelector("h3")!.textContent, [...each.querySelectorAll("article")].map((one) => one.dataset.output)]));

test("Files has a card for each output in its group, with what it is for, its state and its files, and an app's file names its platform", async () => {
  const dir = full();
  // Before a build, no output has files.
  const { url } = await studio(dir);
  const page = await open(`${url}#view=files`);
  await page.waitForSelector("#files article");
  expect(await groups(page)).toEqual([["Your apps", ["web", "phone"]], ["Tools", ["dtcg", "brand"]], ["Agents", ["design-md"]]]);
  expect(await page.$$eval("#files article h4", (list) => list.map((each) => each.textContent))).toEqual(["Web", "Phone", "DTCG tokens", "brand", "DESIGN.md"]);
  expect(await card(page, "brand").locator(".state").textContent()).toBe("Not built");
  expect(await card(page, "brand").locator(".summary").textContent()).toBe("The brand colour as a TypeScript module.");
  expect(breacan(dir, "build").exitCode).toBe(0);
  await page.reload();
  await page.waitForSelector("#files article .list");
  expect(await card(page, "brand").locator(".state").textContent()).toBe("Current");
  expect(await card(page, "brand").locator(".list a").allTextContents()).toEqual(["src/brand.ts"]);
  // A file opens as plain text, from the receipt.
  expect(await card(page, "brand").locator(".list a").getAttribute("href")).toBe("/file/src/brand.ts");
  // An app's file names the platform it runs on: the one its name holds, else each the output runs on. A tool's names none.
  const files = (output: string) => card(page, output).locator(".list li").evaluateAll((list) => list.map((each) => [each.querySelector("a")!.textContent, each.querySelector(".platforms")?.textContent ?? null]));
  expect(await files("phone")).toEqual([["src/phone/tokens.android.ts", "Android"], ["src/phone/tokens.ios.ts", "iOS"]]);
  expect(await files("web")).toContainEqual(["styles/tokens.css", "Web"]);
  expect((await files("brand"))[0]![1]).toBeNull();
  // A file that differs from the receipt reads out of date.
  writeFileSync(join(dir, "src/brand.ts"), "export const brand = 2;\n");
  await page.reload();
  await page.waitForSelector("#files article");
  expect(await card(page, "brand").locator(".state").textContent()).toBe("Out of date");
  // The cards hold no controls.
  expect(await page.$$eval("#files :is(button, input, select, textarea, iframe)", (list) => list.length)).toBe(0);
  await page.close();
}, 90_000);

// Every colour option of mealie and obsidian, each the fixture's accent.
const COLOURS = (names: string[]) => names.map((name) => `"${name}": "sea"`).join(", ");
const THEMES = `import { defineConfig } from "breacan";
import web from "breacan/web";
import mealie from "@breacan/mealie";
import obsidian from "@breacan/obsidian";
import studio from "@breacan/studio";
export default defineConfig({
  addons: [web, mealie, obsidian, studio],
  options: {
    web: { path: "styles", components: false },
    "@breacan/mealie": { path: "ports/harbour", ${COLOURS(["primary", "accent", "secondary", "success", "info", "warning", "error", "stars", "surface", "surface-container-low", "surface-container", "surface-container-high", "surface-container-highest", "on-surface", "on-surface-variant"])} },
    "@breacan/obsidian": { path: "ports/harbour", font: "monospace", ${COLOURS(["surface-container", "surface-container-low", "surface-container-high", "surface-container-highest", "on-surface", "on-surface-variant", "on-surface-muted", "comment", "primary", "secondary", "tertiary", "error"])} },
  },
});
`;

test("Mealie and Obsidian list under App themes", async () => {
  const dir = project(THEMES);
  for (const name of ["mealie", "obsidian"]) symlinkSync(join(here, "../..", name), join(dir, `node_modules/@breacan/${name}`));
  const { url } = await studio(dir);
  const page = await open(`${url}#view=files`);
  await page.waitForSelector("#files article");
  expect(await groups(page)).toEqual([["Your apps", ["web"]], ["App themes", ["mealie", "obsidian"]]]);
  await page.close();
});

test("Tokyo Material's Web card shows its CSS at once and folds its fonts behind one closed disclosure a keyboard opens", async () => {
  const dir = tokyoKit();
  // The fixture leaves components.css out, as the old kit did; this card holds the three stylesheets.
  const config = read(dir, "breacan.config.ts");
  expect(config).toContain(", components: false");
  writeFileSync(join(dir, "breacan.config.ts"), config.replace(", components: false", ""));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=files`);
  await page.waitForSelector("#files article");
  const apps = await page.$$eval('#files section[data-group="apps"] article h4', (list) => list.map((each) => each.textContent!));
  expect(apps.filter((title) => /web|css/i.test(title))).toEqual(["Web"]);
  const web = card(page, "web");
  for (const name of ["tokyo-material.css", "md-sys.css", "components.css"]) expect(await web.locator(`a:text-is("docs/playground/${name}")`).isVisible()).toBe(true);
  // Every font file, and no other, sits in the one disclosure, which names how many it holds.
  const fonts = web.locator("details", { has: page.locator("summary", { hasText: "font file" }) });
  const inside = await fonts.locator("li a").allTextContents();
  const all = await web.locator("li a").allTextContents();
  expect(inside.length).toBeGreaterThan(1);
  expect(inside).toEqual(all.filter((path) => path.startsWith("docs/playground/fonts/")));
  expect(all.slice(-inside.length)).toEqual(inside);
  expect(await web.locator("details").count()).toBe(1);
  const summary = fonts.locator("summary");
  expect(await summary.textContent()).toBe(`${inside.length} font files`);
  expect([await fonts.getAttribute("open"), await fonts.locator("li").first().isVisible()]).toEqual([null, false]);
  // The summary is a disclosure by that name, reached by Tab from the last file above it and opened by Enter.
  expect(await web.ariaSnapshot()).toContain(`${inside.length} font files`);
  await web.locator("ul.list a").nth(all.length - inside.length - 1).focus();
  await page.keyboard.press("Tab");
  expect(await summary.evaluate((each) => each === document.activeElement)).toBe(true);
  await page.keyboard.press("Enter");
  expect(await fonts.locator("li").first().isVisible()).toBe(true);
  await page.close();
}, 90_000);

// Outputs that write nothing, one beside an output with files and one alone in its group, and one that is not Web whose
// files sit under fonts/ folders.
const QUIET = `import { defineAddon, defineOutput } from "breacan";
const file = (path) => ({ path, content: "x\\n" });
export default defineAddon({ name: "quiet", parts: [
  defineOutput({ name: "silent", group: "tools", write: () => [] }),
  defineOutput({ name: "mute", group: "themes", write: () => [] }),
  defineOutput({ name: "typed", group: "tools", write: () => ["dist/fonts/readme.md", "dist/fonts/one.woff2", "dist/type.css"].map(file) }),
] });
`;

test("an output that writes no file has no card, nor its group, and only the Web card folds fonts", async () => {
  const dir = project(`import { defineConfig } from "breacan";
import studio from "@breacan/studio";
import quiet from "./quiet.ts";
export default defineConfig({ addons: [quiet, studio] });
`);
  writeFileSync(join(dir, "quiet.ts"), QUIET);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=files`);
  await page.waitForSelector("#files article");
  expect(await groups(page)).toEqual([["Tools", ["typed"]]]);
  // The top file first, then the nested ones; a fonts/ folder or a font's extension on another output folds nothing.
  expect(await card(page, "typed").locator("a").allTextContents()).toEqual(["dist/type.css", "dist/fonts/one.woff2", "dist/fonts/readme.md"]);
  expect(await card(page, "typed").locator("details").count()).toBe(0);
  await page.close();
}, 60_000);

for (const width of [1440, 390]) {
  test(`at ${width} wide, the Files page fits the screen`, async () => {
    const dir = full();
    expect(breacan(dir, "build").exitCode).toBe(0);
    const { url } = await studio(dir);
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(`${url}#view=files`);
    await page.waitForSelector("#files article .list");
    // Nothing scrolls sideways: not the page, not the place's column.
    expect(await page.evaluate(() => [document.documentElement, ...document.querySelectorAll<HTMLElement>(".views > section:not([hidden])")].every((each) => each.scrollWidth <= each.clientWidth + 1))).toBe(true);
    await page.close();
  });
}

test("the Web card folds the files of the fonts folder the project names", async () => {
  const dir = tokyoKit();
  const config = read(dir, "breacan.config.ts");
  expect(config).toContain(", components: false");
  writeFileSync(join(dir, "breacan.config.ts"), config.replace(", components: false", ', fonts: "type-assets"'));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=files`);
  await page.waitForSelector("#files article .list");
  const web = card(page, "web");
  const all = await web.locator("li a").allTextContents();
  const named = all.filter((path) => path.startsWith("docs/playground/type-assets/"));
  expect(named.length).toBeGreaterThan(1);
  const fonts = web.locator("details", { has: page.locator("summary", { hasText: "font file" }) });
  expect(await fonts.locator("li a").allTextContents()).toEqual(named);
  expect(await web.locator("summary").allTextContents()).toEqual([`${named.length} font files`]);
  await page.close();
}, 90_000);

test("a fonts folder that is the Web output's own folds no stylesheet", async () => {
  const dir = tokyoKit();
  const config = read(dir, "breacan.config.ts");
  expect(config).toContain(", components: false");
  writeFileSync(join(dir, "breacan.config.ts"), config.replace(", components: false", ', fonts: "."'));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const { groups } = await (await fetch(`${url}api/files`)).json();
  const files = groups.flatMap((group: { outputs: { name: string; files: { path: string; font?: boolean }[] }[] }) => group.outputs).find((each: { name: string }) => each.name === "web").files;
  expect(files.map((each: { path: string }) => each.path)).toContain("docs/playground/fonts.css");
  expect(files.filter((each: { font?: boolean }) => each.font)).toEqual([]);
}, 90_000);

const PROBE = `import { defineAddon, defineOutput } from "breacan";
export default defineAddon({ name: "probe", parts: [defineOutput({ name: "probe", group: "tools", write: () => [{ path: "dist/probe.txt", content: "x\\n" }] })] });
`;

test("an output whose recorded files are all unusable keeps its card, out of date", async () => {
  const dir = project(`import { defineConfig } from "breacan";
import studio from "@breacan/studio";
import probe from "./probe.ts";
export default defineConfig({ addons: [probe, studio] });
`);
  writeFileSync(join(dir, "probe.ts"), PROBE);
  expect(breacan(dir, "build").exitCode).toBe(0);
  // A folder now stands where the file was.
  renameSync(join(dir, "dist/probe.txt"), join(dir, "dist/probe.old"));
  mkdirSync(join(dir, "dist/probe.txt"));
  const { url } = await studio(dir);
  const page = await open(`${url}#view=files`);
  await page.waitForSelector('#files :text("Reading the files.")', { state: "detached" });
  expect(await groups(page)).toEqual([["Tools", ["probe"]]]);
  expect(await card(page, "probe").locator(".state").textContent()).toBe("Out of date");
  await page.close();
});

test("a theme.toml that stops parsing keeps the Files answer, from the last good build", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}\n[[[ not toml\n`);
  const answer = await fetch(`${url}api/files`);
  expect(answer.status).toBe(200);
  const web = (await answer.json()).groups.flatMap((group: { outputs: { name: string }[] }) => group.outputs).find((each: { name: string }) => each.name === "web");
  expect(web.files).toContainEqual({ path: "styles/tokens.css", platforms: ["Web"] });
});

test("a project studio cannot read answers 500, and Files says it cannot read the files", async () => {
  const dir = project();
  writeFileSync(join(dir, "theme.toml"), "name = \n");
  const { url } = await studio(dir);
  const answer = await fetch(`${url}api/files`);
  expect(answer.status).toBe(500);
  expect((await answer.json()).error).toContain("theme.toml");
  const page = await open(`${url}#view=files`);
  await page.waitForSelector('#files [role="alert"]');
  expect(await page.textContent('#files [role="alert"]')).toBe("The files cannot be read from studio right now.");
  await page.close();
});
