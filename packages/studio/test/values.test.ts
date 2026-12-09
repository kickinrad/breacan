// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Theme's Tokens page, on the fixture and on the Tokyo kit, through the real CLI and Chrome: every value shows one
// source, the kind filter, then the source filter, each narrow the list, and a row the editor can change takes an edit.
import { expect, test } from "bun:test";
import type { Page } from "playwright-core";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { breacan, browser, changed, open, project, read, setup, studio, tokyo } from "./harness.ts";

setup();

const KINDS = ["Colour", "Type", "Shape", "Space", "Motion", "Elevation", "Icons"];
const rows = (page: Page) => page.$$eval("#values .token", (list) => list.map((each) => ({
  path: each.getAttribute("data-path")!, badges: [...each.querySelectorAll(".badge")].map((badge) => badge.textContent!),
})));
const pressed = (page: Page, group: string) => page.$$eval(`#${group} button[aria-pressed="true"]`, (list) => list.map((each) => each.getAttribute("data-value")));
const pick = async (page: Page, group: string, value: string) => { await page.click(`#${group} button[data-value="${value}"]`); await page.waitForSelector(`#${group} button[data-value="${value}"][aria-pressed="true"]`); };

for (const [label, make, foundation] of [["the fixture", () => project(), "Tartan"], ["the Tokyo kit", tokyo, "Material 3"]] as const) {
  test(`on ${label}, every token shows one source and the kind and source filters narrow the list`, async () => {
    const dir = make();
    expect(breacan(dir, "build").exitCode).toBe(0);
    const report = JSON.parse(breacan(dir, "check", "--json").out);
    const { url } = await studio(dir);
    const page = await open(url);
    await page.goto(`${url}#view=values`);
    await page.waitForSelector("#values .token");
    // The page is headed by its name, and the route keeps "values".
    expect(await page.textContent("#values-heading")).toStartWith("Tokens");

    // The kinds, in order, and the first one on.
    expect(await page.$$eval("#token-kinds button", (list) => list.map((each) => each.getAttribute("data-value")))).toEqual(KINDS);
    expect(await pressed(page, "token-kinds")).toEqual(["Colour"]);

    // Every token of every kind shows exactly one source badge, and it is the check's: absent means the foundation.
    const mode = new URL(page.url()).hash.match(/mode=(\w+)/)![1]!;
    const sources = report.theme.sources[mode] ?? {};
    let total = 0;
    for (const kind of KINDS) {
      await pick(page, "token-kinds", kind);
      const list = await rows(page);
      // The button counts what the list then shows.
      expect(await page.textContent(`#token-kinds button[data-value="${kind}"] .n`), kind).toBe(String(list.length));
      total += list.length;
      for (const { path, badges } of list) {
        expect([path, badges.length]).toEqual([path, 1]);
        const said = sources[path];
        expect([path, badges[0]]).toEqual([path, !said ? foundation : said.source === "theme" ? report.theme.name : report.theme.kits.find((kit: { file: string }) => kit.file === said.kit).name]);
      }
    }
    expect(total).toBeGreaterThan(60);
    // The page's own chips read at 3:1 in the mode shown: day on the fixture, night on Tokyo.
    for (const ratio of await chipContrast(page)) expect(ratio).toBeGreaterThanOrEqual(3);

    // A text style is one row per field.
    await pick(page, "token-kinds", "Type");
    expect((await rows(page)).map((row) => row.path)).toContain("type.body.size");
    expect((await rows(page)).map((row) => row.path)).toContain("type.body.tracking");

    // The source filter narrows the kind's list to one source, and back to all.
    await pick(page, "token-kinds", "Colour");
    const colours = await rows(page);
    const chips = await page.$$eval("#token-sources button", (list) => list.map((each) => [each.getAttribute("data-value")!, each.querySelector("span")!.textContent!] as const));
    const names = chips.map(([id]) => id);
    expect(names[0]).toBe("");
    expect(names.length).toBeGreaterThan(2);
    for (const [name, label] of chips.slice(1)) {
      await pick(page, "token-sources", name);
      const narrowed = await rows(page);
      expect(narrowed.length, name).toBeGreaterThan(0);
      expect(narrowed.length, name).toBeLessThan(colours.length);
      expect(narrowed.every((row) => row.badges[0] === label), name).toBe(true);
    }
    await pick(page, "token-sources", "");
    expect((await rows(page)).length).toBe(colours.length);

    // Changing the kind clears a source the new kind lacks.
    await pick(page, "token-sources", names[1]!);
    await pick(page, "token-kinds", "Icons");
    expect(await pressed(page, "token-sources")).toEqual([""]);

    // By keyboard, with a visible focus ring, and without sideways scroll at a phone's width.
    await page.setViewportSize({ width: 390, height: 800 });
    await page.focus('#token-kinds button[data-value="Shape"]');
    await page.keyboard.press("Enter");
    await page.waitForSelector('#token-kinds button[data-value="Shape"][aria-pressed="true"]');
    expect(await page.evaluate(() => getComputedStyle(document.activeElement!).outlineStyle)).not.toBe("none");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.close();
  }, 90_000);
}

