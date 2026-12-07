// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Adaptations and Outputs pages, through the real CLI and Chrome: each output under Apps, Tools or Agents with what
// it is for, its snippet, its files and its Look; each adaptation with its translation table; and a Look switched in
// studio, which writes breacan.config.ts, rebuilds and reaches the Library's columns.
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import adaptationsView from "../src/views/adaptations/server.ts";
import { breacan, browser, frameOf, here, open, project, read, setup, studio, studioWith, tokyo } from "./harness.ts";

setup();

// An addon of the project's own: an output with everything the page shows, and no Look.
const BRAND = `import { existsSync, writeFileSync } from "node:fs";
import { defineAddon, defineOutput } from "breacan";
export default defineAddon({ name: "brand", parts: [defineOutput({
  name: "brand", group: "tools", summary: "The brand colour as a TypeScript module.",
  options: { path: { type: "string", description: "Where the module goes.", default: "src/brand.ts" } },
  // While the test holds a build (a hold file), the build process says so and waits; studio's own runs never wait.
  write: ({ options }) => {
    if (process.argv[2] === "build" && existsSync("hold")) { writeFileSync("building.flag", "1"); if (existsSync("helper")) Bun.spawn(["sleep", "300"], { stdio: ["ignore", "inherit", "inherit"] }); while (existsSync("hold")) Bun.sleepSync(20); }
    return [{ path: options.path, content: "export const brand = 1;\\n" }];
  },
  snippet: (options) => \`import { brand } from "./\${options.path.replace(/\\.ts$/, "")}";\`,
  checks: [{ name: "brand", run: () => [] }],
  actions: [{ name: "push", summary: "Send the brand colour to the design tool.", run() {} }],
}), defineOutput({ name: "ios-plain", title: "iOS plain", group: "apps", system: "apple", platforms: ["ios"], write: () => [{ path: "src/ios-plain.txt", content: "plain\\n" }] })] });
`;
const CONFIG = `import { defineConfig } from "breacan";
import web from "breacan/web";
import dtcg from "breacan/dtcg";
import material from "@breacan/material";
import apple from "@breacan/apple";
import designMd from "@breacan/design-md";
import studio from "@breacan/studio";
import brand from "./design/brand.ts";

export default defineConfig({
  addons: [web, dtcg, material, apple, designMd, brand, studio],
  options: { breacan: { path: "styles/tokens.css" } },
  platforms: { web: { follows: "material", setting: "branded" } },
});
`;
// The fixture with a tool, an agent output and a made-up output of the project's own.
const full = () => {
  const dir = project(CONFIG);
  mkdirSync(join(dir, "design"));
  writeFileSync(join(dir, "design/brand.ts"), BRAND);
  symlinkSync(join(here, "../../design-md"), join(dir, "node_modules/@breacan/design-md"));
  return dir;
};

const card = (page: Page, output: string) => page.locator(`#outputs article[data-output="${output}"]`);
// The Look switches of an output, as the page shows them.
const switches = (page: Page, output: string) => page.$$eval(`#outputs article[data-output="${output}"] .parts label`, (list) => list.map((each) => [each.querySelector(".part")!.textContent, each.querySelector<HTMLInputElement>("input")!.checked]));
const idle = (page: Page) => page.waitForFunction(() => !document.querySelector('#outputs [aria-busy="true"]') && !document.querySelector("#outputs input:disabled"));
// The accent the Library's column draws, once its frame has loaded.
const accent = async (page: Page, renderer: string) => (await frameOf(page, renderer)).evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--color-accent-default").trim());

