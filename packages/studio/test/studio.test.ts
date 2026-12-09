// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan studio` on a fixture project, run by the real CLI and driven in Chrome through playwright-core. The fixture
// lists the real renderers: the core's web, and the workspace's @breacan/material and @breacan/apple.
import { expect, test } from "bun:test";
import { chmodSync, cpSync, lstatSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { SPEC } from "breacan/components";
import { breacan, browser, changed, frameOf, here, open, post, project, read, route, setup, shown, studio, unresolved } from "./harness.ts";

setup();

test("studio shows a web, an iOS and an Android column, each with every component and no unresolved role, in every mode", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  // A column per platform that is on, each drawn by the renderer of the system it follows: Web by the core's, iOS by
  // Apple's and Android by Material's.
  expect(await page.$$eval("iframe[data-platform]", (frames) => frames.map((each) => [each.getAttribute("data-platform"), each.getAttribute("data-renderer")]))).toEqual([["web", "tartan"], ["ios", "apple"], ["android", "material"]]);
  for (const mode of ["day", "night"]) {
    await page.check(`input[name="mode"][value="${mode}"]`);
    for (const platform of ["tartan", "material", "apple"]) {
      const frame = await frameOf(page, platform);
      expect(await frame.evaluate(() => document.documentElement.dataset.theme)).toBe(mode);
      for (const component of Object.keys(SPEC.components)) expect(await frame.$(`[data-component="${component}"]`), `${platform} ${component}`).not.toBeNull();
      if (platform === "tartan") for (const screen of Object.keys(SPEC.screens)) expect(await frame.$(`[data-screen="${screen}"]`), screen).not.toBeNull();
      expect(await unresolved(frame), `${platform} in ${mode}`).toEqual([]);
    }
  }
  // The modes differ in each frame: night's surface is not day's.
  const surface = async (mode: string) => {
    await page.check(`input[name="mode"][value="${mode}"]`);
    return (await frameOf(page, "tartan")).evaluate(() => getComputedStyle(document.body).backgroundColor);
  };
  expect(await surface("night")).not.toBe(await surface("day"));
  await page.close();
});

test("a screen opens alone in every frame; a component shows alone at the top of each; the frames scroll together", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 1600, height: 600 } });
  await page.goto(`${url}#view=screen`);
  await page.waitForSelector("body[data-ready]");
  const [first] = Object.keys(SPEC.screens);
  expect(route(page)).toEqual({ view: "screen", name: first, mode: "day" });
  for (const platform of ["tartan", "material", "apple"]) {
    const frame = await frameOf(page, platform);
    await shown(frame, [first!]);
  }
  await page.click('#library-panel a[data-name="button"]');
  for (const platform of ["tartan", "material", "apple"]) {
    const frame = await frameOf(page, platform);
    await shown(frame, ["button"]);
    // Every visible instance is a button's, and the section starts at the top of the frame.
    expect(await frame.evaluate(() => [...document.querySelectorAll<HTMLElement>("[data-component]")].filter((each) => each.checkVisibility()).every((each) => each.dataset.component === "button")), platform).toBe(true);
    expect(await frame.evaluate(() => [window.scrollY, Math.round(document.querySelector('[data-component="button"]:not([data-variant])')!.getBoundingClientRect().top) < 100]), platform).toEqual([0, true]);
  }
  // The button's cases are taller than a frame: scrolling the web frame scrolls the others to the same share of theirs.
  const web = await frameOf(page, "tartan");
  for (const platform of ["tartan", "material", "apple"]) expect(await (await frameOf(page, platform)).evaluate(() => document.documentElement.scrollHeight - window.innerHeight > 100), platform).toBe(true);
  await web.evaluate(() => window.scrollTo(0, (document.documentElement.scrollHeight - window.innerHeight) / 2));
  for (const platform of ["material", "apple"]) {
    await (await frameOf(page, platform)).waitForFunction(() => {
      const share = window.scrollY / (document.documentElement.scrollHeight - window.innerHeight);
      return Math.abs(share - 0.5) < 0.02;
    });
  }
  // The Library opens on its first component.
  await page.click('#navigator a.place[data-place="theme"]');
  await page.click('#navigator a.place[data-place="library"]');
  await page.waitForFunction(() => location.hash.includes("view=component"));
  expect(route(page)).toEqual({ view: "component", name: Object.keys(SPEC.components)[0], mode: "day" });
  await shown(await frameOf(page, "material"), [Object.keys(SPEC.components)[0]!]);
  await page.close();
});

