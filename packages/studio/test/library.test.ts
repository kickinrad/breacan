// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Library on the fixture and on Tokyo Material, run by the real CLI and driven in Chrome: its panel, filtered by
// source, and its compare bar, which picks the columns, the mode, the size and the states and variants, all held in
// the address so a reload restores the view.
import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Frame, Page } from "playwright-core";
import { breacan, browser, open, project, route, setup, studio, tokyo } from "./harness.ts";

setup();

// The columns the Library shows, in order.
const columns = (page: Page) => page.$$eval("#frames figure", (list) => list.filter((each) => !each.closest("[hidden]")).sort((a, b) => Number(a.style.order) - Number(b.style.order)).map((each) => each.dataset.frame));
// Each shown frame of each column, with its mode, once it has loaded and shows the route.
const frames = async (page: Page) => {
  const found: { column: string; mode: string; frame: Frame }[] = [];
  for (const handle of await page.$$("#frames iframe[data-renderer]")) {
    if (!(await handle.evaluate((each) => each.checkVisibility()))) continue;
    const frame = (await handle.contentFrame())!;
    await frame.waitForLoadState("load");
    found.push({ column: (await handle.getAttribute("data-renderer"))!, mode: (await handle.getAttribute("data-mode"))!, frame });
  }
  return found;
};
// The cases a frame shows, and the mode its root is pinned to.
const drawn = (frame: Frame, component: string) => frame.waitForFunction((component) => {
  const section = document.querySelector(`[data-component="${component}"]:not([data-variant])`);
  if (!section?.checkVisibility()) return undefined;
  return { theme: document.documentElement.dataset.theme, cases: [...section.querySelectorAll<HTMLElement>("[data-case]")].filter((each) => each.checkVisibility()).map((each) => each.dataset.case) };
}, component).then((handle) => handle.jsonValue());

// The Library check: three columns ticked, narrowed to one mode and the selected state, the same after a reload.
const libraryCheck = async (dir: string, { modes, theme }: { modes: string[]; theme: string }) => {
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${url}#view=component&name=switch&cols=web${modes.length > 1 ? "&modes=all" : ""}`);
  await page.waitForSelector("body[data-ready]");
  expect(await columns(page)).toEqual(["web"]);
  // Tick Material 3 and Apple beside the theme.
  for (const label of ["Material 3", "Apple"]) await page.click(`#bar-cols label:has-text("${label}")`);
  await page.waitForFunction(() => document.querySelectorAll("#frames figure:not([hidden])").length === 3);
  expect(await columns(page)).toEqual(["web", "material", "apple"]);
  expect(await page.$$eval("#frames figure:not([hidden]) figcaption strong", (list) => list.map((each) => each.textContent))).toEqual([theme, "Material 3", "Apple"]);
  if (modes.length > 1) {
    // Both modes: a frame per mode in each column, then the default mode alone.
    expect((await frames(page)).map(({ column, mode }) => `${column} ${mode}`)).toEqual(["web", "material", "apple"].flatMap((column) => modes.map((each) => `${column} ${each}`)));
    // The header owns the mode; the bar only shows every mode at once.
    await page.click('#bar-modes label:has-text("Both modes")');
    await page.waitForFunction(() => !location.hash.includes("modes="));
    expect(await page.isChecked(`input[name="mode"][value="${modes[0]}"]`)).toBe(true);
  }
  const [mode] = modes;
  await page.click('#bar-cases button[data-case="selected"]');
  await page.waitForFunction(() => location.hash.includes("show=selected"));
  const check = async (each: Page) => {
    const shown = await frames(each);
    expect(shown.map(({ column, mode }) => `${column} ${mode}`)).toEqual(["web", "material", "apple"].map((column) => `${column} ${mode}`));
    // A theme with one mode leaves the frames' own.
    for (const { column, frame } of shown) expect(await drawn(frame, "switch"), column).toEqual({ theme: modes.length > 1 ? mode : undefined, cases: ["selected"] });
  };
  await check(page);
  expect(route(page)).toEqual({ view: "component", name: "switch", mode: mode!, show: "selected" });
  // A reload restores the view and the bar.
  await page.reload();
  await page.waitForSelector("body[data-ready]");
  expect(route(page)).toEqual({ view: "component", name: "switch", mode: mode!, show: "selected" });
  expect(await columns(page)).toEqual(["web", "material", "apple"]);
  await check(page);
  expect(await page.$$eval('input[name="library-cols"]:checked', (list) => list.map((each) => (each as HTMLInputElement).value))).toEqual(["web", "material", "apple"]);
  expect(await page.getAttribute('#bar-cases button[data-case="selected"]', "aria-pressed")).toBe("true");
  expect(await page.getAttribute('#bar-cases button[data-case=""]', "aria-pressed")).toBe("false");
  if (modes.length > 1) expect([await page.isChecked(`input[name="mode"][value="${modes[0]}"]`), await page.isChecked('input[name="library-modes"]')]).toEqual([true, false]);
  await page.close();
};

