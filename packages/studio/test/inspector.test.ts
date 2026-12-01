// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The inspector and the Palette page, on the fixture, driven in Chrome: a click on a part opens it, a spot with
// several parts lists them, the keyboard alone opens and closes it, and its edits write theme.toml, refuse what does
// not build, and reset.
import { expect, test } from "bun:test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { componentTokens } from "breacan/components";
import { breacan, browser, frameOf, open, project, read, route, setup, studio } from "./harness.ts";

setup();

// How many parts of the spec use a role: each part of each variant whose token, down its aliases, is the role.
const specTokens = componentTokens();
const specByPath = new Map(specTokens.map((token) => [token.path, token]));
const valueOf = (path: string): string | undefined => { const token = specByPath.get(path)!; return token.alias ? valueOf(token.alias) : token.value; };
const partsUsing = (role: string) => new Set(specTokens.filter((token) => valueOf(token.path) === role).map((token) => `${token.component} ${JSON.stringify(token.combo)} ${token.part}`)).size;
const text = (page: import("playwright-core").Page, selector: string) => page.textContent(selector).then((each) => each?.trim());

test("a click on the button's root in the Material frame opens the inspector with its token, role, value and origin", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  const material = await frameOf(page, "material");
  await material.click('[data-component="button"][data-variant="emphasis=filled tone=neutral"]');
  await page.waitForFunction(() => location.hash.includes("part=root"));
  expect(route(page)).toMatchObject({ view: "component", name: "button", part: "root" });
  await page.waitForSelector("#inspect-heading");
  expect(await text(page, "#inspect-heading")).toBe("button root");
  const background = '#inspector [data-property="background"]';
  expect(await text(page, `${background} dd code`)).toBe("comp.button.root.background");
  expect(await text(page, `${background} dd.role`)).toBe("color.accent.default");
  expect(await text(page, `${background} .value`)).toBe("#0b5cad");
  expect(await text(page, `${background} [data-origin]`)).toBe("theme.toml");
  // Material's own source for the role, from the Material frame's base chain.
  expect(await text(page, `${background} .source`)).toBe("published by the material base, as md.sys.color.primary");
  expect(await text(page, "#inspector .where")).toBe("In the Material platform frame, in the day mode.");
  expect(await text(page, '#inspector [data-property="border-color"] .value')).toBe("transparent");
  // A value the spec sets has no role, and says so.
  expect(await text(page, '#inspector [data-property="height"] dd.role')).toBe("None: the spec sets the value");
  expect(await text(page, '#inspector [data-property="height"] [data-origin]')).toBe("the component spec");
  // The part's contrast pair: its text on its fill, with the ratio its role needs.
  expect(await text(page, "#inspector .contrast")).toMatch(/^Passes: color\.on-accent\.default on color\.accent\.default reads \d+(\.\d+)?:1, and needs 4\.5:1\.$/);
  // In day an edit writes the theme's own table, which night reads too, since night's own table sets no accent.
  expect(await text(page, `${background} .writes`)).toBe(`Saving writes color.accent.default in [roles], which day and night read. ${partsUsing("color.accent.default")} parts use this role.`);
  // The frames mark the part, and outline the other parts that use the role being edited.
  await material.waitForSelector("[data-studio-part]", { state: "attached" });
  expect(await material.$$eval('[data-component="button"][data-variant="emphasis=filled tone=neutral"][data-studio-part]', (each) => each.length)).toBeGreaterThan(0);
  expect(await material.$$eval("[data-studio-use]", (each) => each.length)).toBeGreaterThan(0);
  // Only parts that draw the role are dashed: the outlined and text buttons draw no accent fill.
  for (const variant of ["emphasis=outlined tone=neutral", "emphasis=text tone=neutral", "emphasis=filled tone=danger", "emphasis=tonal tone=neutral"]) {
    expect(await material.$$eval(`[data-component="button"][data-variant="${variant}"] [data-studio-use], [data-component="button"][data-variant="${variant}"][data-studio-use]`, (each) => each.length), variant).toBe(0);
  }
  // A tab's indicator is its ::after, which only the selected tab draws: only that tab is dashed.
  expect(await material.$$eval('[data-component="tabs"][data-variant] [data-selected="true"][data-studio-use]', (each) => each.length)).toBeGreaterThan(0);
  expect(await material.$$eval('[data-component="tabs"][data-variant] [data-selected="false"][data-studio-use]', (each) => each.length)).toBe(0);
  // A selected checkbox's control draws the accent; an unselected one does not.
  expect(await material.$$eval('[data-component="checkbox"][data-variant][data-state~="selected"] [data-studio-use]', (each) => each.length)).toBeGreaterThan(0);
  expect(await material.$$eval('[data-component="checkbox"][data-variant]:not([data-state~="selected"]) [data-studio-use]', (each) => each.length)).toBe(0);
  expect(await text(page, "#inspect-legend")).toBe("In the frames, a solid outline marks this part, and a dashed one each other part that uses color.accent.default.");
  // Studio's focus moves to the part's heading.
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("inspect-heading");
  // A frame's own button does not act on a click while the inspector reads it.
  expect(page.url()).toContain("part=root");
  await page.close();
}, 60_000);

