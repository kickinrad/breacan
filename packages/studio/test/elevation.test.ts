// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Material frame draws Material's elevation and motion: through the real CLI and `breacan studio` on the fixture,
// its elevation section shows levels 0 to 5 as six distinct two-layer shadows in the theme's md.sys.color.shadow, a
// card raised to level 1 draws level 1's shadows, and its controls move on M3 Expressive's springs.
import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { breacan, browser, frameOf, open, project, setup, studio } from "./harness.ts";

setup();

test("the Material frame shows elevation levels 0 to 5 as distinct two-layer shadows, and its transitions spring", async () => {
  const dir = project();
  // A theme's own shadow colour, a deep indigo, under [platform.material.roles].
  const theme = join(dir, "theme.toml");
  writeFileSync(theme, `${readFileSync(theme, "utf8").replace("[palette]\n", '[palette]\ndusk = "#1a237e"\n')}\n[platform.material.roles]\nmd.sys.color.shadow = "dusk"\n`);
  expect(breacan(dir, "build").out).toContain("wrote");
  const { url } = await studio(dir);
  const page = await open(url);
  // The Material tab draws the frame's whole page, the elevation section included.
  await page.click('#tabs a[data-tab="material"]');
  await page.waitForSelector('#tabs a[data-tab="material"][aria-current]');
  const material = await frameOf(page, "material");
  const drawn = await material.evaluate(() => {
    const shadow = (element: Element) => getComputedStyle(element).boxShadow;
    const levels = [...document.querySelectorAll<HTMLElement>("#elevation .md-elevation")];
    return {
      levels: levels.map((each) => ({ level: each.dataset.level, visible: each.checkVisibility(), shadow: shadow(each) })),
      card: shadow(document.querySelector(".bc-card")!),
      easing: getComputedStyle(document.querySelector(".bc-button")!).transitionTimingFunction,
      thumb: getComputedStyle(document.querySelector(".bc-switch__track")!, "::before").transitionTimingFunction,
    };
  });
  expect(drawn.levels.map(({ level }) => level)).toEqual(["0", "1", "2", "3", "4", "5"]);
  expect(drawn.levels.every(({ visible }) => visible)).toBe(true);
  expect(new Set(drawn.levels.map(({ shadow }) => shadow)).size).toBe(6);
  // Each level is two layers in the theme's shadow colour (#1a237e), the key shadow at 30% and the ambient one at 15%;
  // level 3 is material-web's.
  const dusk = "color(srgb 0.101961 0.137255 0.494118";
  for (const { shadow } of drawn.levels) expect(shadow).toMatch(/^color\(srgb [\d. ]+\/ 0\.3\) [^,]+, color\(srgb [\d. ]+\/ 0\.15\) [^,]+$/);
  expect(drawn.levels[3]!.shadow).toBe(`${dusk} / 0.3) 0px 1px 3px 0px, ${dusk} / 0.15) 0px 4px 8px 3px`);
  // Material raises a card to level 1 (md.comp.elevated-card.container-elevation).
  expect(drawn.card).toBe(drawn.levels[1]!.shadow);
  // A colour change takes the default effects spring and the switch's thumb the fast spatial one, which overshoots.
  // Chrome gives each linear() stop its place, as in `linear(0 0%, 0.004 1%, …)`; the thumb lists one per property.
  const stops = (easing: string) => (easing.match(/^linear\(([^)]+)\)/)?.[1] ?? "").split(", ").map((stop) => Number.parseFloat(stop));
  expect(stops(drawn.easing).length).toBeGreaterThan(2);
  expect(stops(drawn.thumb).length).toBeGreaterThan(2);
  expect(drawn.thumb).not.toBe(drawn.easing);
  expect(Math.max(...stops(drawn.easing))).toBe(1);
  expect(Math.max(...stops(drawn.thumb))).toBeGreaterThan(1);
}, 60_000);

test("the standalone Material stylesheet raises a card on a theme with no Material base: components.css carries the shadow colour", async () => {
  // The fixture starts from neutral, so its own tokens.css has no --md-sys-color-shadow.
  const dir = project();
  expect(breacan(dir, "build").out).toContain("wrote");
  const [tokens, components] = ["styles/tokens.css", "ports/material/components.css"].map((path) => readFileSync(join(dir, path), "utf8"));
  expect(tokens).not.toContain("--md-sys-color-shadow");
  const page = await browser.newPage();
  await page.setContent(`<!doctype html><style>${tokens}\n${components}</style><article class="bc-card">Card</article>`);
  const shadow = await page.evaluate(() => getComputedStyle(document.querySelector(".bc-card")!).boxShadow);
  // Material's shadow, black at 30% and 15%, at level 1: the neutral base's raised height is 1px.
  expect(shadow).toBe("color(srgb 0 0 0 / 0.3) 0px 1px 2px 0px, color(srgb 0 0 0 / 0.15) 0px 1px 3px 1px");
  await page.close();
}, 60_000);