test("on the fixture, ticking the theme, Material 3 and Apple shows three columns; Day and the selected state reach all three, and a reload restores them", async () => {
  await libraryCheck(project(), { modes: ["day", "night"], theme: "harbour" });
}, 90_000);

test("on Tokyo Material, ticking the theme, Material 3 and Apple shows three columns; Night and the selected state reach all three, and a reload restores them", async () => {
  // Tokyo Material has Night and Day, Night first, so the bar offers to show both.
  await libraryCheck(tokyo(), { modes: ["night", "day"], theme: "tokyo-material" });
}, 90_000);

test("a theme with one mode hides the mode bar", async () => {
  const dir = project();
  writeFileSync(join(dir, "theme.toml"), `name = "harbour"\n\n[modes]\ndefault = "day"\nscheme = "light"\n\n[palette]\npaper = "#f7f9fb"\nink = "#1b2430"\nsea = "#0b5cad"\n\n[roles]\ncolor.accent.default = "sea"\ncolor.text.accent = "sea"\ncolor.on-accent.default = "paper"\n`);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=switch`);
  expect(await page.$("#bar-modes")).toBeNull();
  await page.close();
}, 90_000);

test("a component's variants are a chip group per axis and its states one more: none pressed shows every case, All clears them, and another component keeps only its own", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  const groups = await page.$$eval("#bar-cases .chips", (list) => list.map((each) => [each.getAttribute("aria-label"), [...each.querySelectorAll("button")].map((chip) => chip.dataset.case)]));
  expect(groups).toEqual([["Emphasis", ["filled", "tonal", "outlined", "text"]], ["Tone", ["neutral", "danger"]], ["State", ["default", "hover", "pressed", "focus", "disabled"]]]);
  const [{ frame }] = await frames(page);
  expect((await drawn(frame!, "button"))!.cases).toHaveLength(12);
  // One axis value narrows to every case with it.
  await page.click('#bar-cases button[data-case="danger"]');
  await page.waitForFunction(() => location.hash.includes("show=danger"));
  expect((await drawn(frame!, "button"))!.cases).toEqual(["danger", "tonal danger", "outlined danger", "text danger"]);
  // A value on another axis narrows further; a state narrows to the cases in it.
  await page.click('#bar-cases button[data-case="outlined"]');
  await page.waitForFunction(() => location.hash.includes("outlined"));
  expect(route(page).show).toBe("outlined,danger");
  expect((await drawn(frame!, "button"))!.cases).toEqual(["outlined danger"]);
  await page.click('#bar-cases button[data-case=""]');
  await page.click('#bar-cases button[data-case="disabled"]');
  await page.waitForFunction(() => location.hash.includes("show=disabled"));
  expect((await drawn(frame!, "button"))!.cases).toEqual(["disabled"]);
  // Another component keeps the chips it has too, and drops the rest.
  await page.goto(`${url}#view=component&name=button&show=danger,disabled`);
  await page.click('#library-panel a[data-name="chip"]');
  await page.waitForFunction(() => location.hash.includes("name=chip") && !location.hash.includes("danger"));
  expect(route(page).show).toBe("disabled");
  await page.click('#bar-cases button[data-case=""]');
  await page.waitForFunction(() => !location.hash.includes("show="));
  expect((await drawn((await frames(page))[0]!.frame, "chip"))!.cases).toEqual(["default", "selected", "hover", "pressed", "focus", "disabled"]);
  await page.close();
});

test("the size draws each frame at a phone's, a tablet's or a desktop's width, scaled to fit down to half, past which the columns stack", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen&name=settings`);
  // Each frame's inner width, its scale, and whether the columns stack.
  const drawnAt = () => page.evaluate(() => ({
    stacked: document.getElementById("frames")!.hasAttribute("data-stacked"),
    frames: [...document.querySelectorAll<HTMLIFrameElement>("#frames iframe[data-renderer]")].map((each) => [each.contentWindow!.innerWidth, each.getBoundingClientRect().width / each.offsetWidth >= 0.5]),
  }));
  await frames(page);
  expect(await drawnAt()).toEqual({ stacked: false, frames: [[390, true], [390, true], [390, true]] });
  for (const [size, width, stacked] of [["Tablet", 820, true], ["Desktop", 1280, true]] as const) {
    await page.click(`#bar-size label:has-text("${size}")`);
    await page.waitForFunction((size) => location.hash.includes(`size=${size}`), size.toLowerCase());
    await page.waitForFunction((width) => [...document.querySelectorAll<HTMLIFrameElement>("#frames iframe[data-renderer]")].every((each) => each.contentWindow!.innerWidth === width), width);
    expect(await drawnAt()).toEqual({ stacked, frames: [[width, true], [width, true], [width, true]] });
  }
  // Two columns of a tablet fit side by side on a wide screen.
  await page.setViewportSize({ width: 2400, height: 1000 });
  await page.click('#bar-cols label:has-text("Apple")');
  await page.click(`#bar-size label:has-text("Tablet")`);
  await page.waitForFunction(() => location.hash.includes("size=tablet") && !document.getElementById("frames")!.hasAttribute("data-stacked"));
  await page.close();
});