test("each frame's part shows that frame's own value and its base's source", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  const tonal = '[data-component="button"][data-variant="emphasis=tonal tone=neutral"]';
  const background = '#inspector [data-property="background"]';
  // The frame's own fill, as #rrggbb.
  const drawn = (frame: import("playwright-core").Frame) => frame.$eval(tonal, (each) => `#${getComputedStyle(each).backgroundColor.match(/\d+/g)!.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, "0")).join("")}`);
  const seen: Record<string, string[]> = {};
  for (const renderer of ["web", "material", "apple"]) {
    const frame = await frameOf(page, renderer);
    await frame.click(tonal);
    await page.waitForSelector(`#inspector .where:text("${{ web: "In your theme's web frame", material: "In the Material platform frame", apple: "In the Apple platform frame" }[renderer]}")`);
    expect(await text(page, `${background} dd.role`)).toBe("color.accent.muted");
    // The theme sets no muted accent, so each frame's value is its own chain's, as the frame draws it.
    const value = (await text(page, `${background} .value`))!;
    expect(value, renderer).toBe(await drawn(frame));
    seen[renderer] = [value, (await text(page, `${background} .source`))!];
  }
  // Apple's frame draws its roles through its dial, which keeps the theme chain's colours by default, so the
  // inspector shows what it draws and names Apple's own value beside it.
  expect(await text(page, `${background} .platform-value`)).toBe("The Apple platform resolution's own value is #d9edff. The frame draws another.");
  expect(seen.material![1]).toBe("published by the material base, as md.sys.color.primary-container");
  expect(seen.apple![1]).toBe("derived by the apple base");
  expect(seen.web![1]).toMatch(/ by the neutral base/);
  expect(new Set(Object.values(seen).map(([value]) => value)).size).toBeGreaterThan(1);
  await page.close();
}, 60_000);

test("a part in a frame kept from the last good build can still be inspected after theme.toml stops building", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  const material = await frameOf(page, "material");
  const filled = '[data-component="button"][data-variant="emphasis=filled tone=neutral"]';
  await material.waitForSelector(filled);
  writeFileSync(join(dir, "theme.toml"), before.replace('ink = "#1b2430"', 'ink = "#zzzzzz"'));
  await page.waitForSelector('#check[data-count="build"]');
  await material.click(filled);
  await page.waitForSelector("#inspect-heading");
  expect(await text(page, '#inspector [data-property="background"] .source')).toBe("published by the material base, as md.sys.color.primary");
  expect(await text(page, '#inspector [data-property="background"] .value')).toBe("#0b5cad");
  await page.close();
}, 60_000);

