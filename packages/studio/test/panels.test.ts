// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Studio's panels, through the real CLI and Chrome: design-md and mealie list under Panels and follow the mode
// switch, a panel that throws or hangs shows its reason while the others draw, and a panel cannot reach the edit API.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";

const here = import.meta.dir;
const core = join(here, "../../core");
const dirs: string[] = [];
const servers: ReturnType<typeof Bun.spawn>[] = [];
let browser: Browser;
afterAll(async () => {
  await browser?.close();
  for (const server of servers) server.kill();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

// Chrome: $CHROME, else one on the PATH, else Playwright's download, as studio.test.ts finds it.
const chrome = () => {
  const found = [process.env.CHROME, ...["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"].map((name) => Bun.which(name))].find(Boolean);
  if (found) return found;
  const cache = join(homedir(), ".cache/ms-playwright");
  const [downloaded] = existsSync(cache) ? [...new Bun.Glob("chromium-*/chrome-linux*/chrome").scanSync({ cwd: cache, absolute: true, onlyFiles: true })].sort().reverse() : [];
  if (downloaded) return downloaded;
  throw new Error("Chrome not found: set CHROME, or put google-chrome or chromium on the PATH");
};
beforeAll(async () => { browser = await chromium.launch({ executablePath: chrome() }); }, 60_000);

// Every colour option of mealie, each a palette entry of the fixture's day and night modes.
const MEALIE = `{ path: "ports/harbour", primary: "sea", accent: "sea", secondary: "sea", success: "sea", info: "sea", warning: "sea", error: "sea", stars: "sea",
  surface: "shade", "surface-container-low": "shade", "surface-container": "shade", "surface-container-high": "shade", "surface-container-highest": "ink", "on-surface": "ink", "on-surface-variant": "ink" }`;
// Three panels of a made-up addon: one throws, one never answers, one holds a script that asks studio to write.
const CONFIG = `import { defineAddon, defineConfig, defineOutput } from "breacan";
import web from "breacan/web";
import designMd from "@breacan/design-md";
import mealie from "@breacan/mealie";
import studio from "@breacan/studio";
const none = () => [];
const odd = defineAddon({ name: "odd", parts: [
  defineOutput({ name: "broken", write: none, panel: { title: "Broken", page: () => { throw new Error("the sea is dry"); } } }),
  defineOutput({ name: "stuck", write: none, panel: { title: "Stuck", page: () => new Promise(() => {}) } }),
  defineOutput({ name: "probe", write: none, panel: { title: "Probe", page: () => ({ html: "<!doctype html><body><p>probe</p><script>fetch('/api/edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'day', table: 'roles', key: 'color.border.strong', value: 'sea' }) })</script></body>" }) } }),
] });
export default defineConfig({ addons: [web, designMd, mealie, odd, studio], options: { breacan: { path: "styles/tokens.css" }, "@breacan/mealie": ${MEALIE} } });
`;

const project = () => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-panels-"));
  dirs.push(dir);
  cpSync(join(here, "fixture"), dir, { recursive: true });
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  for (const [name, path] of [["studio", ".."], ["design-md", "../../design-md"], ["mealie", "../../mealie"]]) symlinkSync(join(here, path!), join(dir, `node_modules/@breacan/${name}`));
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG);
  // A palette entry no role reads, which night sets apart from day, so mealie's dark theme differs from its light one.
  writeFileSync(join(dir, "theme.toml"), readFileSync(join(dir, "theme.toml"), "utf8").replace('sea = "#6cb6ff"', 'sea = "#6cb6ff"\nshade = "#101820"').replace('sea = "#0b5cad"', 'sea = "#0b5cad"\nshade = "#dfe6ee"'));
  return dir;
};
const studio = async (dir: string) => {
  const server = Bun.spawn(["bun", join(core, "bin/breacan.mjs"), "studio", "--port", "0"], { cwd: dir, stdout: "pipe", stderr: "pipe" });
  servers.push(server);
  const reader = server.stdout.getReader();
  let text = "";
  for (let chunk; !(chunk = await reader.read()).done; ) {
    text += new TextDecoder().decode(chunk.value);
    const url = text.match(/studio: (http:\/\/127\.0\.0\.1:\d+\/)/);
    if (url) { reader.releaseLock(); return url[1]!; }
  }
  throw new Error(`studio did not start: ${text}${await new Response(server.stderr).text()}`);
};
const open = async (url: string) => {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.goto(url);
  await page.waitForSelector("body[data-ready]");
  return page;
};
// The panel's page: the frame of the Panels page, once it has drawn.
const panelFrame = async (page: Page) => {
  const frame = (await (await page.waitForSelector("#panel-frame:not([hidden])")).contentFrame())!;
  await frame.waitForSelector("body");
  return frame;
};
const choose = async (page: Page, title: string) => {
  await page.click(`#navigator a:text-is("${title}")`);
  return panelFrame(page);
};
const mode = (page: Page, name: string) => page.check(`#modes input[value="${name}"]`);