test("the panel filters by source: Shared lists the spec's, an output its own previews, which its column alone shows, and Project the project's", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  const groups = () => page.$$eval("#library-panel .group", (list) => list.filter((each) => !(each as HTMLElement).hidden).map((each) => each.querySelector("h2")!.textContent));
  expect(await page.$$eval("#library-panel .sources label", (list) => list.map((each) => each.textContent))).toEqual(["All", "Shared", "Material 3", "Project"]);
  expect(await groups()).toEqual(["Components", "Screens", "Material 3"]);
  await page.click('#library-panel .sources label:has-text("Shared")');
  await page.waitForFunction(() => location.hash.includes("from=shared"));
  expect(await groups()).toEqual(["Components", "Screens"]);
  await page.click('#library-panel .sources label:has-text("Material 3")');
  await page.waitForFunction(() => location.hash.includes("from=material"));
  expect(await groups()).toEqual(["Material 3"]);
  await page.click('#library-panel a[data-name="material.elevation"]');
  await page.waitForFunction(() => location.hash.includes("view=preview"));
  expect(route(page)).toMatchObject({ view: "preview", name: "material.elevation", from: "material" });
  const material = (await frames(page)).find(({ column }) => column === "material")!.frame;
  await material.waitForFunction(() => document.getElementById("elevation")?.checkVisibility() && !document.querySelector("[data-component]:not([data-variant])")?.checkVisibility());
  expect(await columns(page)).toEqual(["material"]);
  expect(await page.textContent("#bar-only")).toBe("Only Material 3 has elevation.");
  expect(await page.isHidden("#bar-cols")).toBe(true);
  // Back on a component, the columns return.
  await page.click('#library-panel .sources label:has-text("All")');
  await page.click('#library-panel a[data-name="button"]');
  await page.waitForFunction(() => document.querySelectorAll("#frames figure:not([hidden])").length === 3);
  expect(await columns(page)).toEqual(["web", "material", "apple"]);
  // The project's own source lists nothing until the project adds a screen, and says so.
  await page.click('#library-panel .sources label:has-text("Project")');
  await page.waitForFunction(() => location.hash.includes("from=project"));
  expect(await groups()).toEqual(["Project"]);
  expect(await page.textContent('#library-panel .group[data-source="project"] p')).toBe("Your project adds no screens yet.");
  await page.close();
});

test("a link with choices studio lacks says so and shows the rest", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=switch&cols=apple,nope&size=huge&from=elsewhere&modes=some`);
  expect(await page.textContent("#status.problem")).toBe('No column "nope". No mode choice "some". No size "huge". No source "elsewhere". Showing switch.');
  expect(route(page)).toEqual({ view: "component", name: "switch", cols: "apple", mode: "day" });
  expect(await columns(page)).toEqual(["apple"]);
  // The last column ticked stays ticked.
  expect(await page.isDisabled('input[name="library-cols"][value="apple"]')).toBe(true);
  await page.close();
});

test("at 390 wide the panel is a select, the chips fold, the columns stack, and the keyboard reaches each choice with a visible focus", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${url}#view=component&name=switch`);
  await page.waitForSelector("body[data-ready]");
  // Nothing runs off the right edge.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const offscreen = await page.$$eval("#library-panel select, #compare-bar label, #compare-bar summary", (list) => list.filter((each) => { const box = each.getBoundingClientRect(); return box.right > 390 || box.left < 0; }).map((each) => each.textContent));
  expect(offscreen).toEqual([]);
  const tops = await page.$$eval("#library-panel, #compare-bar, #frames figure:not([hidden])", (list) => list.map((each) => Math.round(each.getBoundingClientRect().top)));
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  // The lists give way to a select, the chips are folded, and the first frame starts within the first screen.
  expect([await page.isVisible("#library-pick"), await page.isVisible("#library-panel .group"), await page.getAttribute("#bar-fold", "open")]).toEqual([true, false, null]);
  expect(await page.$eval("#frames figure", (figure) => figure.getBoundingClientRect().top)).toBeLessThan(844 / 2);
  await page.selectOption("#library-pick", "component slider");
  await page.waitForFunction(() => location.hash.includes("name=slider"));
  await page.goto(`${url}#view=component&name=switch`);
  await page.waitForSelector("body[data-ready]");
  // Focus the Apple column's box, untick it with Space, and the focus shows.
  await page.focus('input[name="library-cols"][value="apple"]');
  await page.keyboard.press("Space");
  await page.waitForFunction(() => location.hash.includes("cols=web%2Cmaterial") || location.hash.includes("cols=web,material"));
  expect(await columns(page)).toEqual(["web", "material"]);
  expect(await page.evaluate(() => document.activeElement?.getAttribute("value"))).toBe("apple");
  expect(await page.$eval('input[name="library-cols"][value="apple"] + span', (span) => getComputedStyle(span).outlineStyle)).toBe("solid");
  // The fold opens from its summary, and a chip takes Enter.
  await page.focus("#bar-fold summary");
  await page.keyboard.press("Enter");
  await page.focus('#bar-cases button[data-case="hover"]');
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash.includes("show=hover"));
  expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).toBe("solid");
  await page.close();
});

