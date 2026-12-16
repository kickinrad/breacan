// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// A project's own screens in Preview, on the fixture, driven in Chrome: two screens, a 16:9 television and a desktop
// browser, side by side at their own sizes; a click on a card one of them marks opens the inspector, whose edit writes
// theme.toml and redraws both; and each screen's frame runs no script.
import { expect, test } from "bun:test";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { breacan, here, open, project, read, route, setup, studio } from "./harness.ts";

setup();

// The project's own addon: a living-room television and a desktop dashboard, each a card drawn in the theme's
// component tokens for the mode asked, with the card's anatomy. A script in the page would mark the body if it ran.
const HOME = `import { defineAddon } from "breacan";
import { cssValue } from "breacan/css";
const anatomy = { card: { root: [{ selector: ".tile" }], headline: [{ selector: ".tile-title" }], supporting: [{ selector: ".tile-note" }] } };
const card = (label) => ({ mode, permutations }) => {
  const tokens = permutations.find((each) => each.mode.name === mode.name).components;
  const value = (path) => cssValue(tokens.find((each) => each.path === path));
  return { anatomy, html: \`<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
body { margin: 0; padding: 32px; font: 16px system-ui; }
.tile { padding: 48px; background: \${value("comp.card.root.background")}; color: \${value("comp.card.root.color")}; }
</style></head><body><article class="tile" data-component="card" data-variant="" data-state=""><h3 class="tile-title">\${label}</h3><p class="tile-note">On</p></article>
<script>document.body.dataset.ran = "yes";</script></body></html>\` };
};
export default defineAddon({
  name: "home", own: true, parts: [],
  screens: [
    { name: "tv", title: "Living room", viewport: "tv", page: card("Lights") },
    { name: "desk", title: "Dashboard", viewport: "desktop", page: card("Heating") },
  ],
});
`;
const home = (text = HOME) => {
  const dir = project(readFileSync(join(here, "fixture/breacan.config.ts"), "utf8")
    .replace('import studio from "@breacan/studio";', 'import studio from "@breacan/studio";\nimport home from "./home.ts";')
    .replace("reactNative, studio]", "reactNative, studio, home]"));
  writeFileSync(join(dir, "home.ts"), text);
  expect(breacan(dir, "build")).toEqual({ exitCode: 0, out: expect.any(String) });
  return dir;
};
const COLS = "cols=screen%3Atv,screen%3Adesk";
const frameNamed = (page: Page, name: string) => page.waitForFunction((name) => {
  const doc = document.querySelector<HTMLIFrameElement>(`iframe[data-renderer="screen.${name}"]`)?.contentDocument;
  return doc?.readyState === "complete" && doc.querySelector(".tile") !== null;
}, name);
// A screen frame's card's background, read from studio's page: the frames keep studio's origin.
const backgrounds = (page: Page) => page.evaluate(() => ["tv", "desk"].map((name) => {
  const doc = document.querySelector<HTMLIFrameElement>(`iframe[data-renderer="screen.${name}"]`)!.contentDocument!;
  return getComputedStyle(doc.querySelector(".tile")!).backgroundColor;
}));

test("two of a project's own screens show side by side in Preview, the television at 16:9 and the desktop at its own size", async () => {
  const { url } = await studio(home());
  const page = await open(`${url}#view=component&name=card&${COLS}`);
  await frameNamed(page, "tv");
  await frameNamed(page, "desk");
  // The bar offers each platform and each screen, by its title, and ticks the screens the address names.
  expect(await page.$$eval<[string, string | null, boolean][], HTMLInputElement>('input[name="library-cols"]', (each) => each.map((input) => [input.value, input.nextElementSibling!.textContent, input.checked])))
    .toEqual([["web", "Web", false], ["ios", "iOS", false], ["android", "Android", false], ["screen:tv", "Living room", true], ["screen:desk", "Dashboard", true]]);
  const boxes = await page.$$eval("#frames figure:not([hidden])", (figures) => figures.map((figure) => {
    const device = figure.querySelector<HTMLElement>(".device")!;
    const viewport = device.querySelector<HTMLElement>(".viewport")!.getBoundingClientRect();
    const iframe = device.querySelector("iframe")!;
    return { column: figure.dataset.frame, caption: figure.querySelector(".size")!.textContent, device: device.dataset.device, x: figure.getBoundingClientRect().x, y: figure.getBoundingClientRect().y,
      ratio: viewport.width / viewport.height, width: viewport.width, frame: [iframe.style.inlineSize, iframe.style.blockSize] };
  }));
  expect(boxes.map(({ column, caption, device, frame }) => ({ column, caption, device, frame }))).toEqual([
    { column: "screen:tv", caption: "TV, 1280 × 720", device: "tv", frame: ["1280px", "720px"] },
    { column: "screen:desk", caption: "Desktop, 1280 × 800", device: "browser", frame: ["1280px", "800px"] },
  ]);
  // Side by side, each scaled to keep its shape: 16:9 for the television.
  const [tv, desk] = boxes;
  expect(tv!.y).toBe(desk!.y);
  expect(desk!.x).toBeGreaterThan(tv!.x + tv!.width);
  expect(tv!.ratio).toBeCloseTo(16 / 9, 2);
  expect(desk!.ratio).toBeCloseTo(1280 / 800, 2);
  expect(tv!.width).toBeLessThan(1280);
  // A screen beside a platform: Web's frame and the television's.
  await page.click('input[value="web"]');
  await page.waitForFunction(() => location.hash.includes("cols=web"));
  await page.waitForFunction(() => document.querySelector('#frames figure[data-frame="web"] iframe')?.getBoundingClientRect().width);
  const shown = await page.$$eval("#frames figure:not([hidden])", (figures) => figures.map((figure) => ({ frame: figure.dataset.frame, x: figure.getBoundingClientRect().x, y: figure.getBoundingClientRect().y })));
  expect(shown.sort((a, b) => a.x - b.x).map((each) => [each.frame, each.y])).toEqual([["web", tv!.y], ["screen:tv", tv!.y], ["screen:desk", tv!.y]]);
  await page.close();
});

