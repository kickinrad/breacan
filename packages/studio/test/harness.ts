// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What studio's browser tests share: the fixture as a project, the real CLI, `breacan studio` on a free port, and a
// Chrome that playwright-core drives. A test file calls `setup()` once at its top.
import { afterAll, beforeEach, setDefaultTimeout } from "bun:test";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { chromium, type Browser, type Frame, type Page } from "playwright-core";
import { ROLES } from "breacan";
import { cssVar } from "breacan/css";

export const here = import.meta.dir;
export const core = join(here, "../../core");
const dirs: string[] = [];
const servers: ReturnType<typeof Bun.spawn>[] = [];
export let browser: Browser;
// A cold CI runner takes about 10 s to start Chromium, and a busy machine takes as long to build and start a studio,
// past bun's 5 s default; so each test file's limit is 60 s. A test that times out costs more than itself: bun then
// kills every process the run started, so the file's Chrome closes and each later test would fail on it. Chrome
// starts again before the next test, so a timeout fails one test only.
/** Starts Chrome before each test that finds none running, and stops it, every studio and every project after the
 * file's tests. */
export const setup = () => {
  setDefaultTimeout(60_000);
  beforeEach(async () => { if (!(await answers())) await launch(); }, 60_000);
  afterAll(stop);
};
// Whether Chrome still answers. Bun kills it a moment before the next test starts, so `isConnected()` alone can still
// say yes; a context opened and closed asks Chrome itself.
const answers = async () => {
  if (!browser?.isConnected()) return false;
  try { await (await browser.newContext()).close(); return true; } catch { return false; }
};
/** Starts Chrome for `browser`. */
export const launch = async () => { browser = await chromium.launch({ executablePath: chrome() }); };
/** Stops Chrome, every studio and every project. */
export const stop = async () => {
  await browser?.close();
  for (const server of servers) server.kill();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
};

// Chrome: $CHROME, else one on the PATH, else Playwright's download, as @breacan/website finds it.
const chrome = () => {
  const found = [process.env.CHROME, ...["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"].map((name) => Bun.which(name))].find(Boolean);
  if (found) return found;
  const cache = join(homedir(), ".cache/ms-playwright");
  const [downloaded] = existsSync(cache) ? [...new Bun.Glob("chromium-*/chrome-linux*/chrome").scanSync({ cwd: cache, absolute: true, onlyFiles: true })].sort().reverse() : [];
  if (downloaded) return downloaded;
  throw new Error("Chrome not found: set CHROME, or put google-chrome or chromium on the PATH");
};

// A copy of the fixture as a project that ran `bun add` for breacan, studio, material, apple and react-native; `config` replaces
// its breacan.config.ts.
export const project = (config?: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-studio-"));
  dirs.push(dir);
  cpSync(join(here, "fixture"), dir, { recursive: true });
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  symlinkSync(join(here, ".."), join(dir, "node_modules/@breacan/studio"));
  for (const addon of ["material", "apple", "react-native"]) symlinkSync(join(here, "../..", addon), join(dir, `node_modules/@breacan/${addon}`));
  if (config) writeFileSync(join(dir, "breacan.config.ts"), config);
  return dir;
};
/** The Tokyo Material kit (tests/kits) as a project with studio's renderers: its theme.toml, on Material 3, and its
 * guidance as notes.md beside it, where the Theme page reads it. */
export const tokyo = () => {
  const dir = project();
  const kit = join(here, "../../../tests/kits/tokyo-material");
  copyFileSync(join(kit, "theme.toml"), join(dir, "theme.toml"));
  copyFileSync(join(kit, "design/notes.md"), join(dir, "notes.md"));
  return dir;
};
/** The Tokyo Material kit (tests/kits) whole, with its own config and studio added to it, and every workspace package
 * linked as npm would install it. */
export const tokyoKit = () => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-kit-"));
  dirs.push(dir);
  cpSync(join(here, "../../../tests/kits/tokyo-material"), dir, { recursive: true });
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  const packages = join(here, "../..");
  for (const name of readdirSync(packages).filter((each) => each !== "core" && existsSync(join(packages, each, "src/index.ts")))) symlinkSync(join(packages, name), join(dir, `node_modules/@breacan/${name}`));
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  writeFileSync(join(dir, "breacan.config.ts"), `import studio from "@breacan/studio";\n${config.replace(/addons: \[([^\]]*)\]/, "addons: [$1, studio]")}`);
  return dir;
};
export const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, out: `${stdout}${stderr}` };
};
// Starts `breacan studio` on a free port and returns its address once it listens.
export const studio = (dir: string, ...args: string[]) => studioWith({}, dir, ...args);
// The same with `env` added to the server's environment.
export const studioWith = async (env: Record<string, string>, dir: string, ...args: string[]) => {
  const server = Bun.spawn(["bun", join(core, "bin/breacan.mjs"), "studio", "--port", "0", ...args], { cwd: dir, stdout: "pipe", stderr: "pipe", env: { ...process.env, ...env } });
  servers.push(server);
  const reader = server.stdout.getReader();
  let text = "";
  for (let chunk; !(chunk = await reader.read()).done; ) {
    text += new TextDecoder().decode(chunk.value);
    const url = text.match(/studio: (http:\/\/127\.0\.0\.1:(\d+)\/)/);
    if (url) { reader.releaseLock(); return { url: url[1]!, port: Number(url[2]), server }; }
  }
  throw new Error(`studio did not start: ${text}${await new Response(server.stderr).text()}`);
};
export const read = (dir: string, path: string) => readFileSync(join(dir, path), "utf8");
export const changed = (before: string, after: string) => after.split("\n").filter((line, i) => line !== before.split("\n")[i]);
export const post = (url: string, body: unknown, origin = url.slice(0, -1)) =>
  fetch(`${url}api/edit`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });

// The custom properties a frame's stylesheets read that name a role or a component token, and each one's value on
// the frame's root: an empty value is a role or token no stylesheet sets, which the renderer would draw as nothing.
export const unresolved = (frame: Frame) => frame.evaluate((roles: string[]) => {
  const read = new Set(roles);
  for (const sheet of document.styleSheets) for (const rule of sheet.cssRules) for (const match of rule.cssText.matchAll(/var\((--[a-z0-9-]+)/g)) read.add(match[1]!);
  const style = getComputedStyle(document.documentElement);
  return [...read].filter((name) => !/^--(bc-|value$)/.test(name) && style.getPropertyValue(name).trim() === "");
}, ROLES.map((role) => cssVar({ segments: role.path.split(".") })));

export const open = async (url: string) => {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.goto(url);
  await page.waitForSelector("body[data-ready]");
  return page;
};
export const frameOf = async (page: Page, renderer: string) => {
  const frame = (await page.$(`iframe[data-renderer="${renderer}"]`))!.contentFrame();
  await (await frame)!.waitForLoadState("load");
  return (await frame)!;
};

export const shown = (frame: Frame, names: string[]) => frame.waitForFunction((names) => {
  const visible = [...document.querySelectorAll<HTMLElement>("[data-screen], [data-component]:not([data-variant])")].filter((each) => each.checkVisibility());
  return JSON.stringify(visible.map((each) => each.dataset.screen ?? each.dataset.component)) === JSON.stringify(names);
}, names);
export const route = (page: Page) => Object.fromEntries(new URLSearchParams(new URL(page.url()).hash.slice(1)));
