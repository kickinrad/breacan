// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan studio` on a fixture project, run by the real CLI and driven in Chrome through playwright-core. The fixture
// lists the real renderers: the core's web, and the workspace's @breacan/material and @breacan/apple.
import { expect, test } from "bun:test";
import { chmodSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import type { Frame } from "playwright-core";
import { SPEC } from "breacan/components";
import { breacan, browser, changed, frameOf, here, open, post, project, read, route, setup, shown, studio, unresolved } from "./harness.ts";

setup();

test("studio shows web, material and apple frames, each with every component and no unresolved role, in every mode", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  // A frame per output with a renderer, in the config's order, and none for the outputs without one (css).
  expect(await page.$$eval("iframe[data-renderer]", (frames) => frames.map((each) => each.getAttribute("data-renderer")))).toEqual(["web", "material", "apple"]);
  for (const mode of ["day", "night"]) {
    await page.check(`input[name="mode"][value="${mode}"]`);
    for (const platform of ["web", "material", "apple"]) {
      const frame = await frameOf(page, platform);
      expect(await frame.evaluate(() => document.documentElement.dataset.theme)).toBe(mode);
      for (const component of Object.keys(SPEC.components)) expect(await frame.$(`[data-component="${component}"]`), `${platform} ${component}`).not.toBeNull();
      if (platform === "web") for (const screen of Object.keys(SPEC.screens)) expect(await frame.$(`[data-screen="${screen}"]`), screen).not.toBeNull();
      expect(await unresolved(frame), `${platform} in ${mode}`).toEqual([]);
    }
  }
  // The modes differ in each frame: night's surface is not day's.
  const surface = async (mode: string) => {
    await page.check(`input[name="mode"][value="${mode}"]`);
    return (await frameOf(page, "web")).evaluate(() => getComputedStyle(document.body).backgroundColor);
  };
  expect(await surface("night")).not.toBe(await surface("day"));
  await page.close();
}, 60_000);

// What a frame shows: the screens and the component sections (not the instances inside them) that are visible.
const visibleSections = (frame: Frame) => frame.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-screen], [data-component]:not([data-variant])")]
  .filter((each) => each.checkVisibility()).map((each) => each.dataset.screen ?? each.dataset.component));
test("the Library opens on the first screen in every frame; a component shows alone at the top of each; the frames scroll together", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  // Short enough that the first screen is taller than its frame.
  const page = await browser.newPage({ viewport: { width: 1600, height: 600 } });
  await page.goto(`${url}#view=screen`);
  await page.waitForSelector("body[data-ready]");
  const [first] = Object.keys(SPEC.screens);
  expect(route(page)).toMatchObject({ view: "screen", name: first, tab: "compare", mode: "day" });
  for (const platform of ["web", "material", "apple"]) {
    const frame = await frameOf(page, platform);
    await shown(frame, [first!]);
  }
  await page.click('#navigator a[data-name="button"]');
  for (const platform of ["web", "material", "apple"]) {
    const frame = await frameOf(page, platform);
    await shown(frame, ["button"]);
    // Every visible instance is a button's, and the section starts at the top of the frame.
    expect(await frame.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-component]")].filter((each) => each.checkVisibility()).every((each) => each.dataset.component === "button")), platform).toBe(true);
    expect(await frame.evaluate(() => [window.scrollY, Math.round(document.querySelector('[data-component="button"]:not([data-variant])')!.getBoundingClientRect().top) < 100]), platform).toEqual([0, true]);
  }
  // A screen is taller than its frame: scrolling the web frame scrolls the others to the same share of theirs.
  await page.click(`#navigator a[data-name="${first}"]`);
  const web = await frameOf(page, "web");
  await shown(web, [first!]);
  for (const platform of ["web", "material", "apple"]) expect(await (await frameOf(page, platform)).evaluate(() => document.documentElement.scrollHeight - window.innerHeight > 100), platform).toBe(true);
  await web.evaluate(() => window.scrollTo(0, (document.documentElement.scrollHeight - window.innerHeight) / 2));
  for (const platform of ["material", "apple"]) {
    await (await frameOf(page, platform)).waitForFunction(() => {
      const share = window.scrollY / (document.documentElement.scrollHeight - window.innerHeight);
      return Math.abs(share - 0.5) < 0.02;
    });
  }
  // A tab shows one platform's whole page, scrolled to the choice.
  await page.click('#tabs a[data-tab="material"]');
  await page.waitForSelector('#tabs a[data-tab="material"][aria-current]');
  expect(await page.$$eval("#frames figure", (figures) => figures.filter((each) => !each.hidden).map((each) => each.dataset.frame))).toEqual(["material"]);
  const material = await frameOf(page, "material");
  expect(new Set(await visibleSections(material))).toEqual(new Set([...Object.keys(SPEC.components), ...Object.keys(SPEC.screens)]));
  expect(await material.evaluate((first) => Math.round(document.querySelector(`[data-screen="${first}"]`)!.getBoundingClientRect().top), first)).toBe(0);
  await page.close();
}, 60_000);