test("the Outputs page groups the project's outputs as Apps, Tools and Agents, each with what it is for, its snippet, its files and what it adds", async () => {
  const dir = full();
  // Before a build, no output has files.
  const { url } = await studio(dir);
  const page = await open(`${url}#view=outputs`);
  await page.waitForSelector("#outputs article");
  expect(await page.$$eval("#outputs article h4", (list) => list.map((each) => each.textContent))).toEqual(["Web CSS", "Web preview", "Material tokens", "Material web", "Apple preview", "iOS plain", "DTCG tokens", "brand", "DESIGN.md"]);
  expect(await page.$$eval("#outputs h3", (list) => list.map((each) => each.firstChild!.textContent))).toEqual(["Apps", "Tools", "Agents"]);
  const groups = await page.$$eval("#outputs section.group", (list) => list.map((each) => [...each.querySelectorAll("article")].map((one) => one.dataset.output)));
  expect(groups).toEqual([["css", "web", "md-sys", "material", "apple", "ios-plain"], ["dtcg", "brand"], ["design-md"]]);
  expect(await card(page, "brand").locator(".state").textContent()).toBe("Not built");
  expect(await card(page, "brand").locator("dt:has-text('For') + dd").textContent()).toBe("The brand colour as a TypeScript module.");
  // No title carries a description paragraph under it.
  expect(await page.$$eval("#outputs h4 + p", (list) => list.length)).toBe(0);
  expect(breacan(dir, "build").exitCode).toBe(0);
  await page.reload();
  await page.waitForSelector("#outputs article");
  expect(await card(page, "brand").locator(".state").textContent()).toBe("Current");
  expect(await card(page, "brand").locator(".snippet code").textContent()).toBe('import { brand } from "./src/brand";');
  expect(await card(page, "brand").locator(".files a").allTextContents()).toEqual(["src/brand.ts"]);
  expect(await card(page, "brand").locator(".adds li").allTextContents()).toEqual(["Check: brand", "Action: Send the brand colour to the design tool."]);
  expect(await card(page, "web").locator(".adds li").allTextContents()).toEqual(["Preview in the Library"]);
  // A file opens as plain text, from the receipt.
  expect(await card(page, "brand").locator(".files a").getAttribute("href")).toBe("/file/src/brand.ts");
  // A file that differs from the receipt reads out of date.
  writeFileSync(join(dir, "src/brand.ts"), "export const brand = 2;\n");
  await page.reload();
  await page.waitForSelector("#outputs article");
  expect(await card(page, "brand").locator(".state").textContent()).toBe("Out of date");
  // An output with a Look shows its presets and the seven parts, and the language it adapts to links to its page.
  expect(await card(page, "apple").locator(".choices button").allTextContents()).toEqual(["Apple", "Tinted", "Branded", "harbour"]);
  expect((await switches(page, "apple")).map(([part]) => part)).toEqual(["Colour", "Type", "Shape", "Spacing", "Motion", "Elevation", "Icons"]);
  expect(await card(page, "apple").locator(".languages a").getAttribute("href")).toContain("view=adaptations&name=apple");
  await page.close();
}, 90_000);

