// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Preview's platform columns, run by the real CLI and driven in Chrome: a column for each platform that is on, in its
// device, with the system it follows and its blend above it. A stop writes the blend under `platforms` in
// breacan.config.ts and draws again; the config alone says which system a platform follows and which are off. A project
// that `breacan init --yes` made, from a local registry, shows a button in a browser.
import { afterAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { startRegistry } from "../../../scripts/local-registry.mjs";
import { breacan, browser, here, open, project, read, setup, studio } from "./harness.ts";

setup();

// The fixture with React Native, Apple and Material, and its platforms as `platforms` gives them.
const withPlatforms = (platforms: string) => project(readFileSync(join(here, "fixture/breacan.config.ts"), "utf8").replace('platforms: { android: "branded" }', `platforms: ${platforms}`));

// The columns Preview shows, in order.
const columns = (page: Page) => page.$$eval("#frames figure", (list) => list.filter((each) => !each.closest("[hidden]")).sort((a, b) => Number(a.style.order) - Number(b.style.order)).map((each) => each.dataset.frame));
// A column's frame, once it has loaded.
const frameOf = async (page: Page, platform: string) => {
  const frame = await (await page.waitForSelector(`iframe[data-platform="${platform}"]`))!.contentFrame();
  await frame!.waitForLoadState("load");
  return frame!;
};
// The accent a column's frame draws with.
const accentOf = async (page: Page, platform: string) => (await frameOf(page, platform)).evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-accent-default").trim());

test("moving iOS from Branded to the Apple stop changes its column's accent, writes it under platforms, and check passes", async () => {
  const dir = withPlatforms('{ ios: "branded" }');
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  expect(await columns(page)).toEqual(["web", "ios", "android"]);
  // Above each column: the system it follows, Tartan for the built-in one, and the blend, folded while it is at theme.
  expect(await page.$$eval("#frames .blend .follows", (list) => list.map((each) => each.textContent))).toEqual(["Follows Tartan", "Follows Apple HIG", "Follows Material 3"]);
  expect(await page.$eval('.blend[data-platform="ios"]', (each) => (each as HTMLDetailsElement).open)).toBe(true);
  expect(await page.$eval('.blend[data-platform="android"]', (each) => (each as HTMLDetailsElement).open)).toBe(false);
  // The header names the foundation as the web column does.
  expect(await page.textContent("#foundation")).toBe("Foundation: Tartan");
  // Opened, each column's four stops sit on one line, the longest system name included.
  await page.click('.blend[data-platform="android"] summary');
  for (const platform of ["ios", "android"]) {
    expect(await page.$$eval(`.blend[data-platform="${platform}"] .stops button`, (list) => new Set(list.map((each) => each.getBoundingClientRect().top)).size), platform).toBe(1);
  }
  expect(await page.$$eval('.blend[data-platform="ios"] .stops button', (list) => list.map((each) => [each.textContent, each.getAttribute("aria-pressed")]))).toEqual([
    ["Theme", "false"], ["Branded", "true"], ["Tinted", "false"], ["Apple HIG", "false"],
  ]);
  const before = await accentOf(page, "ios");
  await page.click('.blend[data-platform="ios"] .stops button[data-stop="apple"]');
  await page.waitForSelector('.blend[data-platform="ios"] .stops button[data-stop="apple"][aria-pressed="true"]');
  await page.waitForFunction((before) => {
    const doc = document.querySelector<HTMLIFrameElement>('iframe[data-platform="ios"]')?.contentDocument;
    return doc?.readyState === "complete" && getComputedStyle(doc.documentElement).getPropertyValue("--color-accent-default").trim() !== before;
  }, before);
  expect(read(dir, "breacan.config.ts")).toContain('platforms: { ios: "apple" }');
  expect(breacan(dir, "check").exitCode).toBe(0);
  // Fine-tune lists the seven parts, each now Apple's; See the values opens the side-by-side table.
  await page.click('.blend[data-platform="ios"] button:text("Fine-tune")');
  expect(await page.$$eval('#parts-ios input[role="switch"]', (list) => list.map((each) => [each.getAttribute("data-part"), (each as HTMLInputElement).checked]))).toEqual(
    ["colour", "type", "shape", "spacing", "motion", "elevation", "icons"].map((part) => [part, true]));
  await page.click('.blend[data-platform="ios"] button:text("See the values")');
  await page.waitForSelector('#blend-values tr[data-role="color.accent.default"]');
  expect(await page.$$eval("#blend-values thead th", (list) => list.slice(0, 4).map((each) => each.textContent))).toEqual(["Role", "Theme", "Apple HIG", "iOS takes"]);
  expect(await page.textContent('#blend-values tr[data-role="color.accent.default"] .takes')).toBe("Apple HIG");
  await page.close();
});

test("a refused blend says why under its stops, and the config is as it was", async () => {
  const dir = withPlatforms('{ ios: "branded" }');
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  const before = read(dir, "breacan.config.ts");
  const answer = await page.evaluate(async () => {
    const response = await fetch("/api/blend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform: "ios", changes: ["loud"] }) });
    return [response.status, (await response.json()).error];
  });
  expect(answer[0]).toBe(400);
  expect(answer[1]).toContain('"loud" is not a preset');
  expect(read(dir, "breacan.config.ts")).toBe(before);
  // A platform that is not on, and a request that is no blend change, are refused by name.
  const refusals = await page.evaluate(async () => Promise.all([{ platform: "watch", changes: ["theme"] }, { platform: "ios" }, { platform: "ios", changes: [] }, "{ not json"].map(async (body) => {
    const response = await fetch("/api/blend", { method: "POST", headers: { "Content-Type": "application/json" }, body: typeof body === "string" ? body : JSON.stringify(body) });
    return [response.status, (await response.json()).error];
  })));
  const shape = "A blend change names a platform and a list of changes";
  expect(refusals).toEqual([[400, '"watch" is not a platform that is on here'], [400, shape], [400, shape], [400, "The request is not JSON"]]);
  // A page another origin serves cannot change a blend.
  const foreign = await fetch(`${url}api/blend`, { method: "POST", headers: { "Content-Type": "application/json", Origin: "http://elsewhere.example" }, body: JSON.stringify({ platform: "ios", changes: ["apple"] }) });
  expect([foreign.status, (await foreign.json() as { error: string }).error]).toEqual([403, "A blend is changed from a page this server serves"]);
  expect(read(dir, "breacan.config.ts")).toBe(before);
  await page.close();
});

test("a Fine-tune switch whose build fails says why, flips back, and leaves the config as it was", async () => {
  const dir = withPlatforms('{ ios: "branded" }');
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  const before = read(dir, "breacan.config.ts");
  // A pair that misses its floor: every build fails from here, so the save is refused.
  const theme = read(dir, "theme.toml");
  writeFileSync(join(dir, "theme.toml"), theme
    .replace('corner.control = "6px"', 'corner.control = "6px"\ncolor.surface.inverse = "clay"\ncolor.text.inverse = "sand"')
    .replace('sea = "#0b5cad" # the accent', 'sea = "#0b5cad" # the accent\nsand = "#f4cfae"\nclay = "#c9a68a"'));
  await page.waitForSelector("#check:not([hidden])");
  await page.click('.blend[data-platform="ios"] button:text("Fine-tune")');
  const colour = '.blend[data-platform="ios"] input[data-part="colour"]';
  expect(await page.isChecked(colour)).toBe(false);
  await page.click(colour);
  await page.waitForFunction(() => document.querySelector('.blend[data-platform="ios"] .answer')?.textContent);
  expect(await page.textContent('.blend[data-platform="ios"] .answer')).toContain("reads 1.55:1");
  expect(await page.isChecked(colour)).toBe(false);
  expect(read(dir, "breacan.config.ts")).toBe(before);
  await page.close();
});

test("Fine-tune stays open while two parts change in a row", async () => {
  const dir = withPlatforms('{ ios: "branded" }');
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  await page.click('.blend[data-platform="ios"] button:text("Fine-tune")');
  for (const part of ["colour", "type"]) {
    const box = `.blend[data-platform="ios"] input[data-part="${part}"]`;
    expect(await page.isChecked(box), part).toBe(false);
    await page.click(box);
    // The switches lock while the save runs, then the blend draws again with the part taken.
    await page.waitForFunction((box) => document.querySelector<HTMLInputElement>(box)?.checked && !document.querySelector<HTMLInputElement>(box)!.disabled, box);
    expect(await page.isVisible('.blend[data-platform="ios"] .parts'), part).toBe(true);
    expect(await page.getAttribute('.blend[data-platform="ios"] button:text("Fine-tune")', "aria-expanded"), part).toBe("true");
  }
  expect(read(dir, "breacan.config.ts")).toContain('ios: "apple, shape=theme"');
  await page.close();
});

test("iOS set to follow Material in the config draws in Material's components, and android: false shows no Android column", async () => {
  const dir = withPlatforms('{ ios: { follows: "material", blend: "theme" }, android: false }');
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  expect(await columns(page)).toEqual(["web", "ios"]);
  expect(await page.$$eval('#bar-cols input[name="library-cols"]', (list) => list.map((each) => (each as HTMLInputElement).value))).toEqual(["web", "ios"]);
  expect(await page.getAttribute('iframe[data-platform="ios"]', "data-renderer")).toBe("material");
  expect(await page.textContent('.blend[data-platform="ios"] .follows')).toBe("Follows Material 3");
  // Material draws it: its own elevation levels are on the page, and the button's source names Material 3.
  expect(await (await frameOf(page, "ios")).$$eval(".md-elevation", (list) => list.length)).toBe(6);
  await page.waitForSelector('figure[data-frame="ios"] .badge:text("From Material 3")');
  await page.close();
});

test("a theme on no other system shows Tartan above Web, with no blend to move", async () => {
  const dir = project(`import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport studio from "@breacan/studio";\nexport default defineConfig({ addons: [web, studio], options: { web: { path: "styles" } } });\n`);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  expect(await columns(page)).toEqual(["web"]);
  expect(await page.textContent('.blend[data-platform="web"]')).toBe("Follows Tartan");
  expect(await page.$$('.blend[data-platform="web"] button')).toHaveLength(0);
  expect(await page.getAttribute('figure[data-frame="web"] .device', "data-device")).toBe("browser");
  const answer = await page.evaluate(async () => { const response = await fetch("/api/blend?platform=web"); return [response.status, (await response.json()).error]; });
  expect(answer).toEqual([400, "Web follows no design system, so it has no values beside the theme's"]);
  await page.close();
});

// The registry needs the network once, for Verdaccio and the core's own dependencies, as the core's registry test does.
let registry: Awaited<ReturnType<typeof startRegistry>> | undefined;
const folders: string[] = [];
afterAll(() => { registry?.stop(); for (const dir of folders) rmSync(dir, { recursive: true, force: true }); });

test("a project breacan init --yes made shows a button in Preview, inside a browser", async () => {
  registry = await startRegistry();
  const dir = mkdtempSync(join(tmpdir(), "breacan-preview-init-"));
  folders.push(dir);
  const init = Bun.spawnSync(["bunx", "breacan@latest", "init", "--yes"], { cwd: dir, env: registry.env });
  expect(`${init.stderr}`).not.toContain("error");
  expect(init.exitCode).toBe(0);
  const server = Bun.spawn(["bunx", "breacan@latest", "studio", "--port", "0"], { cwd: dir, env: registry.env, stdout: "pipe", stderr: "pipe" });
  try {
    const reader = server.stdout.getReader();
    let text = "";
    let url: string | undefined;
    for (let chunk; !url && !(chunk = await reader.read()).done; ) url = (text += new TextDecoder().decode(chunk.value)).match(/studio: (http:\/\/127\.0\.0\.1:\d+\/)/)?.[1];
    expect(url).toBeDefined();
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    await page.goto(`${url}#view=component&name=button`);
    await page.waitForSelector("body[data-ready]");
    expect(await columns(page)).toEqual(["web"]);
    expect(await page.getAttribute('figure[data-frame="web"] .device', "data-device")).toBe("browser");
    const frame = await frameOf(page, "web");
    await frame.waitForSelector('[data-component="button"][data-variant]', { state: "visible" });
    await page.close();
  } finally {
    server.kill();
  }
}, 300_000);

test("with Apple and no React Native, Preview draws iOS only where the config names it, in Apple's renderer", async () => {
  const config = (platforms: string) => `import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport apple from "@breacan/apple";\nimport studio from "@breacan/studio";\nexport default defineConfig({ addons: [web, apple, studio], options: { web: { path: "styles" } }${platforms} });\n`;
  const dir = project(config(', platforms: { ios: "theme" }'));
  unlinkSync(join(dir, "node_modules/@breacan/react-native"));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url, server } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  expect(await columns(page)).toEqual(["web", "ios"]);
  expect(await page.getAttribute('iframe[data-platform="ios"]', "data-renderer")).toBe("apple");
  expect(await (await frameOf(page, "ios")).$('[data-component="button"]')).not.toBeNull();
  await page.close();
  server.kill();
  // Apple is a design system with no output: without the config naming iOS, no output runs on it, and it is off.
  writeFileSync(join(dir, "breacan.config.ts"), config(""));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const plain = await studio(dir);
  const off = await open(`${plain.url}#view=component&name=button`);
  expect(await columns(off)).toEqual(["web"]);
  await off.close();
});