test("the compare row names the web column the theme and every other column its design language, on its tab too", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  const labels = ["Your theme web", "Material 3", "Apple"];
  expect(await page.$$eval("#tabs a", (links) => links.map((each) => each.textContent))).toEqual(["Compare", ...labels]);
  expect(await page.$$eval("#frames figcaption strong", (list) => list.map((each) => each.textContent))).toEqual(labels);
  // The same label heads the one frame a platform's tab shows.
  for (const [tab, label] of [["web", labels[0]], ["material", labels[1]], ["apple", labels[2]]]) {
    await page.click(`#tabs a[data-tab="${tab}"]`);
    await page.waitForSelector(`#tabs a[data-tab="${tab}"][aria-current]`);
    expect(await page.$$eval("#frames figure", (list) => list.filter((each) => !each.hidden).map((each) => each.querySelector("strong")!.textContent))).toEqual([label]);
    expect(await page.textContent(`#tabs a[data-tab="${tab}"]`)).toBe(label);
  }
  await page.close();
}, 60_000);

test("the header shows the foundation and a check badge that counts what breacan check prints and opens the Theme page", async () => {
  const dir = project();
  writeFileSync(join(dir, "theme.toml"), read(dir, "theme.toml").replace('name = "harbour"\n', 'name = "harbour"\nbase = "material"\n'));
  expect(breacan(dir, "build").exitCode).toBe(0);
  // Two outputs edited by hand: check prints a line for each.
  for (const file of ["styles/tokens.css", "ports/apple/index.html"]) writeFileSync(join(dir, file), `${read(dir, file)}\n`);
  const { exitCode, out } = breacan(dir, "check");
  expect(exitCode).toBe(1);
  const printed = out.trim().split("\n");
  expect(printed).toHaveLength(2);
  const { url } = await studio(dir);
  const page = await open(url);
  expect(await page.textContent("#foundation")).toBe("Foundation: Material 3");
  expect(await page.getAttribute("#check", "data-count")).toBe(String(printed.length));
  expect(await page.textContent("#check")).toBe("2 problems");
  await page.click("#check");
  await page.waitForSelector("#theme:not([hidden])");
  expect(route(page)).toMatchObject({ view: "theme", mode: "day" });
  expect(await page.isHidden("#compare")).toBe(true);
  expect(await page.$$eval("#theme .problems li", (items) => items.map((each) => each.textContent))).toEqual(printed.map((line) => line.replace(/^breacan: /, "").replace(/[;,]?\s*(?:change the kit's inputs and )?run breacan build(?: to make it, then commit it)?\.?$/, "").trim()));
  // Once the outputs are rebuilt, the badge says the check passes.
  expect(breacan(dir, "build").exitCode).toBe(0);
  const fresh = await studio(dir);
  const again = await open(fresh.url);
  expect([await again.getAttribute("#check", "data-count"), await again.textContent("#check")]).toEqual(["0", "Check passes"]);
  await page.close();
  await again.close();
}, 60_000);

test("a link copied from the address bar reopens the same view, tab, mode and part", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=slider&part=thumb`);
  await page.check('input[name="mode"][value="night"]');
  await page.click('#tabs a[data-tab="material"]');
  await page.waitForSelector('#tabs a[data-tab="material"][aria-current]');
  const link = page.url();
  expect(route(page)).toEqual({ view: "component", name: "slider", tab: "material", mode: "night", part: "thumb" });
  const reopened = await open(link);
  expect(route(reopened)).toEqual({ view: "component", name: "slider", tab: "material", mode: "night", part: "thumb" });
  expect(await reopened.getAttribute('#navigator a[data-name="slider"]', "aria-current")).toBe("page");
  expect(await reopened.getAttribute('#tabs a[data-tab="material"]', "aria-current")).toBe("page");
  expect(await reopened.isChecked('input[name="mode"][value="night"]')).toBe(true);
  expect(await (await frameOf(reopened, "material")).evaluate(() => document.documentElement.dataset.theme)).toBe("night");
  // Another component drops the part, which was the slider's.
  await reopened.click('#navigator a[data-name="button"]');
  await reopened.waitForFunction(() => location.hash.includes("name=button"));
  expect(route(reopened)).toEqual({ view: "component", name: "button", tab: "material", mode: "night" });
  // A link to a view studio does not have opens the first screen, and says what it could not show.
  const unknown = await open(`${url}#view=nowhere&name=nothing&tab=nope&mode=dusk`);
  expect(route(unknown)).toEqual({ view: "theme", mode: "day" });
  expect(await unknown.textContent("#status.problem")).toBe('No view "nowhere". No Theme "nothing". No platform "nope". No mode "dusk". Showing Theme.');
  for (const each of [page, reopened, unknown]) await each.close();
}, 60_000);

test("a link's note on what studio lacks clears on the next view; a panel link names the panel", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=nope`);
  expect(await page.textContent("#status.problem")).toBe('No component "nope". Showing button.');
  await page.click('#navigator a[data-name="slider"]');
  await page.waitForSelector('#navigator a[data-name="slider"][aria-current]');
  expect(await page.textContent("#status")).toBe("");
  expect(await page.$("#status.problem")).toBeNull();
  const panel = await open(`${url}#view=panel&name=mealie`);
  expect(await panel.textContent("#status.problem")).toBe('No panel "mealie". Showing Theme.');
  // A page that takes no name says so by its label.
  const theme = await open(`${url}#view=theme&name=button`);
  expect(await theme.textContent("#status.problem")).toBe('No Theme "button". Showing Theme.');
  for (const each of [page, panel, theme]) await each.close();
}, 60_000);

test("the navigator lists studio's six places, and the inspector shows beside the Library only", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  expect(await page.$$eval("#navigator a.place", (links) => links.map((each) => each.textContent))).toEqual(["Theme", "Library", "Adaptations", "Outputs", "Project", "Tokens"]);
  expect(await page.getAttribute('#navigator a.place[data-place="library"]', "aria-current")).toBe("true");
  const visible = () => page.isVisible("#inspector");
  expect(await visible()).toBe(true);
  await page.click('#tabs a[data-tab="apple"]');
  await page.waitForSelector('#tabs a[data-tab="apple"][aria-current]');
  expect(await visible()).toBe(true);
  for (const [view, region] of [["theme", "theme"], ["roles", "editor"], ["adaptations", "place-adaptations"], ["outputs", "place-outputs"], ["project-actions", "actions"], ["tokens", "tokens"]]) {
    await page.goto(`${url}#view=${view}`);
    await page.waitForSelector(`#${region}:not([hidden])`);
    expect(await visible(), view).toBe(false);
  }
  // A place not yet built says what it will hold.
  await page.goto(`${url}#view=adaptations`);
  await page.waitForSelector("#place-adaptations:not([hidden])");
  expect(await page.textContent("#place-adaptations h2")).toBe("Adaptations");
  await page.close();
}, 60_000);

test("when theme.toml stops building, the badge says so, the frames keep the last good build, and no caption says a part is missing", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${url}#view=component&name=button`);
  await page.waitForSelector("body[data-ready]");
  for (const platform of ["web", "material", "apple"]) await shown(await frameOf(page, platform), ["button"]);
  writeFileSync(join(dir, "theme.toml"), before.replace('ink = "#1b2430"', 'ink = "#zzzzzz"'));
  await page.waitForSelector('#check[data-count="build"]');
  expect(await page.textContent("#check")).toBe("Build fails");
  // The status line says it in short; the build's message shows once, on the Theme page.
  expect(await page.textContent("#status.problem")).toBe("theme.toml does not build. The Theme page says why.");
  expect(await page.textContent("#compare .kept")).toBe("theme.toml does not build. The frames show the last build that worked.");
  // A page opened now gets the last good frames too, and the Theme page shows the build's message.
  const fresh = await open(`${url}#view=component&name=button`);
  for (const each of [page, fresh]) {
    for (const platform of ["web", "material", "apple"]) {
      const frame = await frameOf(each, platform);
      expect(await frame.$("body[data-error]"), platform).toBeNull();
      await shown(frame, ["button"]);
    }
    expect(await each.$$eval("#frames .missing", (notes) => notes.filter((note) => !(note as HTMLElement).hidden).length)).toBe(0);
  }
  await fresh.click("#check");
  await fresh.waitForSelector("#theme:not([hidden])");
  expect(await fresh.textContent("#theme pre.build")).toStartWith("theme.toml does not build, so the outputs are as they were:");
  expect((await fresh.evaluate(() => document.body.innerText)).split("must be a hex like #rrggbb").length - 1).toBe(1);
  // Fixed on disk: the badge counts problems again, and the note goes.
  writeFileSync(join(dir, "theme.toml"), before);
  await page.waitForSelector('#check[data-count="0"]');
  expect(await page.$("#compare .kept")).toBeNull();
  expect(await page.textContent("#status")).toBe("");
  expect(await page.$("#status.problem")).toBeNull();
  for (const each of [page, fresh]) await each.close();
}, 60_000);