test("a page opened after theme.toml stops building can still inspect the frames kept from the last good build", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  // A page draws the frames once, so studio keeps them; then a good build with no page open, and theme.toml breaks
  // before any page asks for the state again.
  const first = await open(`${url}#view=component&name=button`);
  await frameOf(first, "material");
  await first.close();
  // The event stream says when each build lands or fails, without asking for the state.
  const events = (await fetch(`${url}api/events`)).body!.getReader();
  const next = async (event: string) => {
    for (let seen = ""; !seen.includes(`event: ${event}`); ) seen += new TextDecoder().decode((await events.read()).value);
  };
  writeFileSync(join(dir, "theme.toml"), read(dir, "theme.toml").replace('corner.control = "6px"', 'corner.control = "8px"'));
  await next("reload");
  writeFileSync(join(dir, "theme.toml"), read(dir, "theme.toml").replace('ink = "#1b2430"', 'ink = "#zzzzzz"'));
  await next("problem");
  await events.cancel();
  const page = await open(`${url}#view=component&name=button`);
  await (await frameOf(page, "material")).click('[data-component="button"][data-variant="emphasis=filled tone=neutral"]');
  await page.waitForSelector("#inspect-heading");
  expect(await text(page, '#inspector [data-property="background"] .source')).toBe("published by the material base, as md.sys.color.primary");
  await page.close();
}, 60_000);