test("Preview names each column by its platform, in the bar too", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  const labels = ["Web", "iOS", "Android"];
  expect(await page.$$eval("#bar-cols label", (list) => list.map((each) => each.textContent))).toEqual(labels);
  expect(await page.$$eval("#frames figcaption strong", (list) => list.map((each) => each.textContent))).toEqual(labels);
  await page.close();
});

test("the header shows the foundation and a check badge that counts what breacan check prints and opens the review panel", async () => {
  const dir = project();
  writeFileSync(join(dir, "theme.toml"), read(dir, "theme.toml").replace('name = "harbour"\n', 'name = "harbour"\nfoundation = "material"\n'));
  expect(breacan(dir, "build").exitCode).toBe(0);
  // Two outputs edited by hand: check prints a line for each.
  for (const file of ["styles/tokens.css", "styles/components.css"]) writeFileSync(join(dir, file), `${read(dir, file)}\n`);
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
  await page.waitForSelector("#review:not([hidden]) .problem");
  expect(route(page)).toMatchObject({ view: "theme", mode: "day", review: "open" });
  expect(await page.isHidden("#library")).toBe(true);
  expect(await page.$$eval("#theme .problems li", (items) => items.map((each) => each.textContent))).toEqual(printed.map((line) => line.replace(/^breacan: /, "").replace(/[;,]?\s*(?:change the kit's inputs and )?run breacan build(?: to make it, then commit it)?\.?$/, "").trim()));
  // Once the outputs are rebuilt, the check passes and the badge goes.
  expect(breacan(dir, "build").exitCode).toBe(0);
  const fresh = await studio(dir);
  const again = await open(fresh.url);
  expect([await again.getAttribute("#check", "data-count"), await again.isHidden("#check")]).toEqual(["0", true]);
  await page.close();
  await again.close();
});

test("a link copied from the address bar reopens the same view, columns, mode and part", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=slider&part=thumb`);
  await page.check('input[name="mode"][value="night"]');
  await page.click('#bar-cols label:has-text("Web")');
  await page.waitForFunction(() => location.hash.includes("cols="));
  const link = page.url();
  expect(route(page)).toEqual({ view: "component", name: "slider", cols: "ios,android", mode: "night", part: "thumb" });
  const reopened = await open(link);
  expect(route(reopened)).toEqual({ view: "component", name: "slider", cols: "ios,android", mode: "night", part: "thumb" });
  expect(await reopened.getAttribute('#library-panel a[data-name="slider"]', "aria-current")).toBe("page");
  expect(await reopened.isChecked('input[name="library-cols"][value="web"]')).toBe(false);
  expect(await reopened.isChecked('input[name="mode"][value="night"]')).toBe(true);
  expect(await (await frameOf(reopened, "material")).evaluate(() => document.documentElement.dataset.theme)).toBe("night");
  // Another component drops the part, which was the slider's.
  await reopened.click('#library-panel a[data-name="button"]');
  await reopened.waitForFunction(() => location.hash.includes("name=button"));
  expect(route(reopened)).toEqual({ view: "component", name: "button", cols: "ios,android", mode: "night" });
  // A link to a view studio does not have opens the Theme page, and says what it could not show.
  const unknown = await open(`${url}#view=nowhere&name=nothing&mode=dusk`);
  expect(route(unknown)).toEqual({ view: "theme", mode: "day" });
  expect(await unknown.textContent("#status.problem")).toBe('No view "nowhere". No Theme "nothing". No mode "dusk". Showing Theme.');
  for (const each of [page, reopened, unknown]) await each.close();
});

test("a link's note on what studio lacks clears on the next view; a panel link names the panel", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=nope`);
  expect(await page.textContent("#status.problem")).toBe('No component "nope". Showing button.');
  await page.click('#library-panel a[data-name="slider"]');
  await page.waitForSelector('#library-panel a[data-name="slider"][aria-current]');
  expect(await page.textContent("#status")).toBe("");
  expect(await page.$("#status.problem")).toBeNull();
  const panel = await open(`${url}#view=project-panel&name=mealie`);
  expect(await panel.textContent("#status.problem")).toBe('No panel "mealie". Showing Theme.');
  // A page that takes no name says so by its label.
  const theme = await open(`${url}#view=theme&name=button`);
  expect(await theme.textContent("#status.problem")).toBe('No Theme "button". Showing Theme.');
  for (const each of [page, panel, theme]) await each.close();
});

test("the navigator holds exactly Theme, Preview and Files on a kit with nothing of its own, and the inspector shows beside the Library only", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  // Loading Theme logs no error and makes no request that fails, the browser's own request for an icon included.
  const quiet = await browser.newPage();
  const wrong: string[] = [];
  quiet.on("console", (message) => message.type() === "error" && wrong.push(`${message.text()} ${message.location().url}`));
  quiet.on("pageerror", (error) => wrong.push(error.message));
  quiet.on("requestfailed", (request) => wrong.push(`failed: ${request.url()}`));
  quiet.on("response", (response) => response.status() >= 400 && wrong.push(`${response.status()}: ${response.url()}`));
  await quiet.goto(`${url}#view=theme`);
  await quiet.waitForSelector("#theme-guidance");
  // The icon is asked for after the load, with no event to wait on.
  await quiet.waitForTimeout(1000);
  expect(wrong).toEqual([]);
  await quiet.close();
  const page = await open(`${url}#view=screen`);
  // The fixture adds no screen, panel or action of its own, so Project is not a place.
  expect(await page.$$eval("#navigator a.place", (links) => links.map((each) => each.textContent))).toEqual(["Theme", "Preview", "Files"]);
  expect(await page.getAttribute('#navigator a.place[data-place="library"]', "aria-current")).toBe("true");
  // Theme's pages: the specimen and Tokens; Review is a panel the badge opens.
  await page.click('#navigator a.place[data-place="theme"]');
  expect(await page.$$eval('#navigator li[data-place="theme"] a:not(.place)', (links) => links.map((each) => each.textContent))).toEqual(["Tokens"]);
  const visible = () => page.isVisible("#inspector");
  for (const [view, region] of [["theme", "theme"], ["values", "values"], ["files", "files"]]) {
    await page.goto(`${url}#view=${view}`);
    await page.waitForSelector(`#${region}:not([hidden])`);
    expect(await visible(), view).toBe(false);
  }
  await page.close();
});

test("when theme.toml stops building, the badge says so, the frames keep the last good build, and no caption says a part is missing", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${url}#view=component&name=button`);
  await page.waitForSelector("body[data-ready]");
  for (const platform of ["tartan", "material", "apple"]) await shown(await frameOf(page, platform), ["button"]);
  writeFileSync(join(dir, "theme.toml"), before.replace('ink = "#1b2430"', 'ink = "#zzzzzz"'));
  await page.waitForSelector('#check[data-count="build"]');
  expect(await page.textContent("#check")).toBe("Build fails");
  // The status line says it in short; the build's message shows once, on the Theme page.
  expect(await page.textContent("#status.problem")).toBe("theme.toml does not build. The Theme page says why.");
  expect(await page.textContent("#library .kept")).toBe("theme.toml does not build. The frames show the last build that worked.");
  // A page opened now gets the last good frames too, and the Theme page shows the build's message.
  const fresh = await open(`${url}#view=component&name=button`);
  for (const each of [page, fresh]) {
    for (const platform of ["tartan", "material", "apple"]) {
      const frame = await frameOf(each, platform);
      expect(await frame.$("body[data-error]"), platform).toBeNull();
      await shown(frame, ["button"]);
    }
    expect(await each.$$eval("#frames .missing", (notes) => notes.filter((note) => !(note as HTMLElement).hidden).length)).toBe(0);
  }
  await fresh.click('#navigator a.place[data-place="theme"]');
  await fresh.waitForSelector("#theme:not([hidden])");
  expect(await fresh.textContent("#theme pre.build")).toStartWith("theme.toml does not build, so the files are as they were:");
  expect((await fresh.evaluate(() => document.body.innerText)).split("must be a hex like #rrggbb").length - 1).toBe(1);
  // Fixed on disk: the badge counts problems again, and the note goes.
  writeFileSync(join(dir, "theme.toml"), before);
  await page.waitForSelector('#check[data-count="0"]', { state: "attached" });
  expect(await page.$("#library .kept")).toBeNull();
  expect(await page.textContent("#status")).toBe("");
  expect(await page.$("#status.problem")).toBeNull();
  for (const each of [page, fresh]) await each.close();
});