// The project on a kit of the given name, which sets one colour: its source is the kit, whatever the kit is called.
const onKit = (name: string) => {
  const dir = project();
  mkdirSync(join(dir, "kit"));
  writeFileSync(join(dir, "kit/theme.toml"), `name = ${JSON.stringify(name)}\n\n[palette]\nkitred = "#b3261e"\n\n[roles]\ncolor.border.default = "kitred"\n`);
  writeFileSync(join(dir, "theme.toml"), readFileSync(join(dir, "theme.toml"), "utf8").replace('name = "harbour"\n', 'name = "harbour"\ntheme = "./kit/theme.toml"\n'));
  return dir;
};

// A chip's edge against the page and the chip's own fill, as the ratio of their luminances.
const chipContrast = (page: Page) => page.evaluate(() => {
  const rgb = (css: string) => { const c = document.createElement("canvas").getContext("2d")!; c.fillStyle = "#000"; c.fillStyle = css; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const lum = (css: string) => { const [r, g, b] = rgb(css).map((v) => { const x = v! / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!; };
  const ratio = (a: string, b: string) => { const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x); return (hi! + 0.05) / (lo! + 0.05); };
  const chip = document.querySelector('#token-kinds button[aria-pressed="false"]')!;
  const style = getComputedStyle(chip);
  return [ratio(style.borderTopColor, getComputedStyle(document.body).backgroundColor), ratio(style.borderTopColor, style.backgroundColor)];
});

for (const name of ["harbour", "Colour", "a-kit-whose-name-runs-on-and-on-past-the-width-of-a-phone"]) {
  test(`a kit named "${name}" filters apart from the project's own values, keeps focus, and keeps each value visible at 390 wide`, async () => {
    const dir = onKit(name);
    const built = breacan(dir, "build");
    expect(built.exitCode, built.out).toBe(0);
    const { url } = await studio(dir);
    const page = await open(`${url}#view=values&mode=day`);
    await page.waitForSelector("#values .token");
    const own = await page.$$eval("#token-sources button", (list) => list.map((each) => [each.getAttribute("data-value")!, each.querySelector("span")!.textContent!]));
    const kit = own.find(([id]) => id.startsWith("kit:"))!;
    const own1 = own.find(([id]) => id === "theme")!;
    // Two sources, two chips, two labels, though the kit may be called like the theme.
    expect(new Set(own.map(([, label]) => label)).size).toBe(own.length);
    expect(own1[1]).toBe("harbour");
    expect(kit[1].startsWith(name)).toBe(true);
    await pick(page, "token-sources", kit[0]);
    const fromKit = await rows(page);
    expect(fromKit.map((row) => row.path)).toContain("color.border.default");
    expect(fromKit.every((row) => row.badges[0] === kit[1])).toBe(true);
    await pick(page, "token-sources", "theme");
    const fromYou = await rows(page);
    expect(fromYou.length).toBeGreaterThan(0);
    expect(fromYou.every((row) => row.badges[0] === "harbour")).toBe(true);
    expect(fromYou.map((row) => row.path)).not.toContain("color.border.default");

    // A chip keeps the focus when the list draws again: the same group and value.
    await page.focus(`#token-sources button[data-value="${kit[0]}"]`);
    await page.keyboard.press("Enter");
    await page.waitForSelector(`#token-sources button[data-value="${kit[0]}"][aria-pressed="true"]`);
    expect(await page.evaluate(() => [document.activeElement?.closest("[role=group]")?.id, document.activeElement?.getAttribute("data-value")])).toEqual(["token-sources", kit[0]]);

    // At a phone's width the value keeps its line and stays inside the page, whatever the badge says.
    await page.setViewportSize({ width: 390, height: 800 });
    await page.waitForTimeout(200);
    const boxes = await page.$$eval("#values .token", (list) => list.map((each) => { const code = each.querySelector("code")!.getBoundingClientRect(); const badge = each.querySelector(".badge")!.getBoundingClientRect(); return { code: [code.left, code.right, code.width], badge: [badge.left, badge.right], row: each.getBoundingClientRect().right, scroll: each.scrollWidth - each.clientWidth }; }));
    for (const box of boxes) {
      expect(box.code[2]).toBeGreaterThan(40);
      expect(box.code[1]).toBeLessThanOrEqual(box.row);
      expect(box.badge[1]).toBeLessThanOrEqual(box.row + 1);
      expect(box.scroll).toBeLessThanOrEqual(0);
    }
    // An unselected chip's edge reads at 3:1 on the page and on its own fill.
    for (const ratio of await chipContrast(page)) expect(ratio).toBeGreaterThanOrEqual(3);
    await page.close();
  }, 90_000);
}

test("a theme that stops building keeps the last good build's rows for a page opened after it, and says so", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  // The first page never opens Tokens: the rows come from the build, not from a page that was open.
  const first = await open(`${url}#view=theme`);
  await first.waitForSelector("#theme-colours");
  writeFileSync(join(dir, "theme.toml"), readFileSync(join(dir, "theme.toml"), "utf8").replace('ink = "#1b2430"', 'ink = "#zzzzzz"'));
  await first.waitForSelector('#check[data-count="build"]');
  const page = await open(`${url}#view=values`);
  await page.waitForSelector("#values .token");
  expect(await page.textContent("#values .build")).toBe("The theme does not build. Showing the last good build.");
  const rowsNow = await rows(page);
  expect(rowsNow.length).toBeGreaterThan(20);
  expect(rowsNow.every((row) => row.badges.length === 1)).toBe(true);
  expect(await page.$('#values [role="alert"]')).toBeNull();
  await first.close();
  await page.close();
});

test("an older request that fails leaves the newer rows as they are", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  // Hold the first request for the tokens; every later one goes through.
  let held: (() => Promise<void>) | undefined;
  let count = 0;
  await page.route("**/api/tokens", async (route) => {
    if (++count === 1) held = () => route.abort();
    else await route.continue();
  });
  await page.goto(`${url}#view=values`);
  await page.waitForSelector("body[data-ready]");
  while (!held) await page.waitForTimeout(50);
  // A rebuild redraws the page, which asks again: the newer request answers.
  writeFileSync(join(dir, "theme.toml"), `${readFileSync(join(dir, "theme.toml"), "utf8")}\n# touched\n`);
  await page.waitForSelector("#values .token");
  const before = await rows(page);
  await held();
  await page.waitForTimeout(300);
  expect(await page.$('#values [role="alert"]')).toBeNull();
  expect(await rows(page)).toEqual(before);
  await page.close();
});