test("a click on another variant names its own token; a spot with several parts lists them to pick from", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button`);
  await (await frameOf(page, "web")).click('[data-component="button"][data-variant="emphasis=outlined tone=danger"]');
  await page.waitForFunction(() => location.hash.includes("part=outlined.danger.root"));
  await page.waitForSelector("#inspect-heading");
  expect(await text(page, "#inspector .where")).toBe("outlined, danger. In your theme's web frame, in the day mode.");
  expect(await text(page, '#inspector [data-property="border-color"] dd code')).toBe("comp.button.outlined.danger.root.border-color");
  expect(await text(page, '#inspector [data-property="border-color"] dd.role')).toBe("color.status.danger.default");
  // The parts list marks the variant's part as the one shown.
  expect(await page.getAttribute("#inspect-part-root", "aria-pressed")).toBe("true");
  // The slider's input draws its track, fill and thumb: a click there asks which.
  await page.click('#navigator a[data-name="slider"]');
  await page.waitForFunction(() => location.hash.includes("name=slider") && !location.hash.includes("part="));
  await (await frameOf(page, "web")).click('[data-component="slider"][data-variant] .bc-slider__input');
  await page.waitForSelector("#inspector .choices");
  expect(await text(page, "#inspector .choices p")).toBe("This spot holds 3 parts. Pick one.");
  expect(await page.$$eval("#inspector .choices button", (buttons) => buttons.map((each) => each.textContent))).toEqual(["track", "fill", "thumb"]);
  await page.click('#inspector .choices button[data-part="thumb"]');
  await page.waitForFunction(() => location.hash.includes("part=thumb"));
  await page.waitForSelector("#inspect-heading");
  expect(await text(page, "#inspect-heading")).toBe("slider thumb");
  expect(await page.$("#inspector .choices")).toBeNull();
  await page.close();
}, 60_000);

test("with the keyboard alone, a user picks a component, opens the inspector on the slider's thumb and closes it", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(url);
  const focused = () => page.evaluate(() => {
    const element = document.activeElement as HTMLElement | null;
    return element?.id || (element?.dataset.name && `nav:${element.dataset.name}`) || element?.tagName;
  });
  const tabTo = async (target: string) => {
    for (let presses = 0; presses < 300; presses++) {
      if (await focused() === target) return;
      await page.keyboard.press("Tab");
    }
    throw new Error(`the Tab key never reached ${target}`);
  };
  await tabTo("nav:slider");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => location.hash.includes("name=slider"));
  // Past the navigator, a skip link leads to the inspector's parts, before any frame's controls.
  const presses = await (async () => { for (let count = 0; count < 300; count++) { if (await focused() === "inspector-skip") return count; await page.keyboard.press("Tab"); } return -1; })();
  expect(presses).toBeGreaterThan(0);
  await page.keyboard.press("Enter");
  expect(await focused()).toMatch(/^inspect-part-/);
  // The inspector lists the slider's parts; Enter on the thumb opens it.
  await tabTo("inspect-part-thumb");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#inspect-heading");
  expect([route(page).part, await text(page, "#inspect-heading"), await focused()]).toEqual(["thumb", "slider thumb", "inspect-part-thumb"]);
  expect(await page.getAttribute("#inspect-part-thumb", "aria-pressed")).toBe("true");
  // Its edit field takes the focus in turn. In it, the first Esc puts back a typed value, and the next closes.
  await tabTo("inspect-background");
  const kept = await page.inputValue("#inspect-background");
  await page.keyboard.type("zz");
  await page.keyboard.press("Escape");
  expect([await page.inputValue("#inspect-background"), route(page).part]).toEqual([kept, "thumb"]);
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !location.hash.includes("part="));
  expect(await page.$("#inspect-heading")).toBeNull();
  expect(await focused()).toBe("inspect-part-thumb");
  await page.close();
}, 60_000);

test("an edit says the table and mode it writes and how many parts use the role; it saves, refuses a contrast failure, and resets", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button&mode=night&part=root`);
  const background = '#inspector [data-property="background"]';
  await page.waitForSelector(`${background} .writes`);
  expect(await text(page, `${background} .writes`)).toBe(`Saving writes color.accent.default in [modes.night.roles], which night reads. ${partsUsing("color.accent.default")} parts use this role.`);
  // theme.toml sets no accent in night's own table, so there is nothing to reset.
  expect(await page.$("#inspect-background-reset")).toBeNull();

  // A valid edit writes night's table, the frames redraw, and check passes.
  await page.fill("#inspect-background", "#5BA4EF");
  await page.click("#inspect-background-save");
  await page.waitForSelector("#status:text('Saved modes.night.roles.color.accent.default and rebuilt')");
  // One line, at the end of night's table.
  expect(read(dir, "theme.toml").replace('color.accent.default = "#5ba4ef"\n', "")).toBe(before);
  expect(read(dir, "theme.toml")).toContain('[modes.night.roles]\ncolor.on-accent.default = "ink"\ncolor.accent.default = "#5ba4ef"\n');
  const web = await frameOf(page, "web");
  await web.waitForFunction(() => document.documentElement.dataset.theme === "night" && getComputedStyle(document.documentElement).getPropertyValue("--color-accent-default").trim() === "#5ba4ef");
  expect(breacan(dir, "check").exitCode).toBe(0);
  await page.waitForFunction((at) => document.querySelector(`${at} .value`)?.textContent === "#5ba4ef", background);
  const saved = read(dir, "theme.toml");

  // The night text on the accent is ink: an ink accent reads 1:1 under it, so the build refuses it, and the reason
  // shows by the field.
  await page.fill("#inspect-background", "ink");
  await page.click("#inspect-background-save");
  // The reason shows once, by the field: what was refused, this part's own failing pair, and the rest folded away.
  await page.waitForSelector("#inspect-background-reason.refusal");
  expect(await text(page, "#inspect-background-reason > p")).toBe('Not saved: ink. theme.toml is as it was. The mode "night" does not hold:');
  expect(await text(page, "#inspect-background-reason .problem")).toStartWith("comp.button.root.color (#1b2430) reads 1.00:1 on comp.button.root.background (#1b2430)");
  expect(await text(page, "#inspect-background-reason summary")).toMatch(/^and \d+ more$/);
  expect(await text(page, "#status")).toBe("Not saved: roles.color.accent.default. See the field.");
  expect((await page.evaluate(() => document.body.innerText)).split("comp.button.root.color (#1b2430)").length - 1).toBe(1);
  // The refused value stays in the field, marked invalid.
  expect([await page.inputValue("#inspect-background"), await page.getAttribute("#inspect-background", "aria-invalid")]).toEqual(["ink", "true"]);
  expect(read(dir, "theme.toml")).toBe(saved);

  // Reset removes the theme's value, so the inherited one returns.
  await page.click("#inspect-background-reset");
  await page.waitForSelector("#status:text('Saved modes.night.roles.color.accent.default and rebuilt')");
  expect(read(dir, "theme.toml")).toBe(before);
  expect(breacan(dir, "check").exitCode).toBe(0);
  await page.close();
}, 60_000);