test("the snippet copies to the clipboard", async () => {
  const dir = full();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const context = await browser.newContext({ permissions: ["clipboard-read", "clipboard-write"], viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${url}#view=outputs`);
  await page.waitForSelector("#outputs article");
  await card(page, "brand").getByRole("button", { name: "Copy the brand snippet" }).click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('import { brand } from "./src/brand";');
  await context.close();
});

// The Look check, in studio: the iOS output's Look colour switched to Apple turns the Apple column's accent from the
// theme's own to Apple's systemBlue, writes breacan.config.ts, and `breacan check` passes.
for (const [label, make] of [["the fixture", () => project()], ["Tokyo Material", tokyo]] as const) {
  test(`on ${label}, switching the iOS Look's colour to Apple in studio changes the Library's Apple accent, writes the config, and check passes`, async () => {
    const dir = make();
    expect(breacan(dir, "build").exitCode).toBe(0);
    const { url } = await studio(dir);
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    await page.goto(`${url}#view=component&name=button&cols=apple`);
    await page.waitForSelector("body[data-ready]");
    // The language's own accent, from the Adaptations table.
    const mode = new URLSearchParams(new URL(page.url()).hash.slice(1)).get("mode")!;
    const table = (await (await fetch(`${url}api/adaptations`)).json()).adaptations.find((each: { name: string }) => each.name === "apple").table.parts;
    const row = table.find((group: { part: string }) => group.part === "colour").rows.find((each: { path: string }) => each.path === "color.accent.default").values[mode];
    expect(row.theme).not.toBe(row.language);
    await page.waitForFunction(() => document.querySelector('#frames iframe[data-renderer="apple"]'));
    expect(await accent(page, "apple")).toBe(row.theme);
    // Switch the colour part on the Outputs page, from the keyboard.
    await page.click('#navigator a.place[data-place="outputs"]');
    await page.waitForSelector('#outputs article[data-output="apple"]');
    expect(Object.fromEntries(await switches(page, "apple"))["Colour"]).toBe(false);
    await page.focus('#outputs article[data-output="apple"] input[data-key$=":part:colour"]');
    await page.keyboard.press("Space");
    await page.waitForFunction(() => document.querySelector<HTMLInputElement>('#outputs article[data-output="apple"] input[data-key$=":part:colour"]')?.checked === true && !document.querySelector("#outputs input:disabled"));
    expect(await page.evaluate(() => document.activeElement?.getAttribute("data-key"))).toMatch(/:part:colour$/);
    expect(await card(page, "apple").locator(".setting code").textContent()).toBe("theme, colour=apple");
    expect(read(dir, "breacan.config.ts")).toMatch(/ios:\s*"theme, colour=apple"/);
    // The Library's Apple column draws Apple's accent now.
    await page.click('#navigator a.place[data-place="library"]');
    await page.waitForFunction(() => document.querySelector('#frames iframe[data-renderer="apple"]'));
    await page.waitForFunction((to) => { const frame = document.querySelector<HTMLIFrameElement>('#frames iframe[data-renderer="apple"]')!.contentDocument; return frame && getComputedStyle(frame.documentElement).getPropertyValue("--color-accent-default").trim() === to; }, row.language);
    expect(await accent(page, "apple")).toBe(row.language);
    expect(breacan(dir, "check").exitCode).toBe(0);
    // The Adaptations page takes the part too.
    await page.goto(`${url}#view=adaptations&name=apple&mode=${mode}`);
    await page.waitForSelector('#adaptations tr[data-role="color.accent.default"]');
    const cells = await page.locator('#adaptations tr[data-role="color.accent.default"] td').allTextContents();
    expect(cells.at(-1)).toContain("Apple");
    await page.close();
  }, 120_000);
}

test("studio answers while a Look change builds", async () => {
  const dir = full();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  // Hold the build the edit starts, until the test lets it go.
  writeFileSync(join(dir, "hold"), "");
  const edit = fetch(`${url}api/look`, { method: "POST", headers: { Origin: url.slice(0, -1), "Content-Type": "application/json" }, body: JSON.stringify({ platform: "ios", settings: ["tinted"] }) });
  let finished = false;
  void edit.then(() => { finished = true; });
  while (!existsSync(join(dir, "building.flag"))) await Bun.sleep(20);
  // The build is running and held, and studio still answers.
  const state = await fetch(`${url}api/state`);
  expect(state.status).toBe(200);
  expect(finished).toBe(false);
  rmSync(join(dir, "hold"));
  expect((await edit).status).toBe(200);
});

test("a build that hangs fails the Look change after the timeout, and the next change still runs", async () => {
  const dir = full();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studioWith({ BREACAN_BUILD_TIMEOUT: "4" }, dir);
  const edit = (settings: string[]) => fetch(`${url}api/look`, { method: "POST", headers: { Origin: url.slice(0, -1), "Content-Type": "application/json" }, body: JSON.stringify({ platform: "ios", settings }) });
  // The build starts a helper that shares its output and would outlive it: the whole group is stopped, or the edit hangs.
  writeFileSync(join(dir, "hold"), "");
  writeFileSync(join(dir, "helper"), "");
  const config = read(dir, "breacan.config.ts");
  const began = Date.now();
  const hung = await edit(["tinted"]);
  expect(Date.now() - began).toBeLessThan(15_000);
  expect(read(dir, "breacan.config.ts")).toBe(config);
  rmSync(join(dir, "helper"));
  expect(hung.status).toBe(400);
  expect((await hung.json()).error).toContain("the build did not finish in 4 seconds, so it was stopped");
  // The held build was killed and the config is as it was; with the hold gone, the next change builds and writes.
  rmSync(join(dir, "hold"));
  const before = read(dir, "breacan.config.ts");
  expect((await edit(["tinted"])).status).toBe(200);
  expect(read(dir, "breacan.config.ts")).not.toBe(before);
}, 60_000);

test("a setting change comes only from a page studio serves, and names a platform that is on", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const body = JSON.stringify({ platform: "ios", settings: ["apple"] });
  expect((await fetch(`${url}api/look`, { method: "POST", headers: { Origin: url.slice(0, -1), "Content-Type": "application/json" }, body: "null" })).status).toBe(400);
  const send = (headers: Record<string, string>, text = body) => fetch(`${url}api/look`, { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: text });
  const before = read(dir, "breacan.config.ts");
  expect((await send({ Origin: "http://evil.example" })).status).toBe(403);
  expect((await send({})).status).toBe(403);
  const own = { Origin: url.slice(0, -1) };
  expect(await (await send(own, JSON.stringify({ platform: "ios" }))).json()).toEqual({ error: "A setting change names a platform and a list of settings" });
  expect(await (await send(own, JSON.stringify({ platform: "nope", settings: ["apple"] }))).json()).toEqual({ error: 'there is no platform "nope" here' });
  // No output here runs on Android, so it is not on.
  expect(await (await send(own, JSON.stringify({ platform: "android", settings: ["material"] }))).json()).toEqual({ error: 'there is no platform "android" here' });
  expect((await (await send(own, JSON.stringify({ platform: "ios", settings: ["colour=material"] }))).json()).error).toContain('breacan.config.ts: platforms.ios: "colour=material" is not a preset');
  expect(read(dir, "breacan.config.ts")).toBe(before);
});

test("a preset sets every part, and a Look that breaks the theme's contrast rules is refused with the build's message and leaves the config as it was", async () => {
  const dir = project();
  // The accent is link text that must read at 5:1; Apple's systemBlue does not on the page.
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}\n[[contrast.pairs]]\nfg = "color.accent.default"\nbg = "color.surface.default"\nmin = 5\nwhy = "the accent is link text"\n`);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=outputs`);
  await page.waitForSelector('#outputs article[data-output="apple"]');
  const before = read(dir, "breacan.config.ts");
  await card(page, "apple").getByRole("button", { name: "Tinted" }).click();
  await idle(page);
  await page.waitForFunction(() => document.querySelector('#outputs article[data-output="apple"] .setting code')?.textContent === "tinted");
  expect((await switches(page, "apple")).filter(([, taken]) => taken).map(([part]) => part)).toEqual(["Type", "Shape", "Spacing", "Motion", "Elevation", "Icons"]);
  const tinted = read(dir, "breacan.config.ts");
  await card(page, "apple").getByRole("button", { name: "Apple", exact: true }).click();
  await page.waitForSelector('#outputs article[data-output="apple"] pre.problem');
  expect(await card(page, "apple").locator("pre.problem").textContent()).toContain('breacan.config.ts: platforms.ios: the setting "apple" does not hold');
  expect(read(dir, "breacan.config.ts")).toBe(tinted);
  expect(tinted).not.toBe(before);
  expect(breacan(dir, "check").exitCode).toBe(0);
  await page.close();
}, 90_000);