test("a mode removed from theme.toml while it is shown gives way to the first mode, and every view redraws", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=values&mode=night`);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.click("#edit-color-accent-default");
  expect(await page.textContent("#values .edit .scope")).toBe("An edit here holds in night only.");
  writeFileSync(join(dir, "theme.toml"), before.replace(/\[modes\.night\][\s\S]*?(?=\[palette\])/, ""));
  await page.waitForFunction(() => location.hash.includes("mode=day"));
  expect(errors).toEqual([]);
  expect(await page.$$eval('input[name="mode"]', (inputs) => inputs.map((each) => [(each as HTMLInputElement).value, (each as HTMLInputElement).checked]))).toEqual([["day", true]]);
  await page.waitForFunction(() => document.querySelector("#values .edit .scope")?.textContent === "An edit here holds in day, and in each mode that does not set the role itself.");
  expect(await page.isVisible('#values .token[data-path="color.accent.default"]')).toBe(true);
  await page.close();
});

test("a view folder's name may hold digits; one studio cannot route stops it at start, naming the folder", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  // The project gets its own copy of studio, so the views added here reach no other studio, in this run or another
  // run from the same checkout.
  const own = join(dir, "node_modules/@breacan/studio");
  const shared = join(here, "..");
  rmSync(own);
  cpSync(shared, own, { recursive: true, filter: (path) => !["test", "node_modules"].some((skip) => path.startsWith(join(shared, skip))) });
  const views = join(own, "src/views");
  const good = join(views, "x1");
  mkdirSync(good);
  writeFileSync(join(good, "client.js"), "export const order = 50;\nexport const draw = () => {};\nexport const update = () => {};\n");
  const { url, server } = await studio(dir);
  expect((await (await fetch(`${url}api/state`)).json()).views).toContain("x1");
  expect((await fetch(`${url}views/x1/client.js`)).status).toBe(200);
  const page = await open(`${url}#view=screen`);
  expect(await page.$$eval("#frames figure", (figures) => figures.length)).toBe(3);
  await page.close();
  server.kill();
  mkdirSync(join(views, "Bad_view"));
  const { exitCode, out } = breacan(dir, "studio", "--port", "0");
  expect(exitCode).not.toBe(0);
  expect(out).toContain('studio: a view\'s folder name is lowercase letters, digits and "-", starting with a letter, not "Bad_view"');
});

