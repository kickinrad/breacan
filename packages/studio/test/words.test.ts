// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Studio speaks in the theme's terms, not its plumbing: on the fixture and on the Tokyo kit, through the real CLI and
// Chrome, studio opens on the Theme page, names the foundation, and no view's text names an internal mechanism or a
// theme.toml table. No frame or studio page puts a description under a component or screen title; a component's
// source shows as a badge.
import { expect, test } from "bun:test";
import type { Page } from "playwright-core";
import { breacan, frameOf, open, project, route, setup, studio, tokyo } from "./harness.ts";

setup();

// Words that name plumbing: the base Breacán's foundation is built from, the old chain arrow, contrast floors, the
// old "Built on" line, the parts behind a preview (a renderer, an addon, an anatomy table), the old words for what an
// addon writes and how far it follows a design system (adaptation, output, Look), and any theme.toml table by its name.
const PLUMBING = [/neutral/i, /←/, /floors/i, /built on/i, /base chain/i, /renderer/i, /addon/i, /anatomy/i, /adaptation/i, /\boutputs?\b/i, /\bLook\b/, /\[(palette|roles|modes|contrast|platform|system|components|tokens|fonts|derived)[\].]/];

// Every view the navigator offers, each place's pages included, and Preview's, which its own panel lists: a
// component with its inspector open, a screen in every mode and an output's preview.
const routes = async (page: Page) => [...new Set([...await page.$$eval("#navigator a[data-view]", (links) => links.map((each) => each.getAttribute("href")!)),
  "#view=component&name=button&part=root", "#view=screen&name=settings&modes=all", "#view=preview&name=android.elevation"])];

const plumbingIn = (text: string) => PLUMBING.filter((word) => word.test(text)).map((word) => `${word}: ${text.match(word)![0]} in "${text.slice(Math.max(0, text.search(word) - 40), text.search(word) + 40).replaceAll("\n", " ")}"`);

// The titles in a frame that a description paragraph follows: a component's or a screen's section title.
const described = (page: Page, renderer: string) => frameOf(page, renderer).then((frame) => frame.evaluate(() => [...document.querySelectorAll("[data-component]:not([data-variant]) > h2, [data-screen] > h2")]
  .filter((title) => title.nextElementSibling?.tagName === "P").map((title) => title.textContent)));

for (const [label, make, foundation] of [["the fixture", () => project(), "Tartan"], ["the Tokyo kit", tokyo, "Material 3"]] as const) {
  test(`on ${label}, studio opens on the Theme page, names the foundation, and no view names its plumbing`, async () => {
    const dir = make();
    breacan(dir, "build");
    const { url } = await studio(dir);
    const page = await open(url);
    expect(route(page).view).toBe("theme");
    expect(await page.textContent("#foundation")).toBe(`Foundation: ${foundation}`);
    await page.waitForSelector("#theme-colours");
    expect(await page.textContent("#theme-sources")).toBe(`Foundation: ${foundation}`);
    for (const each of await routes(page)) {
      await page.goto(`${url}${each}`);
      await page.waitForSelector("body[data-ready]");
      await page.waitForTimeout(300);
      // Every page has one level-one heading: the project's name in the header.
      expect([each, await page.$$eval("h1", (list) => list.map((one) => one.textContent))]).toEqual([each, [label === "the Tokyo kit" ? "tokyo-material" : "harbour"]]);
      // innerText leaves out the frames, which draw the theme's own sample screens, not studio's text.
      // The check is for studio's plumbing words: the kit author's guidance ("Keep it neutral") is plain English, kept as written.
      expect(plumbingIn(await page.evaluate(() => {
        // A variant chip names the spec's own axis value as data, such as the button's "neutral" tone, which is no base.
        const guidance = document.getElementById("theme-guidance");
        const text = guidance?.checkVisibility() ? document.body.innerText.replace(guidance.innerText, "") : document.body.innerText;
        const values = [...document.querySelectorAll<HTMLElement>("#bar-cases .chips[data-axis] .chip")].filter((each) => each.checkVisibility()).map((each) => each.textContent!);
        return text.split("\n").filter((line) => !values.includes(line.trim())).join("\n");
      })), each).toEqual([]);
    }
    // No studio page puts a paragraph under a component's or a screen's title: a live component's caption holds its
    // name and its badge, and a frame's caption its column's name and its badge.
    await page.goto(`${url}#view=theme`);
    await page.waitForSelector("#theme-live figure");
    expect(await page.$$eval("#theme-live figcaption p, #frames figcaption p", (list) => list.length)).toBe(0);
    await page.goto(`${url}#view=component&name=radio`);
    for (const renderer of ["tartan", "material", "apple"]) if (await page.$(`iframe[data-renderer="${renderer}"]`)) expect(await described(page, renderer), renderer).toEqual([]);
    // The radio's source shows as a badge in each column a system draws, linked to its spec when the frame cites one.
    // Web follows the fixture's foundation, which is no system, and Tokyo's, which is Material 3.
    const material = ["From Material 3 · Radio button", "https://m3.material.io/components/radio-button/overview"];
    const badges = [["web", ...(label === "the Tokyo kit" ? material : [null, null])], ["ios", "Computed from Apple HIG · Picker (radio group style)", null], ["android", ...material]];
    await page.waitForFunction((count) => document.querySelectorAll("#frames .badge").length === count, badges.filter(([, badge]) => badge).length);
    expect(await page.$$eval("#frames figure", (list) => list.map((each) => [each.getAttribute("data-frame"), each.querySelector(".badge")?.textContent ?? null, each.querySelector(".badge")?.getAttribute("href") ?? null]))).toEqual(badges);
    if (label === "the Tokyo kit") {
      // Tokyo's guidance shows from its notes.md.
      await page.goto(`${url}#view=theme`);
      await page.waitForSelector("#theme-guidance h4");
      expect(await page.$$eval("#theme-guidance h4", (list) => list.map((each) => each.textContent))).toEqual(["Character", "Colour use", "Type", "Layout", "Shape", "Components", "Motion", "Writing", "Do and Don't"]);
    }
    await page.close();
  }, 90_000);
}