test("a click on the card a screen marks opens the inspector, and an edit there writes theme.toml and redraws both screens", async () => {
  const dir = home();
  const { url } = await studio(dir);
  // In night, an edit writes night's own table, and the card's text is light, so a dark fill holds.
  const page = await open(`${url}#view=component&name=card&mode=night&${COLS}`);
  await frameNamed(page, "tv");
  await frameNamed(page, "desk");
  const before = await backgrounds(page);
  const tv = (await (await page.$('iframe[data-renderer="screen.tv"]'))!.contentFrame())!;
  await tv.click(".tile", { position: { x: 8, y: 8 } });
  await page.waitForFunction(() => location.hash.includes("part=root"));
  expect(route(page)).toMatchObject({ view: "component", name: "card", part: "root" });
  await page.waitForSelector("#inspect-heading");
  expect(await page.textContent("#inspect-heading")).toBe("card root");
  expect(await page.textContent("#inspector .where")).toBe("In the Living room screen's frame, in the night mode.");
  const background = '#inspector [data-property="background"]';
  expect(await page.textContent(`${background} dd code`)).toBe("comp.card.root.background");
  expect(await page.textContent(`${background} dd.role`)).toBe("color.surface.raised");
  // Both screens' cards are marked as the part shown.
  await page.waitForFunction(() => ["tv", "desk"].every((name) => document.querySelector<HTMLIFrameElement>(`iframe[data-renderer="screen.${name}"]`)!.contentDocument!.querySelector(".tile[data-studio-part]")));

  await page.fill("#inspect-background", "#2a1f3d");
  await page.click("#inspect-background-save");
  await page.waitForSelector("#status:text('Saved color.surface.raised and rebuilt')");
  expect(read(dir, "theme.toml")).toContain('[modes.night.roles]\ncolor.on-accent.default = "ink"\ncolor.surface.raised = "#2a1f3d"\n');
  // Both screens draw again, with the new colour.
  await page.waitForFunction(() => ["tv", "desk"].every((name) => {
    const doc = document.querySelector<HTMLIFrameElement>(`iframe[data-renderer="screen.${name}"]`)?.contentDocument;
    const tile = doc?.readyState === "complete" ? doc.querySelector(".tile") : null;
    return tile && getComputedStyle(tile).backgroundColor === "rgb(42, 31, 61)";
  }));
  expect(before).not.toEqual(await backgrounds(page));
  await page.close();
});

test("a screen's frame keeps studio's origin but runs no script, and its page is served with a CSP to match", async () => {
  const { url } = await studio(home());
  const page = await open(`${url}#view=component&name=card&${COLS}`);
  await frameNamed(page, "tv");
  for (const name of ["tv", "desk"]) expect(await page.getAttribute(`iframe[data-renderer="screen.${name}"]`, "sandbox")).toBe("allow-same-origin");
  // The page's own script never ran.
  expect(await page.evaluate(() => document.querySelector<HTMLIFrameElement>('iframe[data-renderer="screen.tv"]')!.contentDocument!.body.dataset.ran)).toBeUndefined();
  const csp = (await fetch(`${url}screen/tv/?mode=day`)).headers.get("content-security-policy")!;
  expect(csp).toStartWith("sandbox allow-same-origin;");
  expect(csp).not.toContain("allow-scripts");
  // A screen the project lacks is not found.
  expect((await fetch(`${url}screen/nope/`)).status).toBe(404);
  // The Project place still frames a screen with no allow-same-origin.
  await page.goto(`${url}#view=project-screen&name=tv`);
  await page.waitForSelector("#project-iframe[src]");
  expect(await page.getAttribute("#project-iframe", "sandbox")).toBe("");
  await page.close();
});