test("a narrow screen stacks the columns, and every control stays on screen", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${url}#view=screen`);
  await page.waitForSelector("body[data-ready]");
  expect(route(page)).toMatchObject({ view: "screen" });
  // The frame scrolls to the screen within itself; studio's page stays at its top.
  await frameOf(page, "tartan");
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  const lefts = await page.$$eval("#frames figure", (figures) => figures.filter((each) => !(each as HTMLElement).hidden).map((each) => Math.round(each.getBoundingClientRect().left)));
  expect(new Set(lefts).size).toBe(1);
  expect(lefts).toHaveLength(3);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // A segmented control's input is see-through over its label, so its label is what must be on screen.
  const offscreen = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("a[href], button, input, select, summary, iframe")]
    .filter((each) => each.checkVisibility() || (each instanceof HTMLInputElement && each.closest(".segmented, .modes")?.checkVisibility()))
    .filter((each) => {
      const shown = each instanceof HTMLInputElement && each.closest(".segmented, .modes") ? each.closest("label")! : each;
      shown.scrollIntoView({ block: "center", inline: "center" });
      const box = shown.getBoundingClientRect();
      return box.width === 0 || box.left < 0 || box.right > window.innerWidth || each.tabIndex < 0;
    }).map((each) => each.id || each.dataset.name || each.outerHTML.slice(0, 80)));
  expect(offscreen).toEqual([]);
  await page.close();
});

