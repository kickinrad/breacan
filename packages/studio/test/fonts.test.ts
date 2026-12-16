// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The frames draw in their real faces: through the real CLI and `breacan studio` on the fixture, each frame loads the
// faces its stylesheets name, served beside the page, and keeps each text style's tracking as letter-spacing. The
// Material frame draws its icons as Material Symbols glyphs. Apple's frame stands Inter in for SF Pro off Apple devices.
import { expect, test } from "bun:test";
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { Frame } from "playwright-core";
import { breacan, frameOf, open, project, setup, studio } from "./harness.ts";

setup();

// Each text style's tracking as the theme sets it, and an element of every frame that draws in that style. The body
// style is left to each frame's base, so the frames differ there: the tartan base's 0px (which Chrome reports as
// normal), Material's body-large 0.5px (TypeScaleTokens.kt, packages/material/material.tokens.json) and Apple's Body -0.43pt
// (HIG Typography, tracking values).
const TRACKING: Record<string, string> = { display: "-1px", title: "-0.5px", label: "1px", caption: "0.75px" };
// Web follows Material at branded in the fixture, so its body style is Material's, as the Material frame's is.
// Web follows the foundation, whose body style keeps its tracking; Android follows Material, and iOS Apple.
const BODY: Record<string, string> = { web: "normal", material: "0.5px", apple: "-0.43px" };
const DRAWN: Record<string, Record<string, string>> = {
  web: { display: "h1", title: "h2", body: "body", label: ".bc-button", caption: "figcaption" },
  material: { display: "h1", title: "h2", body: "body", label: ".bc-button", caption: "figcaption" },
  apple: { display: "h1", title: "h2", body: "body", label: ".ios-button", caption: "figcaption" },
};

// The faces the frame's stylesheets declare, and those of them that load from the page's files and parse.
const faces = (frame: Frame) => frame.evaluate(async () => {
  await document.fonts.ready;
  const declared = [...new Set([...document.fonts].map((face) => face.family.replace(/^"|"$/g, "")))];
  const loaded = [];
  for (const family of declared) if ((await document.fonts.load(`16px "${family}"`, "Aa")).length) loaded.push(family);
  return { declared, loaded };
});

test("each frame loads its faces, keeps each style's tracking, and Material draws Material Symbols glyphs", async () => {
  const dir = project();
  // The display face is the theme's; the body style stays the base's, which Apple's frame draws in SF Pro, or Inter.
  appendFileSync(join(dir, "theme.toml"), `${Object.entries(TRACKING).map(([style, tracking]) => `type.${style}.tracking = "${tracking}"`).join("\n")}\n\n[fonts]\ndisplay = ["Google Sans Flex", "sans-serif"]\n`);
  expect(breacan(dir, "build").out).toContain("wrote");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=screen`);

  const web = await frameOf(page, "tartan");
  const material = await frameOf(page, "material");
  const apple = await frameOf(page, "apple");
  expect((await faces(web)).loaded).toContain("Google Sans Flex");
  expect((await faces(material)).loaded).toEqual(expect.arrayContaining(["Google Sans Flex", "Roboto", "Material Symbols Outlined"]));
  expect((await faces(apple)).loaded).toEqual(expect.arrayContaining(["Google Sans Flex", "Inter"]));
  // Inter follows -apple-system, so an Apple device still draws SF Pro.
  expect(await apple.evaluate(() => getComputedStyle(document.body).fontFamily)).toMatch(/-apple-system, Inter, system-ui/);
  expect(await web.evaluate(() => getComputedStyle(document.querySelector("h1")!).fontFamily)).toMatch(/^"Google Sans Flex"/);

  for (const [name, frame] of [["web", web], ["material", material], ["apple", apple]] as const) {
    for (const [style, selector] of Object.entries(DRAWN[name]!)) {
      const spacing = await frame.evaluate((selector) => getComputedStyle(document.querySelector(selector)!).letterSpacing, selector);
      expect(spacing, `${name} ${style} (${selector})`).toBe(style === "body" ? BODY[name]! : TRACKING[style]!);
    }
  }

  // Each Material icon is one Material Symbols glyph: its ligature draws one icon-wide shape, not the name's letters.
  const icons = await material.evaluate(() => [...document.querySelectorAll<HTMLElement>(".bc-icon")].map((icon) => {
    const range = document.createRange();
    range.selectNodeContents(icon);
    return { tag: icon.tagName, family: getComputedStyle(icon).fontFamily, name: icon.textContent, wide: range.getBoundingClientRect().width, size: parseFloat(getComputedStyle(icon).fontSize) };
  }));
  expect(icons.length).toBeGreaterThan(0);
  for (const icon of icons) {
    expect(icon.tag, icon.name!).toBe("SPAN");
    expect(icon.family).toBe('"Material Symbols Outlined"');
    expect(icon.wide, icon.name!).toBeLessThanOrEqual(icon.size);
  }
  // The face has its FILL axis (issue #333): one glyph draws differently at "FILL" 1 than at "FILL" 0.
  await material.evaluate(() => {
    const glyph = Object.assign(document.createElement("span"), { id: "fill-probe", textContent: "home" });
    glyph.style.cssText = 'position: fixed; inset: 0 auto auto 0; z-index: 9999; font: 48px "Material Symbols Outlined"; font-feature-settings: "liga"; background: white; color: black';
    document.body.append(glyph);
  });
  const glyph = material.locator("#fill-probe");
  const drawn = async (fill: number) => {
    await glyph.evaluate((element, fill) => { (element as HTMLElement).style.fontVariationSettings = `"FILL" ${fill}`; }, fill);
    return glyph.screenshot();
  };
  expect(Buffer.compare(await drawn(0), await drawn(1))).not.toBe(0);
  // Web follows the foundation, which is no system, so its frame keeps the theme's own icons, not Material's.
  expect(await web.evaluate(() => getComputedStyle(document.querySelector(".bc-icon")!).fontFamily)).not.toContain("Material Symbols");

  // A font file is served beside the framed page: a column's, and an output's that the Theme page draws.
  const files = await page.evaluate(async () => Promise.all(["/platform/android/", "/frame/material/"].map(async (folder) => {
    const response = await fetch(`${folder}fonts/material-symbols-outlined-latin-fill-normal.woff2`);
    return { status: response.status, type: response.headers.get("content-type") };
  })));
  expect(files).toEqual([{ status: 200, type: "font/woff2" }, { status: 200, type: "font/woff2" }]);
  await page.close();
});

test("a font package that is not installed fails naming it, and one added later is found", async () => {
  const { faceSheet } = await import("../src/views/theme/server.ts");
  const none = mkdtempSync(join(tmpdir(), "studio-fonts-none-"));
  try {
    expect(() => faceSheet(["Inter"], none, none)).toThrow("@fontsource-variable/inter is not installed");
    // Nothing is remembered about the miss: once the package is there, the same call finds it.
    mkdirSync(join(none, "node_modules/@fontsource-variable"), { recursive: true });
    symlinkSync(dirname(fileURLToPath(import.meta.resolve("@fontsource-variable/inter/package.json"))), join(none, "node_modules/@fontsource-variable/inter"));
    expect(faceSheet(["Inter"], none, none).files.length).toBeGreaterThan(0);
  } finally { rmSync(none, { recursive: true, force: true }); }
});