test("an adaptation shows its translation table, Native when the theme stands on its language, and the outputs that use it", async () => {
  const dir = tokyo();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=adaptations&name=material`);
  await page.waitForSelector("#adaptations table");
  expect(await page.textContent("#adaptations h2")).toBe("Material 3Native");
  expect(await page.$$eval("#navigator [data-place=adaptations] a:not(.place)", (list) => list.map((each) => each.textContent))).toEqual(["Material 3", "Apple"]);
  expect(await page.$$eval("#adaptations .users li > a", (list) => list.map((each) => each.textContent))).toEqual(["Web CSS", "Web preview", "Material tokens", "Material web"]);
  const sources = await page.$$eval("#adaptations td .from", (list) => [...new Set(list.map((each) => each.textContent))]);
  expect(sources).toEqual(expect.arrayContaining(["From Material 3", "Computed"]));
  expect(await page.$$eval("#adaptations .part h3", (list) => list.map((each) => each.textContent))).toEqual(["Colour", "Type", "Shape", "Spacing", "Motion", "Elevation", "Icons"]);
  // The columns: role, theme, language, then what each output takes. Web follows Material here, so every web output does too.
  expect(await page.$$eval("#adaptations .part:first-of-type thead th", (list) => list.map((each) => each.textContent))).toEqual(["Role", "Theme", "Material 3 value", "Web CSS takes", "Web preview takes", "Material tokens takes", "Material web takes"]);
  // A role the theme sets reads the theme's name; one it leaves to the foundation names it.
  const accentCells = await page.locator('#adaptations tr[data-role="color.accent.default"] td').allTextContents();
  expect(accentCells[0]).toMatch(/tokyo-material$/);
  expect(accentCells.slice(2)).toEqual(["tokyo-material", "tokyo-material", "tokyo-material", "tokyo-material"]);
  // The page for a language the theme is not on is not Native.
  await page.goto(`${url}#view=adaptations&name=apple`);
  await page.waitForFunction(() => document.querySelector("#adaptations h2")?.textContent === "Apple");
  await page.close();
}, 90_000);