test("a mode removed from theme.toml while it is shown gives way to the first mode, and every view redraws", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=roles&mode=night`);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.evaluate(() => { document.getElementById("editor")!.dataset.old = ""; });
  writeFileSync(join(dir, "theme.toml"), before.replace(/\[modes\.night\][\s\S]*?(?=\[palette\])/, ""));
  await page.waitForSelector("#editor:not([data-old]) .scope, #editor .scope:not([data-old])");
  await page.waitForFunction(() => location.hash.includes("mode=day"));
  expect(errors).toEqual([]);
  expect(await page.$$eval('input[name="mode"]', (inputs) => inputs.map((each) => [(each as HTMLInputElement).value, (each as HTMLInputElement).checked]))).toEqual([["day", true]]);
  expect(await page.textContent("#editor .scope")).toBe("An edit here holds in day, and in each mode that does not set the role itself.");
  expect(await page.isVisible('#editor [data-role="color.accent.default"]')).toBe(true);
  await page.close();
}, 60_000);

test("a view folder's name may hold digits; one studio cannot route stops it at start, naming the folder", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const views = join(here, "../src/views");
  const good = join(views, "x1");
  mkdirSync(good);
  try {
    writeFileSync(join(good, "client.js"), "export const order = 50;\nexport const draw = () => {};\nexport const update = () => {};\n");
    const { url, server } = await studio(dir);
    expect((await (await fetch(`${url}api/state`)).json()).views).toContain("x1");
    expect((await fetch(`${url}views/x1/client.js`)).status).toBe(200);
    const page = await open(`${url}#view=screen`);
    expect(await page.$$eval("#frames figure", (figures) => figures.length)).toBe(3);
    await page.close();
    server.kill();
  } finally { rmSync(good, { recursive: true }); }
  const bad = join(views, "Bad_view");
  mkdirSync(bad);
  try {
    const { exitCode, out } = breacan(dir, "studio", "--port", "0");
    expect(exitCode).not.toBe(0);
    expect(out).toContain('studio: a view\'s folder name is lowercase letters, digits and "-", starting with a letter, not "Bad_view"');
  } finally { rmSync(bad, { recursive: true }); }
}, 60_000);