test("an answer that comes late never shows for a part or mode the inspector no longer shows", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button&mode=night`);
  await page.waitForSelector("#inspector .hint");
  // A part's answer held until the inspector has closed: its error must not replace the hint.
  let release!: () => void;
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/api/inspect**", async (request) => { await held; await request.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "a late answer" }) }); });
  await page.click("#inspect-part-root");
  await page.waitForFunction(() => location.hash.includes("part=root"));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => !location.hash.includes("part="));
  const answered = page.waitForResponse("**/api/inspect**");
  release();
  await answered;
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 100)));
  expect(await page.isVisible("#inspector .hint")).toBe(true);
  expect(await page.textContent("#inspector")).not.toContain("a late answer");
  await page.unroute("**/api/inspect**");

  // An edit's refusal that comes after the mode changed shows by no field of the other mode.
  await page.click("#inspect-part-root");
  await page.waitForSelector("#inspect-background");
  let refuse!: () => void;
  const refused = new Promise<void>((resolve) => { refuse = resolve; });
  await page.route("**/api/edit", async (request) => { await refused; await request.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "not saved: a late refusal" }) }); });
  await page.fill("#inspect-background", "#5ba4ef");
  await page.click("#inspect-background-save");
  await page.check('input[name="mode"][value="day"]');
  await page.waitForSelector('#inspector .where:text("In the day mode.")');
  const done = page.waitForResponse("**/api/edit");
  refuse();
  await done;
  await page.waitForSelector("#status.problem:text('Not saved: roles.color.accent.default')");
  expect(await page.textContent("#inspect-background-reason")).toBe("");
  // Back in night, the refusal shows by the field it was for.
  await page.check('input[name="mode"][value="night"]');
  await page.waitForSelector('#inspector .where:text("In the night mode.")');
  expect(await text(page, "#inspect-background-reason")).toBe("Not saved: #5ba4ef. A late refusal");
  expect(read(dir, "theme.toml")).toBe(before);
  await page.close();
}, 60_000);

test("on a narrow screen a click on a part scrolls the inspector into view, with the focus on its heading", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`${url}#view=component&name=button`);
  await page.waitForSelector("body[data-ready]");
  await (await frameOf(page, "web")).click('[data-component="button"][data-variant="emphasis=filled tone=neutral"]');
  await page.waitForSelector("#inspect-heading");
  await page.waitForFunction(() => document.activeElement?.id === "inspect-heading");
  const box = await page.$eval("#inspect-heading", (each) => { const { top, bottom } = each.getBoundingClientRect(); return { top, bottom, height: innerHeight }; });
  expect(box.top).toBeGreaterThanOrEqual(0);
  // A layout height is fractional (844.0625), so a pixel of tolerance holds "in view" without hiding a real miss.
  expect(box.bottom).toBeLessThanOrEqual(box.height + 1);
  // A refused edit's reason scrolls into view too: a paper accent under paper text reads 1:1.
  await page.fill("#inspect-background", "paper");
  await page.click("#inspect-background-save");
  await page.waitForSelector("#inspect-background-reason.refusal");
  // Within a pixel: the browser scrolls to a fractional edge.
  await page.waitForFunction(() => { const { top, bottom } = document.getElementById("inspect-background-reason")!.getBoundingClientRect(); return top >= 0 && bottom <= innerHeight + 1; });
  await page.close();
}, 60_000);

test("an edit studio never answers, or cannot reach, says its outcome is unknown and offers to reload", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  // The page's timers run on a clock the test moves, so the 30 s wait passes at once.
  await page.clock.install();
  await page.goto(`${url}#view=component&name=button&mode=night&part=root`);
  await page.waitForSelector("#inspect-background");
  await page.route("**/api/edit", () => {});
  await page.fill("#inspect-background", "#5ba4ef");
  await page.click("#inspect-background-save");
  await page.waitForSelector("#status:text('Saving roles.color.accent.default')");
  await page.clock.runFor(31_000);
  await page.waitForSelector("#inspect-background-reason.unknown");
  expect(await text(page, "#inspect-background-reason > p")).toBe("Unknown whether #5ba4ef was saved. Studio did not answer within 30 s.");
  expect(await page.isVisible("#inspect-background-reason-reload")).toBe(true);
  expect(await page.getAttribute("#inspect-background", "aria-invalid")).toBeNull();
  // An edit that cannot reach studio is unknown too, and says "Not saved" nowhere.
  await page.unroute("**/api/edit");
  await page.route("**/api/edit", (request) => request.abort());
  await page.click("#inspect-background-save");
  await page.waitForSelector("#status.problem:text('Studio did not answer roles.color.accent.default (')");
  await page.waitForSelector('#inspect-background-reason.unknown p:text("Studio did not answer (")');
  expect(await page.textContent("#inspector")).not.toContain("Not saved");
  expect(await page.textContent("#status")).not.toContain("Not saved");
  expect(read(dir, "theme.toml")).toBe(before);
  // Reloading the theme settles it: the box goes, and the field shows theme.toml's value.
  await page.unroute("**/api/edit");
  await page.click("#inspect-background-reason-reload");
  await page.waitForFunction(() => !document.querySelector("#inspect-background-reason.unknown"));
  expect(await page.inputValue("#inspect-background")).toBe("#6cb6ff");
  await page.close();
}, 60_000);

