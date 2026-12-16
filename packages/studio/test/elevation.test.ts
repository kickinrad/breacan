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
  // A theme's own shadow colour, a deep indigo, under [system.material.roles].
  const theme = join(dir, "theme.toml");
  writeFileSync(theme, `${readFileSync(theme, "utf8").replace("[palette]\n", '[palette]\ndusk = "#1a237e"\n')}\n[system.material.roles]\nmd.sys.color.shadow = "dusk"\n`);
  expect(breacan(dir, "build").out).toContain("wrote");
  const { url } = await studio(dir);
  // Material's elevation levels are its own preview in the Library.
  const page = await open(`${url}#view=preview&name=material.elevation`);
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
  // The card is Material's outlined card: its outline, and no shadow (md.comp.outlined-card.container-elevation, level 0).
  expect(drawn.card).toBe("none");
  // A colour change takes the default effects spring and the switch's thumb the fast spatial one, which overshoots.
  // Chrome gives each linear() stop its place, as in `linear(0 0%, 0.004 1%, …)`; the thumb lists one per property.
  const stops = (easing: string) => (easing.match(/^linear\(([^)]+)\)/)?.[1] ?? "").split(", ").map((stop) => Number.parseFloat(stop));
  expect(stops(drawn.easing).length).toBeGreaterThan(2);
  expect(stops(drawn.thumb).length).toBeGreaterThan(2);
  expect(drawn.thumb).not.toBe(drawn.easing);
  expect(Math.max(...stops(drawn.easing))).toBe(1);
  expect(Math.max(...stops(drawn.thumb))).toBeGreaterThan(1);
});

test("the standalone Material files load after the theme's tokens.css and win: one red, the page's, a raised dialog, and no motion when reduced", async () => {
  // The fixture starts from tartan, so its tokens.css with Web on the theme has no --md-sys-color-shadow and its own red.
  // With Web at Material's colour, the red in Material's components.css and md-sys.css, which the Web output writes, is Material's, harmonized toward the theme's primary
  // (docs/blend.md). Web's one blend reaches tokens.css too, so the theme's comes from a build with Web on the theme.
  const fixture = readFileSync(join(import.meta.dir, "fixture/breacan.config.ts"), "utf8");
  const config = fixture.replace('platforms: { android: "branded" }', 'platforms: { web: { follows: "material", blend: "material" }, android: "branded" }');
  expect(config).toContain('blend: "material"');
  const dir = project(config);
  expect(breacan(dir, "build").out).toContain("wrote");
  // The fixture as it is: Web follows the foundation, at theme.
  const plain = project(fixture);
  expect(breacan(plain, "build").out).toContain("wrote");
  const tokens = readFileSync(join(plain, "styles/tokens.css"), "utf8");
  const [components, sys] = ["styles/components.css", "styles/md-sys.css"].map((path) => readFileSync(join(dir, path), "utf8"));
  expect(tokens).not.toContain("--md-sys-color-shadow");
  // The default mode of the Material files, on :root.
  const root = (name: string) => `${components}\n${sys}`.match(new RegExp(`^:root \\{[^}]*?\\n  --${name}: (#[0-9a-f]{6});`, "m"))?.[1];
  const red = root("color-status-danger-default")!;
  expect(red).toMatch(/^#[0-9a-f]{6}$/);
  expect(tokens).not.toContain(`--color-status-danger-default: ${red};`);
  const page = await browser.newPage();
  await page.setContent(`<!doctype html><style>${tokens}\n${components}\n${sys}</style><button class="bc-button bc-button--danger">Delete</button><article class="bc-card">Card</article><article class="bc-dialog">Dialog</article><label class="bc-switch"><input class="bc-switch__track" type="checkbox" role="switch"></label>`);
  const drawn = () => page.evaluate(() => {
    const hex = (rgb: string) => `#${rgb.match(/\d+/g)!.slice(0, 3).map((part) => Number(part).toString(16).padStart(2, "0")).join("")}`;
    const thumb = getComputedStyle(document.querySelector(".bc-switch__track")!, "::before");
    return {
      button: hex(getComputedStyle(document.querySelector(".bc-button")!).backgroundColor),
      error: getComputedStyle(document.documentElement).getPropertyValue("--md-sys-color-error").trim(),
      card: getComputedStyle(document.querySelector(".bc-card")!).boxShadow,
      dialog: getComputedStyle(document.querySelector(".bc-dialog")!).boxShadow,
      duration: thumb.transitionDuration, easing: thumb.transitionTimingFunction,
    };
  });
  const normal = await drawn();
  expect(normal.button).toBe(red);
  expect(normal.error).toBe(root("md-sys-color-error")!);
  // Material's shadow, black at 30% and 15%, at level 3: the tartan base's overlay height is 6px. The card is outlined, not raised.
  expect(normal.dialog).toBe("color(srgb 0 0 0 / 0.3) 0px 1px 3px 0px, color(srgb 0 0 0 / 0.15) 0px 4px 8px 3px");
  expect(normal.card).toBe("none");
  expect(normal.duration).not.toMatch(/^0s/);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reduced = await drawn();
  expect(reduced.duration).toMatch(/^0s, 0s, 0s$/);
  const stops = reduced.easing.match(/^linear\(([^)]+)\)/)![1]!.split(", ").map((stop) => Number.parseFloat(stop));
  expect(Math.max(...stops)).toBe(1);
  await page.close();
});
