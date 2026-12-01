// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Material frame draws Material's elevation and motion: through the real CLI and `breacan studio` on the fixture,
// its elevation section shows levels 0 to 5 as six distinct two-layer shadows, a card raised to level 1 draws level 1's
// shadows, and its controls move on M3 Expressive's springs.
import { expect, test } from "bun:test";
import { breacan, frameOf, open, project, setup, studio } from "./harness.ts";

setup();

test("the Material frame shows elevation levels 0 to 5 as distinct two-layer shadows, and its transitions spring", async () => {
  const dir = project();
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
  // Each level is two layers, the key shadow at 30% black and the ambient one at 15%; level 3 is material-web's.
  for (const { shadow } of drawn.levels) expect(shadow).toMatch(/^rgba\(0, 0, 0, 0\.3\) [^,]+, rgba\(0, 0, 0, 0\.15\) [^,]+$/);
  expect(drawn.levels[3]!.shadow).toBe("rgba(0, 0, 0, 0.3) 0px 1px 3px 0px, rgba(0, 0, 0, 0.15) 0px 4px 8px 3px");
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