test("a theme that never built says so in plain words, with no file, table or parser text", async () => {
  const dir = project();
  writeFileSync(join(dir, "theme.toml"), readFileSync(join(dir, "theme.toml"), "utf8").replace('ink = "#1b2430"', 'ink = "#zzzzzz"'));
  const { url } = await studio(dir);
  const page = await open(`${url}#view=values`);
  await page.waitForSelector('#values [role="alert"]');
  expect(await page.textContent('#values [role="alert"]')).toBe("The theme has not built yet, so there are no values to show.");
  await page.close();
});

for (const [what, name, label] of [["no name", undefined, "This theme"], ["the name theme", "theme", "theme"]] as const) {
  test(`a theme.toml with ${what} labels its own values ${JSON.stringify(label)}`, async () => {
    const dir = project();
    writeFileSync(join(dir, "theme.toml"), readFileSync(join(dir, "theme.toml"), "utf8").replace('name = "harbour"\n', name ? `name = "${name}"\n` : ""));
    expect(breacan(dir, "build").exitCode).toBe(0);
    const { url } = await studio(dir);
    const page = await open(`${url}#view=values&mode=day`);
    await page.waitForSelector("#values .token");
    expect(await page.textContent('#token-sources button[data-value="theme"] span')).toBe(label);
    await page.close();
  });
}

