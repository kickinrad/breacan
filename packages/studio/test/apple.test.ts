// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Apple frame follows iOS's accessibility settings: through the real CLI and `breacan studio` on the fixture, it
// takes the increased-contrast system colours under `prefers-contrast: more` (HIG Color, "System colors"), drops Liquid
// Glass's blur under `prefers-reduced-transparency` (HIG Materials), stops the switch's slide under
// `prefers-reduced-motion` (HIG Accessibility), rounds its corners continuously where the browser can, and lets chips
// and segments take taps across iOS's 44 pt default control size (HIG Accessibility).
import { expect, test } from "bun:test";
import type { Frame, Page } from "playwright-core";
import { breacan, frameOf, open, project, setup, studio } from "./harness.ts";

setup();

// Emulates media features on the page and its frames, as the browser's own settings would set them. Each call
// replaces the last call's features.
const emulator = async (page: Page) => {
  const session = await page.context().newCDPSession(page);
  return (features: { name: string; value: string }[]) => session.send("Emulation.setEmulatedMedia", { features });
};

// What each setting moves in the frame: a system colour, the glass and the switch's motion.
const read = (frame: Frame) => frame.evaluate(() => {
  const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
  return {
    success: getComputedStyle(document.documentElement).getPropertyValue("--color-status-success-default").trim(),
    accent: getComputedStyle(document.documentElement).getPropertyValue("--color-accent-default").trim(),
    successBanner: style(".ios-banner--success").backgroundColor,
    glass: style(".ios-tabs__list").backdropFilter,
    glassFill: style(".ios-dialog").backgroundColor,
    slide: style(".ios-switch input").transitionDuration,
  };
});

test("the Apple frame follows increased contrast, reduced transparency and reduced motion, rounds continuously, and keeps 44 pt hit areas", async () => {
  const dir = project();
  expect(breacan(dir, "build").out).toContain("wrote");
  const { url } = await studio(dir);
  // The Library draws its frames once it shows.
  const page = await open(`${url}#view=component&name=switch`);
  const apple = await frameOf(page, "apple");
  const emulate = await emulator(page);

  const plain = await read(apple);
  // Default contrast: Apple's systemGreen, the theme's own accent, glass that blurs and a switch that slides.
  expect(plain.success).toBe("#34c759");
  expect(plain.accent).toBe("#0b5cad");
  expect(plain.glass).toBe("blur(20px) saturate(1.8)");
  expect(plain.glassFill).toMatch(/^color\(srgb .* \/ 0\.9\)$|^rgba\(.*, 0\.9\)$/);
  expect(plain.slide).not.toBe("0s");

  // Increase Contrast: systemGreen's increased-contrast swatch (light, #008932), and the colours derived from it move;
  // the accent the theme set stays its own. Glass turns opaque.
  await emulate([{ name: "prefers-contrast", value: "more" }]);
  const more = await read(apple);
  expect(more.success).toBe("#008932");
  expect(more.successBanner).not.toBe(plain.successBanner);
  expect(more.accent).toBe(plain.accent);
  expect(more.glass).toBe("none");

  // Reduce Transparency: no blur, and the alert's surface is opaque.
  await emulate([{ name: "prefers-reduced-transparency", value: "reduce" }]);
  const solid = await read(apple);
  expect(solid.glass).toBe("none");
  expect(solid.glassFill).toMatch(/^rgb\(\d+, \d+, \d+\)$/);
  expect(solid.success).toBe(plain.success);

  // Reduce Motion: the switch's thumb moves at once.
  await emulate([{ name: "prefers-reduced-motion", value: "reduce" }]);
  expect((await read(apple)).slide).toBe("0s");
  await emulate([]);

  // Continuous corners where the browser draws them; this Chrome does, and computes squircle as superellipse(2).
  expect(await apple.evaluate(() => getComputedStyle(document.querySelector(".ios-button")!).getPropertyValue("corner-shape"))).toBe("superellipse(2)");
  await page.close();

  // Chips and segments take taps across the 44 pt default control size, measured where each component shows alone. The
  // hit box is what the pointer lands on: each pixel row through the control's middle that hits it. A segment draws
  // shorter than it hits.
  for (const [name, selector, drawn] of [["chip", ".ios-chip", 44], ["tabs", ".ios-tabs__tab", 32]] as const) {
    const alone = await open(`${url}#view=component&name=${name}`);
    const frame = await frameOf(alone, "apple");
    const boxes = await frame.evaluate((selector) => [...document.querySelectorAll<HTMLElement>(selector)].filter((each) => each.checkVisibility()).map((each) => {
      const box = each.getBoundingClientRect();
      const x = box.left + box.width / 2;
      let hit = 0;
      for (let y = Math.floor(box.top) - 20; y <= box.bottom + 20; y++) if (each.contains(document.elementFromPoint(x, y))) hit++;
      return { drawn: box.height, hit };
    }), selector);
    expect(boxes.length, name).toBeGreaterThan(0);
    for (const box of boxes) {
      expect(box.drawn, name).toBe(drawn);
      expect(box.hit, name).toBeGreaterThanOrEqual(44);
    }
    await alone.close();
  }
}, 60_000);
