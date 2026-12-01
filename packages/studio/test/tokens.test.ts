// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Tokens page, on the fixture and on the Tokyo kit, through the real CLI and Chrome: every token shows one source,
// and the kind filter, then the source filter, each narrow the list.
import { expect, test } from "bun:test";
import type { Page } from "playwright-core";
import { breacan, open, project, setup, studio, tokyo } from "./harness.ts";

setup();

const KINDS = ["Colour", "Type", "Shape", "Space", "Motion", "Elevation", "Icons"];
const rows = (page: Page) => page.$$eval("#tokens .token", (list) => list.map((each) => ({
  path: each.getAttribute("data-path")!, badges: [...each.querySelectorAll(".badge")].map((badge) => badge.textContent!),
})));
const pressed = (page: Page, group: string) => page.$$eval(`#${group} button[aria-pressed="true"]`, (list) => list.map((each) => each.getAttribute("data-value")));
const pick = async (page: Page, group: string, value: string) => { await page.click(`#${group} button[data-value="${value}"]`); await page.waitForSelector(`#${group} button[data-value="${value}"][aria-pressed="true"]`); };

for (const [label, make, foundation] of [["the fixture", () => project(), "Breacán"], ["the Tokyo kit", tokyo, "Material 3"]] as const) {
  test(`on ${label}, every token shows one source and the kind and source filters narrow the list`, async () => {
    const dir = make();
    expect(breacan(dir, "build").exitCode).toBe(0);
    const report = JSON.parse(breacan(dir, "check", "--json").out);
    const { url } = await studio(dir);
    const page = await open(url);
    await page.goto(`${url}#view=tokens`);
    await page.waitForSelector("#tokens .token");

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
        expect([path, badges[0]]).toEqual([path, !said ? foundation : said.source === "yours" ? "Yours" : report.theme.kits.find((kit: { file: string }) => kit.file === said.kit).name]);
      }
    }
    expect(total).toBeGreaterThan(60);

    // A text style is one row per field.
    await pick(page, "token-kinds", "Type");
    expect((await rows(page)).map((row) => row.path)).toContain("type.body.size");
    expect((await rows(page)).map((row) => row.path)).toContain("type.body.tracking");

    // The source filter narrows the kind's list to one source, and back to all.
    await pick(page, "token-kinds", "Colour");
    const colours = await rows(page);
    const names = await page.$$eval("#token-sources button", (list) => list.map((each) => each.getAttribute("data-value")!));
    expect(names[0]).toBe("");
    expect(names.length).toBeGreaterThan(2);
    for (const name of names.slice(1)) {
      await pick(page, "token-sources", name);
      const narrowed = await rows(page);
      expect(narrowed.length, name).toBeGreaterThan(0);
      expect(narrowed.length, name).toBeLessThan(colours.length);
      expect(narrowed.every((row) => row.badges[0] === name), name).toBe(true);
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
