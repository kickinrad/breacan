// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page's brand assets on the fixture, through the real CLI and Chrome: a kit's mark, the theme's logo with
// its night file and a tiled texture, drawn in each mode, and every image request that must be refused.
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { breacan, open, project, read, setup, studio } from "./harness.ts";

setup();

const SVG = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="${fill}"/></svg>`;
// One transparent pixel.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

const branded = () => {
  const dir = project();
  mkdirSync(join(dir, "assets"));
  mkdirSync(join(dir, "kit"));
  writeFileSync(join(dir, "kit/theme.toml"), 'name = "tide"\n[assets]\nmark = "mark.svg"\n');
  writeFileSync(join(dir, "kit/mark.svg"), SVG("green"));
  writeFileSync(join(dir, "assets/logo.svg"), SVG("navy"));
  writeFileSync(join(dir, "assets/logo-night.svg"), SVG("white"));
  writeFileSync(join(dir, "assets/grain.png"), PNG);
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml").replace('name = "harbour"\n', 'name = "harbour"\ntheme = "kit/theme.toml"\n')}
[assets]
logo = { path = "assets/logo.svg", alt = "Harbour wordmark" }
texture.grain = { path = "assets/grain.png", tile = true }

[modes.night.assets]
logo = "assets/logo-night.svg"
`);
  const built = breacan(dir, "build");
  expect(built.exitCode, built.out).toBe(0);
  return dir;
};
const shownIn = async (page: Page, mode: string) => {
  await page.waitForSelector(`#theme-assets [data-mode="${mode}"]`);
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLImageElement>("#theme-assets img")].every((each) => each.complete && each.naturalWidth > 0));
  return page.$$eval("#theme-assets li", (list) => list.map((each) => ({
    name: each.querySelector("strong")!.textContent,
    badge: each.querySelector(".badge")?.textContent,
    alt: each.querySelector("img, [role=img]")!.getAttribute("alt") ?? each.querySelector("[role=img]")!.getAttribute("aria-label"),
  })));
};

test("the Theme page shows each brand asset on the header mode's surface, in that mode's file", async () => {
  const dir = branded();
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme&mode=day`);
  const rows = [
    { name: "Mark", badge: "tide", alt: "Mark" },
    { name: "Logo", badge: "harbour", alt: "Harbour wordmark" },
    { name: "Texture grain", badge: "harbour", alt: "Texture grain" },
  ];
  expect(await shownIn(page, "day")).toEqual(rows);
  // The words a novice reads, not the slot's key or a table's name.
  const words = await page.textContent("#theme-assets");
  expect(words).not.toContain("texture.grain");
  expect(words).not.toContain("[assets");

  const file = async (name: string) => (await fetch(new URL((await page.getAttribute(`#theme-assets li[data-asset="${name}"] img`, "src"))!, url))).text();
  expect(await file("logo")).toBe(SVG("navy"));
  const tile = await page.$eval('#theme-assets li[data-asset="texture.grain"] .tile', (each) => ({ image: getComputedStyle(each).backgroundImage, repeat: getComputedStyle(each).backgroundRepeat, src: each.getAttribute("data-src")! }));
  expect(tile.image).toContain("/asset/texture.grain?mode=day");
  expect(tile.repeat).toBe("repeat");
  expect(Buffer.from(await (await fetch(new URL(tile.src, url))).arrayBuffer())).toEqual(PNG);
  const surface = () => page.$eval("#theme-assets ul", (each) => getComputedStyle(each).backgroundColor);
  const day = await surface();

  await page.check('input[name="mode"][value="night"]');
  expect(await shownIn(page, "night")).toEqual(rows);
  expect(await file("logo")).toBe(SVG("white"));
  // A slot the mode does not replace keeps its file.
  expect(await file("mark")).toBe(SVG("green"));
  expect(await surface()).not.toBe(day);
  await page.close();
});

test("an image request is refused for a slot or mode the theme lacks, a path, and a file that left or became a link", async () => {
  const dir = branded();
  const { url } = await studio(dir);
  const ok = await fetch(`${url}asset/logo`);
  expect(ok.status).toBe(200);
  expect(ok.headers.get("content-type")).toBe("image/svg+xml");
  expect(ok.headers.get("cache-control")).toBe("no-store");
  expect(ok.headers.get("content-security-policy")).toContain("sandbox");
  expect((await fetch(`${url}asset/texture.grain`)).headers.get("content-type")).toBe("image/png");

  const refused = async (path: string, why: string) => {
    const response = await fetch(`${url}${path}`);
    expect(response.status, path).toBe(404);
    expect(await response.text(), path).toContain(why);
  };
  await refused("asset/nope", "no such brand asset");
  await refused("asset/..%2Ftheme.toml", "no such brand asset");
  await refused("asset/assets%2Flogo.svg", "no such brand asset");
  await refused("asset/%E0", "no such brand asset");
  await refused("asset/logo?mode=dusk", "no such mode");

  const outside = mkdtempSync(join(tmpdir(), "breacan-outside-"));
  try {
    writeFileSync(join(outside, "secret.svg"), SVG("red"));
    rmSync(join(dir, "assets/logo.svg"));
    await refused("asset/logo", "assets/logo.svg is not there");
    symlinkSync(join(outside, "secret.svg"), join(dir, "assets/logo.svg"));
    await refused("asset/logo", "assets/logo.svg now leads elsewhere");
  } finally { rmSync(outside, { recursive: true, force: true }); }
});

test("while theme.toml does not build, the page keeps the last good build's assets and serves them", async () => {
  const dir = branded();
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme&mode=day`);
  const rows = await shownIn(page, "day");
  writeFileSync(join(dir, "theme.toml"), read(dir, "theme.toml").replace('logo-night.svg', 'gone.svg'));
  await page.waitForSelector("#theme-check pre.build");
  expect(await shownIn(page, "day")).toEqual(rows.map(({ badge: _badge, ...row }) => ({ ...row, badge: undefined })));
  expect((await fetch(`${url}asset/logo?mode=day`)).status).toBe(200);
  await page.close();
});

test("a theme with no brand assets has no section for them", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(url);
  await page.waitForSelector("#theme-colours");
  expect(await page.$("#theme-assets")).toBeNull();
  await page.close();
});