test("the panels list by title, and design-md and mealie draw the mode the header shows", async () => {
  const url = await studio(project());
  const page = await open(url);
  const titles = await page.$$eval("#navigator section:has(h2:text-is('Panels')) a", (links) => links.map((link) => link.textContent));
  expect(titles).toEqual(["DESIGN.md", "Mealie", "Broken", "Stuck", "Probe"]);

  const design = await choose(page, "DESIGN.md");
  expect(await design.textContent("h1")).toBe("DESIGN.md");
  const day = await design.textContent("pre");
  await mode(page, "night");
  await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>("#panel-frame")!.src.includes("mode=night"));
  const night = await (await panelFrame(page)).textContent("pre");
  expect(day).toContain("name: harbour");
  expect(night).not.toBe(day);

  await mode(page, "day");
  const mealie = await choose(page, "Mealie");
  const background = (frame: typeof mealie) => frame.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const light = await background(mealie);
  await mode(page, "night");
  await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>("#panel-frame")!.src.includes("mode=night"));
  const dark = await background(await panelFrame(page));
  expect(await (await panelFrame(page)).textContent("h1")).toBe("Lemon ricotta pancakes");
  expect(dark).not.toBe(light);
  await page.close();
}, 60_000);

test("a panel that throws shows its reason, a panel that hangs says so, and the others still draw", async () => {
  const url = await studio(project());
  const page = await open(url);
  const broken = await choose(page, "Broken");
  expect(await broken.textContent("body")).toContain("the sea is dry");
  expect(await broken.getAttribute("body", "data-error")).toBe("broken");
  expect(await (await choose(page, "DESIGN.md")).textContent("h1")).toBe("DESIGN.md");
  const stuck = await choose(page, "Stuck");
  await stuck.waitForSelector("body[data-error]", { timeout: 30_000 });
  expect(await stuck.textContent("body")).toContain("the stuck panel took longer than 10 s");
  expect(await (await choose(page, "Mealie")).textContent("h1")).toBe("Lemon ricotta pancakes");
  await page.close();
}, 60_000);

test("a panel cannot call studio's edit API: its frame is sandboxed and a request from it is refused", async () => {
  const dir = project();
  const before = readFileSync(join(dir, "theme.toml"), "utf8");
  const url = await studio(dir);
  const page = await open(url);
  const probe = await choose(page, "Probe");
  expect(await probe.textContent("p")).toBe("probe");
  expect(await page.getAttribute("#panel-frame", "sandbox")).toBe("");
  // No same-origin: studio cannot read the frame, so the frame has an opaque origin, and its script never ran.
  expect(await page.evaluate(() => document.querySelector<HTMLIFrameElement>("#panel-frame")!.contentDocument)).toBeNull();
  expect((await fetch(`${url}panel/probe/`)).headers.get("content-security-policy")).toStartWith("sandbox;");
  // A request that gets through the browser still carries Origin: null, which the edit API refuses.
  const direct = await fetch(`${url}api/edit`, { method: "POST", headers: { Origin: "null", "Content-Type": "application/json" }, body: JSON.stringify({ mode: "day", table: "roles", key: "color.border.strong", value: "sea" }) });
  expect(direct.status).toBe(403);
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe(before);
  await page.close();
}, 60_000);
