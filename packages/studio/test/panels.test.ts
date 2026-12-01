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
const config = (more = "") => `import { appendFileSync } from "node:fs";
import { defineAddon, defineConfig, defineOutput } from "breacan";
import web from "breacan/web";
import designMd from "@breacan/design-md";
import mealie from "@breacan/mealie";
import studio from "@breacan/studio";
const none = () => [];
const odd = defineAddon({ name: "odd", parts: [
  defineOutput({ name: "broken", write: none, panel: { title: "Broken", page: () => { throw new Error("the sea is dry"); } } }),
  defineOutput({ name: "stuck", write: none, panel: { title: "Stuck", page: () => new Promise(() => {}) } }),
  defineOutput({ name: "probe", write: none, panel: { title: "Probe", page: () => ({ html: "<!doctype html><body><p>probe</p><script>fetch('/api/edit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'day', table: 'roles', key: 'color.border.strong', value: 'sea' }) })</script></body>" }) } }),
  ${more}
] });
export default defineConfig({ addons: [web, designMd, mealie, odd, studio], options: { breacan: { path: "styles/tokens.css" }, "@breacan/mealie": ${MEALIE} } });
`;

const project = (more = "") => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-panels-"));
  dirs.push(dir);
  cpSync(join(here, "fixture"), dir, { recursive: true });
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  for (const [name, path] of [["studio", ".."], ["design-md", "../../design-md"], ["mealie", "../../mealie"]]) symlinkSync(join(here, path!), join(dir, `node_modules/@breacan/${name}`));
  writeFileSync(join(dir, "breacan.config.ts"), config(more));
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
  // The panels sit under Outputs.
  await page.goto(`${url}#view=outputs`);
  await page.waitForSelector("body[data-ready]");
  return page;
};
// The panel's page: the frame of the Panels page, once it has drawn.
const panelFrame = async (page: Page) => {
  const frame = (await (await page.waitForSelector("#panel-frame:not([hidden])")).contentFrame())!;
  // The frame is blank until the panel's worker answers.
  await frame.waitForURL(/\/panel\//);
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
  // Rendered: the body's Markdown as headings, the front matter as three tables and the body's contrast pairs as one,
  // and no raw text of the file.
  expect(await design.textContent("h2:not(summary)")).toBe("Colour use");
  expect(await design.$$eval("table", (tables) => tables.length)).toBe(4);
  expect(await design.$("pre")).toBeNull();
  expect(await design.textContent("body")).not.toContain("---");
  const day = await design.textContent("table");
  await mode(page, "night");
  await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>("#panel-frame")!.src.includes("mode=night"));
  const night = await (await panelFrame(page)).textContent("table");
  expect(day).toContain("primary");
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

// Panels with files that leave their folder, one with good files, and one that blocks the thread.
const FILES = (name: string, paths: string[]) => `defineOutput({ name: "${name}", write: none, panel: { title: "${name}", page: () => ({ html: "<!doctype html><body><p>${name}</p></body>", files: ${JSON.stringify(paths)}.map((path) => ({ path, content: "body{}" })) }) } }),`;
const MORE = [
  FILES("escapes", ["../escape.css"]), FILES("absolute", ["/absolute.css"]), FILES("backslash", ["a\\b.css"]), FILES("dots", ["a/../b.css"]), FILES("current", ["a/./b.css"]),
  FILES("fine", ["./style.css", "sub/ok.css"]),
  `defineOutput({ name: "quits", write: none, panel: { title: "Quits", page: () => { process.exit(0); } } }),`,
  `defineOutput({ name: "counted", write: none, panel: { title: "Counted", page: ({ mode }) => { appendFileSync(import.meta.dir + "/draws.log", mode.name + "\\n"); return { html: "<!doctype html><body><p>counted</p></body>", files: [{ path: "style.css", content: "body{}" }] }; } } }),`,
  `defineOutput({ name: "busy", write: none, panel: { title: "Busy", page: () => { const end = Date.now() + 60_000; while (Date.now() < end); return { html: "late" }; } } }),`,
].join("\n  ");

test("a panel file that is absolute or has a dot segment or backslash fails its panel by name, and no request reaches one", async () => {
  const url = await studio(project(MORE));
  for (const [name, file] of [["escapes", "../escape.css"], ["absolute", "/absolute.css"], ["backslash", "a\\b.css"], ["dots", "a/../b.css"], ["current", "a/./b.css"]]) {
    const page = await (await fetch(`${url}panel/${name}/`)).text();
    expect(page).toContain(`data-error="${name}"`);
    expect(page).toContain(`names the file ${JSON.stringify(file).replace(/"/g, "&quot;")}`);
    for (const asked of ["..%2Fescape.css", "%2Fabsolute.css", "escape.css", "absolute.css", "a%2F..%2Fb.css", "a/../b.css", "a%5Cb.css"]) expect((await fetch(`${url}panel/${name}/${asked}`)).status).toBe(404);
  }
  // A good panel's files are served by their relative paths, and an encoded separator or dot asks for no file.
  expect(await (await fetch(`${url}panel/fine/`)).text()).toContain("<p>fine</p>");
  for (const asked of ["style.css", "sub/ok.css"]) expect(await (await fetch(`${url}panel/fine/${asked}`)).text()).toBe("body{}");
  for (const asked of ["sub%2Fok.css", "sub%2fok.css", "%2e%2e/style.css", "sub%5Cok.css"]) expect((await fetch(`${url}panel/fine/${asked}`)).status).toBe(404);
}, 60_000);

test("a panel that blocks the thread times out by name while another panel still answers at once", async () => {
  const url = await studio(project(MORE));
  const started = Date.now();
  const slow = fetch(`${url}panel/busy/`).then((response) => response.text());
  await Bun.sleep(300);
  const fast = Date.now();
  expect(await (await fetch(`${url}panel/fine/`)).text()).toContain("<p>fine</p>");
  expect(await (await fetch(`${url}api/state`)).json()).toHaveProperty("panels");
  expect(Date.now() - fast).toBeLessThan(3_000);
  expect(await slow).toContain("the busy panel took longer than 10 s to draw");
  expect(Date.now() - started).toBeLessThan(20_000);
}, 60_000);

test("a panel that quits says so at once, not after the timeout", async () => {
  const url = await studio(project(MORE));
  const started = Date.now();
  expect(await (await fetch(`${url}panel/quits/`)).text()).toContain("the quits panel stopped without drawing");
  expect(Date.now() - started).toBeLessThan(8_000);
}, 60_000);

test("a malformed escape in a panel's address is a 404, never a 500", async () => {
  const url = await studio(project(MORE));
  for (const path of ["fine/%", "fine/%E0%A4%A", "fine/%zz", "fine/style.css%", "%/", "%E0%A4%A/", "%zz/style.css"]) expect([path, (await fetch(`${url}panel/${path}`)).status]).toEqual([path, 404]);
  expect((await fetch(`${url}panel/fine/`)).status).toBe(200);
}, 60_000);

test("a drawn panel is kept per mode until theme.toml changes, and its files come from the same draw", async () => {
  const dir = project(MORE);
  const url = await studio(dir);
  const draws = () => (existsSync(join(dir, "draws.log")) ? readFileSync(join(dir, "draws.log"), "utf8").trim().split("\n") : []);
  await Promise.all(Array.from({ length: 6 }, () => fetch(`${url}panel/counted/?mode=day`)));
  for (const path of ["", "style.css", "style.css"]) expect((await fetch(`${url}panel/counted/${path}?mode=day`)).status).toBe(200);
  expect(draws()).toEqual(["day"]);
  expect((await fetch(`${url}panel/counted/?mode=night`)).status).toBe(200);
  expect((await fetch(`${url}panel/counted/?mode=night`)).status).toBe(200);
  expect(draws()).toEqual(["day", "night"]);
  // The same text with a new modified time: the theme's file changed on disk, so the panel draws again.
  await Bun.sleep(1_100);
  writeFileSync(join(dir, "theme.toml"), readFileSync(join(dir, "theme.toml"), "utf8"));
  expect((await fetch(`${url}panel/counted/?mode=day`)).status).toBe(200);
  expect(draws()).toEqual(["day", "night", "day"]);
}, 60_000);