test("a screen's anatomy is read from its page, and an unknown screen or a broken table says why", async () => {
  const { url } = await studio(home(HOME.replace('{ name: "desk", title: "Dashboard", viewport: "desktop", page: card("Heating") }',
    '{ name: "desk", title: "Dashboard", viewport: "desktop", page: (context) => ({ ...card("Heating")(context), anatomy: { card: { title: [{ selector: ".tile" }] } } }) }')));
  const answer = async (path: string) => { const response = await fetch(`${url}${path}`); return [response.status, await response.json()]; };
  expect(await answer("api/anatomy/screen?name=tv")).toEqual([200, { card: { root: [{ selector: ".tile" }], headline: [{ selector: ".tile-title" }], supporting: [{ selector: ".tile-note" }] } }]);
  expect(await answer("api/anatomy/screen?name=nope")).toEqual([404, { error: 'no screen "nope" (screens: tv, desk)' }]);
  expect(await answer("api/anatomy/screen?name=desk")).toEqual([500, { error: 'the screen "desk" of home names "title" of card in its anatomy table, which is no part of it (parts: root, headline, supporting)' }]);
  const [status, body] = await answer("api/inspect?part=card.root&mode=day&frame=screen.nope");
  expect([status, body.error]).toEqual([400, expect.stringMatching(/^no frame "screen\.nope" \(frames: .*screen\.tv, screen\.desk\)$/)]);
  // The broken screen's frame says why it did not draw, and the other still draws.
  const page = await open(`${url}#view=component&name=card&${COLS}`);
  await frameNamed(page, "tv");
  await page.waitForFunction(() => document.querySelector<HTMLIFrameElement>('iframe[data-renderer="screen.desk"]')?.contentDocument?.body?.dataset.error === "desk");
  expect(await page.evaluate(() => document.querySelector<HTMLIFrameElement>('iframe[data-renderer="screen.desk"]')!.contentDocument!.body.textContent))
    .toContain("The desk screen could not draw the theme:");
  // A column the project has no screen for is dropped from the address.
  await page.goto(`${url}#view=component&name=card&cols=screen%3Anope,screen%3Atv`);
  await page.waitForFunction(() => new URLSearchParams(location.hash.slice(1)).get("cols") === "screen:tv");
  await page.close();
});

test("a screen redraws when a file it reads changes, without a build", async () => {
  // The screen draws its own page and stylesheet, read from the project through the part's read().
  const dir = home(`import { defineAddon } from "breacan";
export default defineAddon({
  name: "home", own: true, parts: [],
  screens: [{ name: "tv", title: "Living room", viewport: "tv", page: async ({ read }) => ({
    html: (await read("design/screens/tv.html")).replace("/* css */", await read("design/screens/tv.css")),
  }) }],
});
`);
  mkdirSync(join(dir, "design/screens"), { recursive: true });
  writeFileSync(join(dir, "design/screens/tv.html"), '<!doctype html><html lang="en"><head><meta charset="utf-8"><style>/* css */</style></head><body><p class="note">First</p></body></html>');
  writeFileSync(join(dir, "design/screens/tv.css"), ".note { color: rgb(255, 0, 0); }");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=component&name=card&cols=screen%3Atv`);
  const drawn = (text: string, colour: string) => page.waitForFunction(([text, colour]) => {
    const doc = document.querySelector<HTMLIFrameElement>('iframe[data-renderer="screen.tv"]')?.contentDocument;
    const note = doc?.readyState === "complete" ? doc.querySelector(".note") : null;
    return note?.textContent === text && getComputedStyle(note).color === colour;
  }, [text, colour] as const, { timeout: 10_000 });
  await drawn("First", "rgb(255, 0, 0)");
  // Editing the page and then the stylesheet redraws the frame each time: no build, and theme.toml untouched.
  const theme = read(dir, "theme.toml");
  writeFileSync(join(dir, "design/screens/tv.html"), read(dir, "design/screens/tv.html").replace("First", "Second"));
  await drawn("Second", "rgb(255, 0, 0)");
  writeFileSync(join(dir, "design/screens/tv.css"), ".note { color: rgb(0, 0, 255); }");
  await drawn("Second", "rgb(0, 0, 255)");
  expect(read(dir, "theme.toml")).toBe(theme);
  await page.close();
});