test("a refused Reset leaves the theme's value in the field, not an empty one", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  // Night sets its text on the accent to ink; without it, day's paper would read on night's light accent below 4.5:1.
  const page = await open(`${url}#view=component&name=button&mode=night&part=root`);
  await page.click("#inspect-color-reset");
  await page.waitForSelector("#inspect-color-reason.refusal");
  expect(await text(page, "#inspect-color-reason strong")).toBe("Not saved: Reset.");
  expect([await page.inputValue("#inspect-color"), await page.getAttribute("#inspect-color", "aria-invalid")]).toEqual(["ink", null]);
  expect(read(dir, "theme.toml")).toBe(before);
  await page.close();
}, 60_000);

test("a pair the theme's contrast exception covers passes, and says the exception allows it", async () => {
  const dir = project();
  // A softer text on day's accent reads about 3.7:1, and an exception lowers that pair's floor to 3:1.
  writeFileSync(join(dir, "theme.toml"), read(dir, "theme.toml").replace('color.on-accent.default = "paper"', 'color.on-accent.default = "#9fc3ef"')
    // The second and third accents follow the first until set, so their pairs need the same exception.
    + ["", "-2", "-3"].map((n) => `\n[contrast.exceptions.soft-accent${n}]\nfg = "color.on-accent${n}.default"\nbg = "color.accent${n}.default"\nmin = 3\nwhy = "A test of the inspector."\n`).join(""));
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=button&mode=day&part=root`);
  await page.waitForSelector("#inspector .contrast");
  expect(await text(page, "#inspector .contrast")).toBe("Passes: color.on-accent.default on color.accent.default reads 3.66:1. The role needs 4.5:1, and the theme's exception soft-accent allows 3:1.");
  expect(await page.getAttribute("#inspector .contrast", "data-passes")).toBe("true");
  await page.close();
}, 60_000);

test("when a frame's parts cannot be read, the inspector says its outlines are unavailable", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  await page.route("**/api/anatomy**", (request) => request.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "no table" }) }));
  await page.goto(`${url}#view=component&name=button&part=root`);
  await page.waitForSelector('#inspect-legend:text("Outlines unavailable")');
  expect(await text(page, "#inspect-legend")).toStartWith("Outlines unavailable: the ");
  expect(await text(page, "#inspect-legend")).toContain("frame's parts cannot be read (no table)");
  // A build reloads the frames: the legend still says so, and nothing throws, with the inspector shown or hidden.
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // The web frame's corner, or nothing while the frame reloads and has no root yet.
  await page.evaluate(() => {
    (window as unknown as { webCorner: () => string | undefined }).webCorner = () => {
      const root = document.querySelector<HTMLIFrameElement>('iframe[data-renderer="web"]')?.contentDocument?.documentElement;
      return root ? getComputedStyle(root).getPropertyValue("--corner-control").trim() : undefined;
    };
  });
  const theme = read(dir, "theme.toml");
  writeFileSync(join(dir, "theme.toml"), theme.replace('corner.control = "6px"', 'corner.control = "8px"'));
  await page.waitForFunction((px) => (window as unknown as { webCorner: () => string | undefined }).webCorner() === px, "8px");
  await page.waitForSelector('#inspect-legend:text("Outlines unavailable")');
  await page.click('#navigator a[data-view="theme"]');
  await page.waitForSelector("#theme:not([hidden])");
  writeFileSync(join(dir, "theme.toml"), theme);
  await page.waitForFunction((px) => (window as unknown as { webCorner: () => string | undefined }).webCorner() === px, "6px");
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 200)));
  expect(errors).toEqual([]);
  await page.close();
}, 60_000);