test("the keyboard drives the mode switch, the check badge, the navigator, the Library and the palette, and the focus stays put", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  // A file edited by hand, so the check fails and the badge shows.
  writeFileSync(join(dir, "styles/tokens.css"), `${read(dir, "styles/tokens.css")}\n`);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  const focused = () => page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    return element?.id || (element?.dataset.name && `nav:${element.dataset.name}`) || (element?.dataset.view && `view:${element.dataset.view}`) || element?.tagName;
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
  expect(await (await frameOf(page, "tartan")).evaluate(() => document.documentElement.dataset.theme)).toBe("night");
  await tabTo("check");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#review:not([hidden]) .problem");
  expect([route(page).view, route(page).review, await focused()]).toEqual(["screen", "open", "check"]);
  await page.keyboard.press("Enter");
  await page.waitForSelector("#review", { state: "hidden" });
  // The Library's place opens on its first component, and its panel lists the rest.
  await tabTo("nav:button");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash.includes("view=component"));
  await tabTo("nav:slider");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash.includes("name=slider"));
  expect(await focused()).toBe("nav:slider");
  // A column's box takes Space, and the focus stays on it.
  await tabTo("library-cols-android");
  await page.keyboard.press("Space");
  await page.waitForFunction(() => location.hash.includes("cols="));
  expect([route(page).cols, await focused()]).toEqual(["web,ios", "library-cols-android"]);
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
});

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
  for (const platform of ["tartan", "material", "apple"]) {
    const frame = await frameOf(page, platform);
    await frame.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue("--color-accent-default").trim() === "#0a4f96");
  }
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0 });
  await page.close();
});

test("a palette edit keeps the focused control across the redraw", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.click("#swatch-sea");
  await page.evaluate(() => { for (const each of document.querySelectorAll("#theme input")) each.setAttribute("data-old", ""); });
  await page.fill("#palette-sea-text", "#0a4f96");
  await page.press("#palette-sea-text", "Enter");
  await page.waitForSelector("#palette-sea-text:not([data-old])");
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("palette-sea-text");
  await page.close();
});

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
});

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
  // Paused, the clock moves only when the test moves it: a slow machine's own seconds cannot carry it past the wait.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
  await hex.press("Enter");
  await page.waitForSelector("#status:text('Saving sea')");
  await page.clock.runFor(29_000);
  expect(await page.textContent("#status")).toStartWith("Saving sea");
  await page.clock.runFor(2_000);
  await page.waitForSelector("#status.problem:text('whether it was saved is unknown')");
  // The palette was redrawn from the server: the field shows theme.toml's value, not the unanswered one.
  await page.waitForFunction(() => (document.getElementById("palette-sea-text") as HTMLInputElement).value === "#0b5cad");
  await page.close();
});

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
  writeFileSync(join(dir, "theme.toml"), 'name = "harbour"\ntheme = "kit/theme.toml"\n');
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