test("a narrow screen opens on one platform's tab, and every control stays on screen", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${url}#view=screen`);
  await page.waitForSelector("body[data-ready]");
  expect(route(page)).toMatchObject({ view: "screen", tab: "web" });
  // The frame scrolls to the screen within itself; studio's page stays at its top.
  await frameOf(page, "web");
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  expect(await page.$$eval("#frames figure", (figures) => figures.filter((each) => !each.hidden).map((each) => each.dataset.frame))).toEqual(["web"]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const offscreen = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, summary, iframe")]
    .filter((each) => each.checkVisibility())
    .filter((each) => {
      each.scrollIntoView({ block: "center", inline: "center" });
      const box = each.getBoundingClientRect();
      return box.width === 0 || box.left < 0 || box.right > window.innerWidth || each.tabIndex < 0;
    }).map((each) => each.id || each.dataset.name || each.dataset.tab || each.outerHTML.slice(0, 80)));
  expect(offscreen).toEqual([]);
  // The tabs switch platforms.
  await page.click('#tabs a[data-tab="apple"]');
  await page.waitForSelector('#tabs a[data-tab="apple"][aria-current]');
  expect(await page.$$eval("#frames figure", (figures) => figures.filter((each) => !each.hidden).map((each) => each.dataset.frame))).toEqual(["apple"]);
  // A link from a wide screen that asks for the compare row opens the first platform here, with no note, and the
  // narrow screen offers no compare tab.
  await page.goto(`${url}#view=component&name=button&tab=compare&mode=night`);
  await page.waitForSelector("body[data-ready]");
  expect(route(page)).toEqual({ view: "component", name: "button", tab: "web", mode: "night" });
  expect(await page.$$eval("#frames figure", (figures) => figures.filter((each) => !each.hidden).map((each) => each.dataset.frame))).toEqual(["web"]);
  expect(await page.isHidden('#tabs a[data-tab="compare"]')).toBe(true);
  expect(await page.textContent("#status")).toBe("");
  await page.close();
}, 60_000);

test("crossing the compare breakpoint in either direction rebuilds the tabs and settles the route again", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${url}#view=component&name=button&tab=compare&mode=night`);
  await page.waitForSelector("body[data-ready]");
  expect(route(page)).toEqual({ view: "component", name: "button", tab: "web", mode: "night" });
  expect(await page.isHidden('#tabs a[data-tab="compare"]')).toBe(true);
  // Widening shows the Compare tab at once, and a link that asks for it is honoured, with no reload.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForSelector('#tabs a[data-tab="compare"]', { state: "visible" });
  await page.evaluate(() => { location.hash = "view=component&name=button&tab=compare&mode=night"; });
  await page.waitForFunction(() => document.querySelector('#tabs a[data-tab="compare"][aria-current]'));
  expect(route(page)).toEqual({ view: "component", name: "button", tab: "compare", mode: "night" });
  expect(await page.textContent("#status")).toBe("");
  // Narrowing hides it and moves to the first platform.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForSelector('#tabs a[data-tab="compare"]', { state: "hidden" });
  expect(route(page)).toEqual({ view: "component", name: "button", tab: "web", mode: "night" });
  expect(await page.$$eval("#frames figure", (figures) => figures.filter((each) => !each.hidden).map((each) => each.dataset.frame))).toEqual(["web"]);
  await page.close();
}, 60_000);