test("the translation table has a column for every output that uses the adaptation, each at its platform's setting", async () => {
  const dir = full();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=adaptations&name=apple`);
  await page.waitForSelector("#adaptations table");
  expect(await page.$$eval("#adaptations .part:first-of-type thead th", (list) => list.map((each) => each.textContent))).toEqual(["Role", "Theme", "Apple value", "Apple preview takes", "iOS plain takes"]);
  expect(await page.locator('#adaptations tr[data-role="color.accent.default"] td').allTextContents()).toEqual([expect.any(String), expect.any(String), "harbour", "harbour"]);
  expect(await page.$$eval("#adaptations .users li > a", (list) => list.map((each) => each.textContent))).toEqual(["Apple preview", "iOS plain"]);
  await page.close();
});

test("an adaptation whose sources cannot be read still gives its table, with the reason beside it", async () => {
  const view = adaptationsView({
    context: { outputs: async () => [], parts: () => [], platforms: async () => ({}) },
    live: {
      fresh: async () => [],
      current: () => ({ unbuilt: undefined, systemBases: {}, mappings: {}, systems: { apple: { language: [] } }, permutations: [], bases: [], foundation: "breacan", report: undefined, reportError: "the sea is dry" }),
    },
  } as never);
  const answer = await (await view.route!(new Request("http://127.0.0.1/api/adaptations"), new URL("http://127.0.0.1/api/adaptations")))!.json();
  expect(answer.adaptations[0].table).toEqual({ parts: [], sourcesError: "the sea is dry" });
});

test("the Adaptations page says a Look cannot be read, with its reason in the column, and shows the sources error beside the table", async () => {
  const dir = full();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=adaptations&name=apple`);
  await page.waitForSelector("#adaptations table");
  await page.route("**/api/adaptations", async (request) => {
    const response = await request.fetch();
    const body = await response.json();
    for (const adaptation of body.adaptations) {
      adaptation.table.sourcesError = "the sea is dry";
      for (const output of adaptation.outputs) output.looks = output.looks.map(() => ({ option: "look", language: "apple", name: "Apple", error: "the Look is a riddle" }));
    }
    await request.fulfill({ response, json: body });
  });
  await page.reload();
  await page.waitForSelector("#adaptations p.problem");
  expect(await page.textContent("#adaptations p.problem")).toBe("The theme's sources cannot be read: the sea is dry");
  expect(await page.$$eval("#adaptations .users .look", (list) => list.map((each) => each.textContent))).toEqual(expect.arrayContaining(["Look cannot be read"]));
  const cells = await page.locator('#adaptations tr[data-role="color.accent.default"] td').allTextContents();
  expect(cells[2]).toBe("the Look is a riddle");
  await page.close();
});

for (const width of [1440, 390]) {
  test(`at ${width} wide, the Outputs and Adaptations pages fit the screen and their controls take the keyboard`, async () => {
    const dir = full();
    expect(breacan(dir, "build").exitCode).toBe(0);
    const { url } = await studio(dir);
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    for (const route of ["#view=outputs", "#view=adaptations&name=apple"]) {
      await page.goto(`${url}${route}`);
      await page.waitForSelector("body[data-ready]");
      await page.waitForSelector(route.includes("outputs") ? "#outputs article" : "#adaptations table");
      // Nothing scrolls sideways: not the page, not the place's column.
      const fits = await page.evaluate(() => [document.documentElement, ...document.querySelectorAll<HTMLElement>(".views > section:not([hidden])")].every((each) => each.scrollWidth <= each.clientWidth + 1));
      expect(fits, `${route} at ${width}`).toBe(true);
    }
    // A switch shows a visible focus ring from the keyboard.
    await page.goto(`${url}#view=outputs`);
    await page.waitForSelector('#outputs article[data-output="apple"]');
    await page.focus('#outputs article[data-output="apple"] input[data-key$=":part:colour"]');
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    expect(await page.evaluate(() => { const style = getComputedStyle(document.activeElement!); return [document.activeElement!.matches(":focus-visible"), style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0]; })).toEqual([true, true]);
    await page.close();
  }, 90_000);
}

test("a theme.toml that stops parsing keeps the Outputs and Adaptations answers, from the last good build", async () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}\n[[[ not toml\n`);
  const outputs = await fetch(`${url}api/outputs`);
  expect(outputs.status).toBe(200);
  const apple = (await outputs.json()).groups.flatMap((group: { outputs: { name: string; looks: { platform: string }[] }[] }) => group.outputs).find((each: { name: string }) => each.name === "apple");
  expect(apple.looks.map((look: { platform: string }) => look.platform)).toEqual(["ios"]);
  expect((await fetch(`${url}api/adaptations`)).status).toBe(200);
});