// A config with the web renderer and an addon of its own: a design system iOS follows (Apple's values, under the
// addon's own name), and an output on iOS whose renderer draws it, as `render` says.
const own = (render: string) => `import { defineAddon, defineConfig, defineOutput } from "breacan";
import { SPEC } from "breacan/components";
import web, { anatomyTable, renderComponent } from "breacan/web";
import apple from "@breacan/apple";
import studio from "@breacan/studio";

// A marked instance of every component, as the renderer contract asks.
const instances = Object.entries(SPEC.components).map(([name, spec]) => renderComponent(name, spec.example)).join("");

// Apple's values without its renderer and check, so the output's renderer is the one that draws iOS.
const { render: _render, draws: _draws, checks: _checks, ...values } = apple.parts.find((part) => part.kind === "base");
const own = defineAddon({ name: "own", parts: [values, defineOutput({ name: "own", platforms: ["ios"], draws: ["ios"], system: "apple", write: () => [], render: ${render} })] });
export default defineConfig({ addons: [web, own, studio], options: { web: { path: "styles" } } });
`;

test("a system's own renderer draws the platform that follows it, and a page's own files are served beside it", async () => {
  const dir = project(own(`() => ({ html: \`<!doctype html><link rel="stylesheet" href="look.css"><p data-component="button">own</p>\${instances}\`, files: [{ path: "look.css", content: "p { color: CanvasText; }" }], anatomy: anatomyTable() })`));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  expect(await page.$$eval("iframe[data-platform]", (frames) => frames.map((each) => [each.getAttribute("data-platform"), each.getAttribute("data-renderer")]))).toEqual([["web", "tartan"], ["ios", "own"]]);
  const frame = await frameOf(page, "own");
  // The page's own stylesheet loads; studio's, which hides the rest of a page in Preview, is not the page's.
  expect(await frame.evaluate(() => [...document.styleSheets].filter((sheet) => (sheet.ownerNode as Element).id !== "studio-view").length)).toBe(1);
  // A column's page and its files are under its platform; an output's, which the Theme page's live components draw, under its name.
  for (const path of ["platform/ios/look.css", "frame/own/look.css"]) {
    const file = await fetch(`${url}${path}`);
    expect([file.status, file.headers.get("content-type"), await file.text()], path).toEqual([200, "text/css", "p { color: CanvasText; }"]);
  }
  for (const path of ["platform/ios/nope.css", "platform/android/", "platform/nowhere/", "frame/own/nope.css", "frame/css/", "frame/nowhere/"]) expect((await fetch(`${url}${path}`)).status, path).toBe(404);
  await page.close();
});

test("a column that fails to draw gets a frame that says why, keeps its group in the panel, logs the cause, and the other frames still draw", async () => {
  const dir = project(own(`() => { throw new Error("own cannot draw this"); }`));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url, server } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  const failed = await frameOf(page, "own");
  expect(await failed.textContent("body[data-error] p")).toBe("iOS could not be drawn:");
  expect(await failed.textContent("body[data-error] pre")).toContain("own cannot draw this");
  expect(await (await frameOf(page, "tartan")).$('[data-component="button"]')).not.toBeNull();
  expect(await page.$$eval("#frames figcaption strong", (list) => list.map((each) => each.textContent))).toEqual(["Web", "iOS"]);
  await page.waitForSelector('#library-panel .group[data-source="ios"]');
  expect(await page.textContent('#library-panel .group[data-source="ios"]')).toBe("iOSNot drawn. Its column says why.");
  await page.close();
  server.kill();
  expect(await new Response(server.stderr).text()).toContain("studio: iOS could not be drawn: own cannot draw this");
});