test("the keyboard drives the mode switch, the platform tabs, the check badge, the navigator and the palette, and the focus stays put", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  const focused = () => page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    return element?.id || (element?.dataset.tab && `tab:${element.dataset.tab}`) || (element?.dataset.name && `nav:${element.dataset.name}`) || (element?.dataset.view && `view:${element.dataset.view}`) || element?.tagName;
  });
  // Tab forward until `target` has the focus.
  const tabTo = async (target: string) => {
    for (let presses = 0; presses < 300; presses++) {
      if (await focused() === target) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`the Tab key never reached ${target}`);
  };
  await tabTo("mode-day");
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(() => location.hash.includes("mode=night"));
  expect(await focused()).toBe("mode-night");
  expect(await (await frameOf(page, "web")).evaluate(() => document.documentElement.dataset.theme)).toBe("night");
  await tabTo("check");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#theme:not([hidden])");
  expect([route(page).view, await focused()]).toEqual(["theme", "check"]);
  // The Library's components show once the Library is open.
  await tabTo("nav:sign-in");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash.includes("view=screen"));
  await tabTo("nav:button");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash.includes("name=button"));
  expect(await focused()).toBe("nav:button");
  await tabTo("tab:material");
  await page.keyboard.press("Enter");
  await page.waitForSelector('#tabs a[data-tab="material"][aria-current]');
  expect([route(page).tab, await focused()]).toEqual(["material", "tab:material"]);
  // The Theme page's palette: a colour opens its editor, and night's value is typed and sent with Enter.
  await tabTo("view:theme");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#theme-palette");
  await tabTo("swatch-sea");
  await page.keyboard.press("Enter");
  await tabTo("palette-sea-text");
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.type("#5ba4ef");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#status:text('Saved sea and rebuilt')");
  expect(changed(before, read(dir, "theme.toml"))).toEqual(['sea = "#5ba4ef"']);
  expect(await focused()).toBe("palette-sea-text");
  await page.close();
}, 60_000);

test("a palette edit in studio writes its one line of theme.toml, rebuilds and reloads the frames, and breacan check passes", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.check('input[name="mode"][value="day"]');
  await page.click("#swatch-sea");
  const hex = page.locator('[data-palette="sea"] input[type="text"]');
  await hex.fill("#0a4f96");
  await hex.press("Enter");
  await page.waitForSelector("#status:text('Saved sea and rebuilt')");
  expect(changed(before, read(dir, "theme.toml"))).toEqual(['sea = "#0a4f96" # the accent']);
  expect(read(dir, "styles/tokens.css")).toContain("--palette-sea: #0a4f96;");
  // The Theme page draws the new value, and every frame reloads with it.
  await page.waitForFunction(() => document.querySelector('#theme-colours [data-mode="day"] [data-role="color.accent.default"] code')?.textContent === "#0a4f96");
  await page.goto(`${url}#view=screen`);
  for (const platform of ["web", "material", "apple"]) {
    const frame = await frameOf(page, platform);
    await frame.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--color-accent-default").trim() === "#0a4f96");
  }
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0 });
  await page.close();
}, 60_000);

test("an edit keeps the focused control and the open role groups across the redraw", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=roles`);
  await page.click('details[data-group="corner"] > summary');
  // Mark the controls drawn now, so the test knows when the redraw after the edit has replaced them.
  await page.evaluate(() => { for (const each of document.querySelectorAll("#editor input")) each.setAttribute("data-old", ""); });
  const field = page.locator("#role-corner-control");
  await field.fill("8px");
  await field.press("Enter");
  await page.waitForSelector("#role-corner-control:not([data-old])");
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("role-corner-control");
  expect(await page.evaluate(() => (document.querySelector('details[data-group="corner"]') as HTMLDetailsElement).open)).toBe(true);
  // The palette's editor on the Theme page keeps its focus across the redraw too.
  await page.goto(`${url}#view=theme`);
  await page.click("#swatch-sea");
  await page.evaluate(() => { for (const each of document.querySelectorAll("#theme input")) each.setAttribute("data-old", ""); });
  await page.fill("#palette-sea-text", "#0a4f96");
  await page.press("#palette-sea-text", "Enter");
  await page.waitForSelector("#palette-sea-text:not([data-old])");
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("palette-sea-text");
  await page.close();
}, 60_000);

test("an edit studio cannot send says so, and the page says when it lost studio", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url, server } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.click("#swatch-sea");
  server.kill();
  await server.exited;
  const hex = page.locator("#palette-sea-text");
  await hex.fill("#0a4f96");
  await hex.press("Enter");
  await page.waitForFunction(() => /^Studio did not answer the edit of sea|^Lost the connection to studio/.test(document.getElementById("status")!.textContent ?? ""));
  await page.waitForSelector("#status.problem");
  expect(await page.textContent("#status")).not.toContain("Saving");
  await page.close();
}, 60_000);