test("a link with a part opens the inspector on it; a screen's part names its component", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen&name=sign-in&part=text-field.input`);
  await page.waitForSelector("#inspect-heading");
  expect(await text(page, "#inspect-heading")).toBe("text-field input");
  // The screen's part list is the inspected component's.
  expect(await page.isVisible("#inspect-part-label")).toBe(true);
  // A selected, disabled checkbox draws the selected state's fill: the spec keys it by `selected` alone.
  const both = await open(`${url}#view=component&name=checkbox&part=control.selected.disabled`);
  await both.waitForSelector("#inspect-heading");
  expect(await text(both, '#inspector [data-property="background"] dd code')).toBe("comp.checkbox.control.selected.background");
  expect(await text(both, '#inspector [data-property="background"] dd.role')).toBe("color.accent.default");
  expect(await text(both, '#inspector [data-property="corner"] dd code')).toBe("comp.checkbox.control.corner");
  // The pair takes the same state key: the selected indicator's text on the selected control's accent fill.
  const indicator = await open(`${url}#view=component&name=checkbox&part=indicator.selected.disabled`);
  await indicator.waitForSelector("#inspector .contrast");
  expect(await text(indicator, "#inspector .contrast")).toStartWith("Passes: color.on-accent.default on color.accent.default reads");
  await indicator.close();
  await both.close();
  const unknown = await open(`${url}#view=component&name=button&part=nowhere`);
  await unknown.waitForSelector("#inspector .reason");
  expect(await text(unknown, "#inspector .reason")).toBe('button has no part or variant "nowhere" (parts: root)');
  for (const each of [page, unknown]) await each.close();
}, 60_000);

test("the Palette page groups the colours by what they colour, and names each one's uses", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=palette&mode=day`);
  await page.waitForSelector("#editor:not([hidden])");
  expect(await page.$eval('[data-palette="sea"]', (row) => row.closest("[data-group]")!.getAttribute("data-group"))).toBe("accents");
  const sea = "color.text.accent, color.accent.default, color.focus, color.accent-2.default, color.accent-3.default";
  expect(await text(page, '[data-palette="sea"] .uses')).toBe(`Used in day: ${sea}. night: ${sea}.`);
  expect(await page.$eval('[data-palette="paper"]', (row) => row.closest("[data-group]")!.getAttribute("data-group"))).toBe("on");
  // Uses are per mode: only night uses ink, as the text on its accent, and ink keeps that group in day too.
  expect(await text(page, '[data-palette="ink"] .uses')).toBe("Used in day: no role. night: color.on-accent.default, color.on-accent-2.default, color.on-accent-3.default.");
  expect(await page.$eval('[data-palette="ink"]', (row) => row.closest("[data-group]")!.getAttribute("data-group"))).toBe("on");
  // An edit names the modes it reaches: night sets its own sea, so a day edit of sea reaches day alone.
  expect(await text(page, '[data-palette="sea"] .reach')).toBe("An edit here writes [palette], which day reads.");
  expect(await text(page, '[data-palette="paper"] .reach')).toBe("An edit here writes [palette], which day and night read.");
  // A refused edit says why once, below the scope line, and the status line only names it.
  await page.fill("#palette-sea-text", "#ffffff");
  await page.press("#palette-sea-text", "Enter");
  await page.waitForSelector("#palette-refusal");
  expect(await text(page, "#palette-refusal > p")).toStartWith("Not saved: palette.sea = #ffffff. theme.toml is as it was.");
  expect(await text(page, "#status")).toBe("Not saved: palette.sea. See the note at the top.");
  // The refusal is day's: night's page does not show it, and it is gone on the way back.
  await page.check('input[name="mode"][value="night"]');
  await page.waitForSelector('[data-palette="ink"] .reach:text("[modes.night.palette]")');
  expect(await page.$("#palette-refusal")).toBeNull();
  await page.check('input[name="mode"][value="day"]');
  await page.waitForSelector('[data-palette="ink"] .reach:text("[palette]")');
  expect(await page.$("#palette-refusal")).toBeNull();
  await page.close();
}, 60_000);