test("a column that drew and then fails under a theme that still builds keeps its previews and says it is not drawn", async () => {
  // It draws a preview of its own until a file named "fail" sits in the project.
  const dir = project(own(`() => {
    if (require("node:fs").existsSync("fail")) throw new Error("own broke");
    return { html: \`<!doctype html><section id="glow"><h2>glow</h2></section>\${instances}\`, anatomy: anatomyTable() };
  }`));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  const group = '#library-panel .group[data-source="ios"]';
  expect(await page.textContent(group)).toBe("iOSglow");
  writeFileSync(join(dir, "fail"), "");
  // A change that still builds rebuilds, and the frames draw again.
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}\n# touched\n`);
  await page.waitForSelector(`${group} .group-note`);
  expect(await page.textContent(`${group} .group-note`)).toBe("Not drawn. Its column says why.");
  expect(await page.$$eval(`${group} a`, (list) => list.map((each) => each.textContent))).toEqual(["glow"]);
  expect(await (await frameOf(page, "own")).textContent("body[data-error] pre")).toContain("own broke");
  // Drawn again, the note goes.
  rmSync(join(dir, "fail"));
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}# again\n`);
  await page.waitForSelector(`${group} .group-note`, { state: "detached" });
  await page.close();
});

test("the Web output, with no renderer of its own, draws Web in Tartan's renderer, and a project with no platform on says to add one", async () => {
  const dir = project(`import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport studio from "@breacan/studio";\nexport default defineConfig({ addons: [web, studio], options: { web: { path: "styles", components: false } } });\n`);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);
  // The Web output runs on Web, so Web is on, and with no renderer of its own the core's Tartan renderer draws it.
  expect(await page.getAttribute('iframe[data-platform="web"]', "data-renderer")).toBe("tartan");
  expect(await (await frameOf(page, "tartan")).$('[data-component="button"]')).not.toBeNull();
  await page.close();
  const off = project(`import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport studio from "@breacan/studio";\nexport default defineConfig({ addons: [web, studio], options: { web: { path: "styles", components: false } }, platforms: { web: false } });\n`);
  const second = await studio(off);
  const none = await open(`${second.url}#view=screen`);
  expect(await none.textContent("#frames .none")).toBe("No platform is on yet. Add what you build with, such as breacan/web for a web page, to see the theme here.");
  await none.close();
});

test("--dev adds a Project live column of the project's own pages; a bad flag fails naming it", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const site = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("<!doctype html><title>site</title><h1 id=live>The project's page</h1>", { headers: { "Content-Type": "text/html" } }) });
  try {
    const { url } = await studio(dir, "--dev", `http://localhost:${site.port}/`);
    const page = await open(`${url}#view=screen`);
    // Project live is a column of its own, off until ticked; it is another origin, so it shows its page as it is.
    expect(await page.$('[data-frame="project"]')).toBeNull();
    expect(await page.textContent('#bar-cols label:has(input[value="project"])')).toBe("Project live");
    await page.click('#bar-cols label:has(input[value="project"])');
    await page.waitForSelector('[data-frame="project"]:not([hidden])');
    const frame = await (await page.$('[data-frame="project"] iframe'))!.contentFrame();
    await frame!.waitForSelector("#live");
    expect(await frame!.textContent("#live")).toBe("The project's page");
    await page.close();
  } finally { site.stop(); }
  expect(breacan(dir, "studio", "--dev", "file:///etc/passwd").out).toContain('studio: --dev must be an http or https URL, not "file:///etc/passwd"');
  expect(breacan(dir, "studio", "--dev", "nowhere").out).toContain('studio: --dev must be a URL such as http://localhost:5173, not "nowhere"');
  expect(breacan(dir, "studio", "--port", "http").out).toContain('studio: --port must be a port number from 0 to 65535, not "http"');
  expect(breacan(dir, "studio", "--prot", "1").out).toContain('studio: unknown option "--prot"; the known options are --port, --dev');
  expect(breacan(dir, "studio", "--help").out).toContain("usage: breacan studio [--port <n>] [--dev <url>]");
});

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
  expect((await (await fetch(`${url}api/state`)).json()).problem).toStartWith("theme.toml does not build, so the files are as they were: theme.toml: not valid TOML");
  const page = await open(`${url}#view=screen`);
  expect(await page.textContent("#status.problem")).toStartWith("theme.toml does not build");
  await page.close();
  expect(await listen(1500, () => rmSync(join(dir, "theme.toml")))).toContain("theme.toml cannot be read (ENOENT");
  expect(await listen(1500, () => writeFileSync(join(dir, "theme.toml"), before))).toContain("event: reload");
  expect((await (await fetch(`${url}api/state`)).json()).problem).toBeUndefined();
});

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
  for (const path of ["/", "/api/state", "/frame/tartan/"]) {
    expect(await raw(port, path, `rebind.example:${port}`)).toBe(403);
    expect(await raw(port, path, `[::1]:${port}`)).toBe(403);
    expect(await raw(port, path, `localhost:${port}`)).toBe(200);
  }
  expect(read(dir, "theme.toml")).toBe(before);
  // No other site may frame the editor.
  for (const path of ["", "frame/tartan/"]) expect((await fetch(`${url}${path}`)).headers.get("content-security-policy")).toBe("frame-ancestors 'self'");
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
});

