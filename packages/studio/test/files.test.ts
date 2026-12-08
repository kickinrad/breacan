// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Files place, through the real CLI and Chrome: a card for each output in its group, each with what it is for,
// whether its files are current, and its files, an app's each with the platforms it runs on; and no controls.
import { expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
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

test("Tokyo Material's Files shows one Web card under Your apps, which holds its CSS", async () => {
  const dir = tokyoKit();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=files`);
  await page.waitForSelector("#files article");
  const apps = await page.$$eval('#files section[data-group="apps"] article h4', (list) => list.map((each) => each.textContent!));
  expect(apps.filter((title) => /web|css/i.test(title))).toEqual(["Web"]);
  expect(await card(page, "web").locator(".list li").allTextContents()).toContain("docs/playground/tokyo-material.cssWeb");
  // Past five files, the rest fold.
  expect(await card(page, "web").locator("summary").textContent()).toMatch(/^\d+ more files$/);
  await page.close();
}, 90_000);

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
