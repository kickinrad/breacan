// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The inspector and the Palette page, on the fixture, driven in Chrome: a click on a part opens it, a spot with
// several parts lists them, the keyboard alone opens and closes it, and its edits write theme.toml, refuse what does
// not build, and reset.
import { expect, test } from "bun:test";
import { componentTokens } from "breacan/components";
import { breacan, frameOf, open, project, read, route, setup, studio } from "./harness.ts";

setup();

// How many parts of the spec use a role, in any variant or state, each part once.
const partsUsing = (role: string) => new Set(componentTokens().filter((token) => token.value === role).map((token) => `${token.component} ${token.part}`)).size;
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
  expect(await text(page, '#inspector [data-property="border-color"] .value')).toBe("transparent");
  // A value the spec sets has no role, and says so.
  expect(await text(page, '#inspector [data-property="height"] dd.role')).toBe("None: the spec sets the value");
  expect(await text(page, '#inspector [data-property="height"] [data-origin]')).toBe("the component spec");
  // The part's contrast pair: its text on its fill, with the ratio its role needs.
  expect(await text(page, "#inspector .contrast")).toMatch(/^color\.on-accent\.default on color\.accent\.default reads \d+(\.\d+)?:1, and needs 4\.5:1\.$/);
  // A frame's own button does not act on a click while the inspector reads it.
  expect(page.url()).toContain("part=root");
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
  expect(await text(page, "#inspector .where")).toBe("outlined, danger. In the day mode.");
  expect(await text(page, '#inspector [data-property="border-color"] dd code')).toBe("comp.button.outlined.danger.root.border-color");
  expect(await text(page, '#inspector [data-property="border-color"] dd.role')).toBe("color.status.danger.default");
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
  // The inspector lists the slider's parts; Enter on the thumb opens it.
  await tabTo("inspect-part-thumb");
  await page.keyboard.press("Enter");
  await page.waitForSelector("#inspect-heading");
  expect([route(page).part, await text(page, "#inspect-heading"), await focused()]).toEqual(["thumb", "slider thumb", "inspect-part-thumb"]);
  expect(await page.getAttribute("#inspect-part-thumb", "aria-pressed")).toBe("true");
  // Its edit field takes the focus in turn, and Esc closes the inspector from there.
  await tabTo("inspect-background");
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
  expect(await text(page, `${background} .writes`)).toBe(`Saving writes color.accent.default in [modes.night.roles]. ${partsUsing("color.accent.default")} parts use this role.`);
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
  await page.waitForSelector(`${background} .reason:not(:empty)`);
  expect(await text(page, `${background} .reason`)).toStartWith("not saved, theme.toml is as it was:");
  expect(await text(page, `${background} .reason`)).toContain("color.on-accent.default");
  expect(read(dir, "theme.toml")).toBe(saved);

  // Reset removes the theme's value, so the inherited one returns.
  await page.click("#inspect-background-reset");
  await page.waitForSelector("#status:text('Saved modes.night.roles.color.accent.default and rebuilt')");
  expect(read(dir, "theme.toml")).toBe(before);
  expect(breacan(dir, "check").exitCode).toBe(0);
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
  expect(await text(page, '[data-palette="sea"] .uses')).toBe("Used by color.text.accent, color.accent.default, color.focus, color.accent-2.default, color.accent-3.default");
  expect(await page.$eval('[data-palette="paper"]', (row) => row.closest("[data-group]")!.getAttribute("data-group"))).toBe("on");
  // In night, ink is the text on the accent.
  await page.check('input[name="mode"][value="night"]');
  await page.waitForSelector('[data-palette="ink"] .uses:text("color.on-accent.default")');
  await page.close();
}, 60_000);