test("on a theme with one failing pair, the badge reads 1 problem on every place and opens the review panel there; Fix clears it", async () => {
  const dir = project(`import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport studio from "@breacan/studio";\nexport default defineConfig({ addons: [web, studio], options: { web: { path: "styles" } } });\n`);
  // An inverse text that misses its floor in day; night has its own pair, which passes.
  writeFileSync(join(dir, "theme.toml"), read(dir, "theme.toml")
    .replace('corner.control = "6px"', 'corner.control = "6px"\ncolor.surface.inverse = "clay"\ncolor.text.inverse = "sand"')
    .replace('sea = "#0b5cad" # the accent', 'sea = "#0b5cad" # the accent\nsand = "#f4cfae"\nclay = "#c9a68a"')
    .replace('color.on-accent.default = "ink"', 'color.on-accent.default = "ink"\ncolor.surface.inverse = "paper"\ncolor.text.inverse = "ink"'));
  expect(breacan(dir, "check").out.match(/ reads [\d.]+:1 on /g)).toHaveLength(1);
  const { url } = await studio(dir);
  const page = await open(url);
  expect(await page.$$eval("#navigator a.place", (list) => list.map((each) => each.textContent))).toEqual(["Theme", "Preview", "Files"]);
  for (const place of ["theme", "library", "files"]) {
    await page.click(`#navigator a.place[data-place="${place}"]`);
    const view = route(page).view;
    expect(await page.textContent("#check")).toBe("1 problem");
    expect(await page.isHidden("#review")).toBe(true);
    await page.click("#check");
    await page.waitForSelector("#review:not([hidden]) .problem");
    // The panel opens over the place, which stays.
    expect(route(page)).toMatchObject({ view, review: "open" });
    expect(await page.$$eval("#review .problem", (list) => list.map((each) => each.getAttribute("data-id")))).toEqual(["contrast:role:default:color.text.inverse:color.surface.inverse"]);
    await page.click("#review .close");
    await page.waitForSelector("#review", { state: "hidden" });
    expect(route(page).review).toBeUndefined();
  }
  await page.click("#check");
  await page.click('#review .problem [data-way="fix"] button');
  await page.waitForSelector("#review .none");
  await page.waitForSelector("#check", { state: "hidden" });
  expect(await page.getAttribute("#check", "data-count")).toBe("0");
  expect(breacan(dir, "check").exitCode).toBe(0);
  await page.close();
});