test("editing a row in Tokens writes theme.toml, and the row shows the new value", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=values&mode=day`);
  await page.waitForSelector('#values .token[data-path="color.accent.default"]');
  // A role the editor changes has Edit; a palette colour, which the Theme page edits, has none.
  expect(await page.$('#values .token[data-path="palette.sea"] button')).toBeNull();
  await page.click("#edit-color-border-strong");
  expect(await page.textContent("#values .edit .scope")).toBe("An edit here holds in day, and in each mode that does not set the role itself.");
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("role-color-border-strong");
  await page.selectOption("#role-color-border-strong", "sea");
  await page.waitForSelector("#status:text('Saved color.border.strong and rebuilt')");
  expect(changed(before, read(dir, "theme.toml"))).toContainEqual('color.border.strong = "sea"');
  await page.waitForFunction(() => document.querySelector('#values .token[data-path="color.border.strong"] code')?.textContent === "#0b5cad");
  // A length takes its value in a field, and the row shows it.
  await page.click('#token-kinds button[data-value="Shape"]');
  await page.click("#edit-corner-control");
  await page.fill("#role-corner-control", "8px");
  await page.press("#role-corner-control", "Enter");
  await page.waitForFunction(() => document.querySelector('#values .token[data-path="corner.control"] code')?.textContent === "8px");
  expect(read(dir, "theme.toml")).toContain('corner.control = "8px"');
  // The field keeps the focus across the redraw.
  expect(await page.evaluate(() => document.activeElement?.id)).toBe("role-corner-control");
  expect(breacan(dir, "check").exitCode).toBe(0);
  await page.close();
});

test("an edit the build refuses says why by its row, and theme.toml is as it was", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=values&mode=day`);
  await page.click("#edit-color-text-default");
  await page.selectOption("#role-color-text-default", "paper");
  await page.waitForSelector("#values-refusal");
  expect(await page.textContent("#values-refusal")).toStartWith("Not saved: color.text.default = paper.");
  expect(await page.textContent("#status")).toBe("Not saved: color.text.default. See its row.");
  expect(read(dir, "theme.toml")).toBe(before);
  // With another row open and this one closed, the reason stays under the row it was for.
  await page.click("#edit-color-border-strong");
  expect(await page.isVisible("#role-color-text-default")).toBe(false);
  expect(await page.isVisible('#values .token[data-path="color.text.default"] #values-refusal')).toBe(true);
  await page.close();
});