test("an edit the server accepts and never answers ends, after the wait, saying the outcome is unknown", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage();
  // The page's timers run on a clock the test moves, so the 30 s wait passes at once.
  await page.clock.install();
  await page.goto(`${url}#view=theme`);
  await page.waitForSelector("body[data-ready]");
  await page.click("#swatch-sea");
  // The edit reaches a handler that accepts it and never answers.
  await page.route("**/api/edit", () => {});
  const hex = page.locator("#palette-sea-text");
  await hex.fill("#0a4f96");
  await hex.press("Enter");
  await page.waitForSelector("#status:text('Saving sea')");
  await page.clock.runFor(29_000);
  expect(await page.textContent("#status")).toStartWith("Saving sea");
  await page.clock.runFor(2_000);
  await page.waitForSelector("#status.problem:text('whether it was saved is unknown')");
  // The palette was redrawn from the server: the field shows theme.toml's value, not the unanswered one.
  await page.waitForFunction(() => (document.getElementById("palette-sea-text") as HTMLInputElement).value === "#0b5cad");
  await page.close();
}, 60_000);

test("a role edit in another mode goes to that mode's table after its last key; back to the base removes just that line", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const response = await post(url, { mode: "night", table: "roles", key: "color.border.strong", value: "sea" });
  expect(await response.json()).toEqual({ saved: "modes.night.roles.color.border.strong" });
  const after = read(dir, "theme.toml");
  expect(after).toContain('[modes.night.roles]\ncolor.on-accent.default = "ink"\ncolor.border.strong = "sea"\n\n[palette]');
  expect(breacan(dir, "check").exitCode).toBe(0);
  expect((await post(url, { mode: "night", table: "roles", key: "color.border.strong", value: null })).status).toBe(200);
  // The key's line goes, and nothing else.
  expect(read(dir, "theme.toml")).toBe(before);
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("on a theme whose modes come from its kit, an edit in another mode goes to that mode's table and reaches that mode", async () => {
  const dir = project();
  // The fixture's theme becomes the kit; the project's own theme.toml only starts from it.
  mkdirSync(join(dir, "kit"));
  writeFileSync(join(dir, "kit/theme.toml"), read(dir, "theme.toml"));
  writeFileSync(join(dir, "theme.toml"), 'name = "harbour"\nbase = "kit/theme.toml"\n');
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const response = await post(url, { mode: "night", table: "palette", key: "sea", value: "#5ba4ef" });
  expect(await response.json()).toEqual({ saved: "modes.night.palette.sea" });
  expect(read(dir, "theme.toml")).toContain('[modes.night.palette]\nsea = "#5ba4ef"');
  expect(read(dir, "styles/tokens.css")).toMatch(/\[data-theme="night"\] \{[^}]*--palette-sea: #5ba4ef;/);
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("an edit to a symlinked theme.toml keeps the link and the file's mode, and leaves no temporary file", async () => {
  const dir = project();
  // theme.toml is a link to a file in another folder, readable by its group only.
  mkdirSync(join(dir, "shared"));
  renameSync(join(dir, "theme.toml"), join(dir, "shared/theme.toml"));
  symlinkSync("shared/theme.toml", join(dir, "theme.toml"));
  chmodSync(join(dir, "shared/theme.toml"), 0o640);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  expect(await (await post(url, { mode: "day", table: "palette", key: "sea", value: "#0a4f96" })).json()).toEqual({ saved: "palette.sea" });
  expect(lstatSync(join(dir, "theme.toml")).isSymbolicLink()).toBe(true);
  expect(read(dir, "shared/theme.toml")).toContain('sea = "#0a4f96" # the accent');
  expect(statSync(join(dir, "shared/theme.toml")).mode & 0o777).toBe(0o640);
  expect([...readdirSync(dir), ...readdirSync(join(dir, "shared"))].filter((file) => file.endsWith(".tmp"))).toEqual([]);
});

test("a length typed another way, such as .5rem, saves as the value it is", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const response = await post(url, { mode: "day", table: "roles", key: "corner.control", value: ".5rem" });
  expect(await response.json()).toEqual({ saved: "roles.corner.control" });
  expect(read(dir, "theme.toml")).toContain('corner.control = ".5rem"');
  // A whole-number px length is also a valid palette name, and still saves as the length it is.
  expect(await (await post(url, { mode: "day", table: "roles", key: "corner.control", value: "10px" })).json()).toEqual({ saved: "roles.corner.control" });
  expect(read(dir, "theme.toml")).toContain('corner.control = "10px"');
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("an edit whose build fails leaves theme.toml and the outputs as they were, and says why", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const response = await post(url, { mode: "day", table: "roles", key: "color.text.default", value: "paper" });
  expect(response.status).toBe(400);
  expect((await response.json()).error).toMatch(/^not saved, theme.toml is as it was: the mode "day" does not hold:\ncolor.text.default/);
  expect(read(dir, "theme.toml")).toBe(before);
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("a bad edit fails naming what is wrong, and writes nothing", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const cases: [unknown, string][] = [
    [{ mode: "dusk", table: "palette", key: "sea", value: "#000000" }, 'mode "dusk" is not one of this theme\'s (day, night)'],
    [{ mode: "day", table: "palette", key: "sea", value: "blue" }, 'palette.sea must be a hex like #rrggbb, not "blue"'],
    [{ mode: "day", table: "roles", key: "color.text.nope", value: "sea" }, '"color.text.nope" is not a role studio edits'],
    [{ mode: "day", table: "roles", key: "corner.control", value: "sea" }, 'corner.control takes a px or rem length, not "sea"'],
    [{ mode: "day", table: "fonts", key: "body", value: "x" }, 'an edit\'s table is "palette" or "roles", not "fonts"'],
    [{ mode: "day", table: "roles", key: "color.scrim", value: null }, "theme.toml does not set roles.color.scrim on a line of its own"],
  ];
  for (const [edit, message] of cases) {
    const response = await post(url, edit);
    expect(response.status).toBe(400);
    expect((await response.json()).error).toContain(message);
  }
  expect(read(dir, "theme.toml")).toBe(before);
});

// A config with the web renderer and an addon of its own, whose output `own` renders as `render` says.
const own = (render: string) => `import { defineAddon, defineConfig, defineOutput } from "breacan";
import type { Frame } from "playwright-core";
import { SPEC } from "breacan/components";
import web, { anatomyTable, renderComponent } from "breacan/web";
import studio from "@breacan/studio";

// A marked instance of every component, as the renderer contract asks.
const instances = Object.entries(SPEC.components).map(([name, spec]) => renderComponent(name, spec.example)).join("");

const own = defineAddon({ name: "own", parts: [defineOutput({ name: "own", write: () => [], render: ${render} })] });
export default defineConfig({ addons: [web, own, studio], options: { breacan: { path: "styles/tokens.css" } } });
`;

test("only outputs with a renderer get a frame, any output's name works, and a page's own files are served beside it", async () => {
  const dir = project(own(`() => ({ html: \`<!doctype html><link rel="stylesheet" href="look.css"><p data-component="button">own</p>\${instances}\`, files: [{ path: "look.css", content: "p { color: CanvasText; }" }], anatomy: anatomyTable() })`));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  expect(await page.$$eval("iframe[data-renderer]", (frames) => frames.map((each) => each.getAttribute("data-renderer")))).toEqual(["web", "own"]);
  const frame = await frameOf(page, "own");
  // The page's own stylesheet loads; studio's, which hides the rest of a page in the compare row, is not the page's.
  expect(await frame.evaluate(() => [...document.styleSheets].filter((sheet) => (sheet.ownerNode as Element).id !== "studio-view").length)).toBe(1);
  const file = await fetch(`${url}frame/own/look.css`);
  expect([file.status, file.headers.get("content-type"), await file.text()]).toEqual([200, "text/css", "p { color: CanvasText; }"]);
  for (const path of ["frame/own/nope.css", "frame/css/", "frame/nowhere/"]) expect((await fetch(`${url}${path}`)).status, path).toBe(404);
  await page.close();
}, 60_000);

test("a renderer that fails gets a frame that says why, and the other frames still draw", async () => {
  const dir = project(own(`() => { throw new Error("own cannot draw this"); }`));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  expect(await (await frameOf(page, "own")).textContent("body[data-error] pre")).toContain("own cannot draw this");
  expect(await (await frameOf(page, "web")).$('[data-component="button"]')).not.toBeNull();
  await page.close();
}, 60_000);

test("a project with no renderer says how to get one", async () => {
  const dir = project(`import { defineConfig } from "breacan";\nimport studio from "@breacan/studio";\nexport default defineConfig({ addons: [studio], options: { breacan: { path: "styles/tokens.css" } } });\n`);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  expect(await page.textContent("#frames .none")).toBe("This project has no output with a renderer. Add one, such as breacan/web, to see the theme here.");
  await page.close();
}, 60_000);

test("--dev adds a frame of the project's own pages; a bad flag fails naming it", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const site = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("<!doctype html><title>site</title><h1 id=live>The project's page</h1>", { headers: { "Content-Type": "text/html" } }) });
  try {
    const { url } = await studio(dir, "--dev", `http://localhost:${site.port}/`);
    const page = await open(`${url}#view=screen`);
    // The dev frame is another origin, so it shows only on its own tab.
    expect(await page.isHidden('[data-frame="dev"]')).toBe(true);
    await page.click('#tabs a[data-tab="dev"]');
    const frame = await (await page.$('[data-frame="dev"] iframe'))!.contentFrame();
    await frame!.waitForSelector("#live");
    expect(await frame!.textContent("#live")).toBe("The project's page");
    await page.close();
  } finally { site.stop(); }
  expect(breacan(dir, "studio", "--dev", "file:///etc/passwd").out).toContain('studio: --dev must be an http or https URL, not "file:///etc/passwd"');
  expect(breacan(dir, "studio", "--dev", "nowhere").out).toContain('studio: --dev must be a URL such as http://localhost:5173, not "nowhere"');
  expect(breacan(dir, "studio", "--port", "http").out).toContain('studio: --port must be a port number from 0 to 65535, not "http"');
  expect(breacan(dir, "studio", "--prot", "1").out).toContain('studio: unknown option "--prot"; the known options are --port, --dev');
  expect(breacan(dir, "studio", "--help").out).toContain("usage: breacan studio [--port <n>] [--dev <url>]");
}, 60_000);

test("an edit to theme.toml on disk rebuilds and reloads; one that does not build is reported, and the outputs stay", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const listen = async (ms: number, during: () => unknown) => {
    const reader = (await fetch(`${url}api/events`)).body!.getReader();
    let text = "";
    const reading = (async () => { for (let chunk; !(chunk = await reader.read()).done; ) text += new TextDecoder().decode(chunk.value); })().catch(() => {});
    await during();
    await Bun.sleep(ms);
    await reader.cancel();
    await reading;
    return text;
  };
  const before = read(dir, "theme.toml");
  expect(await listen(1500, () => writeFileSync(join(dir, "theme.toml"), before.replace('paper = "#f7f9fb"', 'paper = "#fafafa"')))).toContain("event: reload");
  expect(read(dir, "styles/tokens.css")).toContain("--palette-paper: #fafafa;");
  const state = await (await fetch(`${url}api/state`)).json();
  expect(state.editor.modes[0].palette.paper).toBe("#fafafa");
  const css = read(dir, "styles/tokens.css");
  expect(await listen(1500, () => writeFileSync(join(dir, "theme.toml"), `${before}\n[roles.oops\n`))).toContain("event: problem");
  expect(read(dir, "styles/tokens.css")).toBe(css);
  // The problem is held, so a page opened now shows it.
  expect((await (await fetch(`${url}api/state`)).json()).problem).toStartWith("theme.toml does not build, so the outputs are as they were: theme.toml: not valid TOML");
  const page = await open(`${url}#view=screen`);
  expect(await page.textContent("#status.problem")).toStartWith("theme.toml does not build");
  await page.close();
  expect(await listen(1500, () => rmSync(join(dir, "theme.toml")))).toContain("theme.toml cannot be read (ENOENT");
  expect(await listen(1500, () => writeFileSync(join(dir, "theme.toml"), before))).toContain("event: reload");
  expect((await (await fetch(`${url}api/state`)).json()).problem).toBeUndefined();
}, 60_000);

// A raw request, so the test sets Host itself, as a DNS-rebinding page's browser would.
const raw = (port: number, path: string, host: string, body?: string) => new Promise<number>((done, fail) => {
  const request = body === undefined ? `GET ${path} HTTP/1.1\r\nHost: ${host}\r\n` : `POST ${path} HTTP/1.1\r\nHost: ${host}\r\nOrigin: http://${host}\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\n`;
  const socket = connect(port, "127.0.0.1", () => socket.write(`${request}Connection: close\r\n\r\n${body ?? ""}`));
  let reply = "";
  socket.on("data", (chunk) => { reply += chunk; });
  socket.on("end", () => done(Number(reply.split(" ")[1])));
  socket.on("error", fail);
});

test("only studio's own page can edit, and only on its loopback names; a rebound name can neither read nor write", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url, port } = await studio(dir);
  const edit = { mode: "day", table: "palette", key: "sea", value: "#00ff00" };
  expect((await post(url, edit, "https://example.com")).status).toBe(403);
  expect((await fetch(`${url}api/edit`, { method: "POST", headers: { Origin: url.slice(0, -1), "Content-Type": "text/plain" }, body: JSON.stringify(edit) })).status).toBe(403);
  expect(await raw(port, "/api/edit", `rebind.example:${port}`, JSON.stringify(edit))).toBe(403);
  for (const path of ["/", "/api/state", "/frame/web/"]) {
    expect(await raw(port, path, `rebind.example:${port}`)).toBe(403);
    expect(await raw(port, path, `[::1]:${port}`)).toBe(403);
    expect(await raw(port, path, `localhost:${port}`)).toBe(200);
  }
  expect(read(dir, "theme.toml")).toBe(before);
  // No other site may frame the editor.
  for (const path of ["", "frame/web/"]) expect((await fetch(`${url}${path}`)).headers.get("content-security-policy")).toBe("frame-ancestors 'self'");
});

test("the event stream stays open past Bun's idle timeout", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const reader = (await fetch(`${url}api/events`)).body!.getReader();
  let ended: unknown = false;
  (async () => { while (!(await reader.read()).done); ended = "closed"; })().catch((error) => { ended = error; });
  await Bun.sleep(12_000);
  expect(ended).toBe(false);
  await reader.cancel();
}, 20_000);