test("in both modes, a click on a part in the night frame inspects it in night", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button&modes=all`);
  const night = (await frames(page)).find(({ column, mode }) => column === "material" && mode === "night")!.frame;
  await night.click('[data-component="button"][data-variant="emphasis=filled tone=neutral"]');
  await page.waitForFunction(() => location.hash.includes("part=root"));
  expect(route(page)).toMatchObject({ view: "component", name: "button", mode: "night", modes: "all", part: "root" });
  await page.waitForSelector("#inspect-heading");
  expect(await page.textContent("#inspector .where")).toBe("In the Material 3 frame, in the night mode.");
  // Both modes still show.
  expect((await frames(page)).map(({ column, mode }) => `${column} ${mode}`)).toContain("web day");
  await page.close();
});

test("crossing 48rem in either direction swaps the panel's lists for its selects and folds or opens the chips, with no reload", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`${url}#view=component&name=button`);
  await page.waitForSelector("body[data-ready]");
  await page.evaluate(() => { (window as unknown as { stayed: boolean }).stayed = true; });
  const shape = () => page.evaluate(() => ({
    lists: document.querySelector<HTMLElement>("#library-panel .group")!.checkVisibility(),
    selects: ["library-source", "library-pick"].map((id) => document.getElementById(id)!.checkVisibility()),
    open: (document.getElementById("bar-fold") as HTMLDetailsElement).open,
    // The fold's summary stays in the page, so a screen reader names the chips at every width.
    summary: document.querySelector("#bar-fold summary")!.checkVisibility(),
  }));
  const wide = { lists: true, selects: [false, false], open: true, summary: true };
  const narrow = { lists: false, selects: [true, true], open: false, summary: true };
  expect(await shape()).toEqual(wide);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForFunction(() => !(document.getElementById("bar-fold") as HTMLDetailsElement).open);
  expect(await shape()).toEqual(narrow);
  // The source select narrows the page select to that source's pages.
  await page.selectOption("#library-source", "material");
  await page.waitForFunction(() => location.hash.includes("from=material"));
  expect(await page.$$eval("#library-pick option", (list) => list.map((each) => each.textContent))).toEqual(["elevation"]);
  await page.selectOption("#library-source", "");
  await page.waitForFunction(() => !location.hash.includes("from="));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.waitForFunction(() => (document.getElementById("bar-fold") as HTMLDetailsElement).open);
  expect(await shape()).toEqual(wide);
  expect(await page.evaluate(() => (window as unknown as { stayed: boolean }).stayed)).toBe(true);
  await page.close();
});

test("with only Project live ticked, the inspector says plainly there is nothing to inspect", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const site = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: () => new Response("<!doctype html><title>site</title><p>app</p>", { headers: { "Content-Type": "text/html" } }) });
  try {
    const { url } = await studio(dir, "--dev", `http://localhost:${site.port}/`);
    const page = await open(`${url}#view=component&name=button&cols=project&part=root`);
    await page.waitForSelector("#inspector .reason");
    expect(await page.textContent("#inspector .reason")).toBe("Nothing to inspect: Project live shows your app as it is. Tick another column to inspect its parts.");
    await page.goto(`${url}#view=component&name=switch&cols=project`);
    await page.waitForFunction(() => document.querySelector("#inspector .hint")?.textContent?.startsWith("Nothing to inspect"));
    await page.close();
  } finally { site.stop(); }
});
