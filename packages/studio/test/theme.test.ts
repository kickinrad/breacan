// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page, where studio opens, on the fixture, through the real CLI and Chrome: the specimen (foundation, check,
// colour roles, palette, type, corners, spacing, live components and guidance), the check's problems in full, and the
// routes that rebuild and open an output's file.
import { expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import themeView, { attempt, readGuidance } from "../src/views/theme/server.ts";
import { breacan, browser, here, open, project, read, route, setup, studio } from "./harness.ts";

setup();

// The fixture's config with the apple output's dial set, so the page has one to show.
const CONFIG = `import { defineConfig } from "breacan";
import web from "breacan/web";
import material from "@breacan/material";
import apple from "@breacan/apple";
import studio from "@breacan/studio";

export default defineConfig({
  addons: [web, material, apple, studio],
  options: { breacan: { path: "styles/tokens.css" }, "@breacan/apple": { dial: "tinted", keep: "type" } },
});
`;
const onMaterial = (dir: string) => writeFileSync(join(dir, "theme.toml"), read(dir, "theme.toml").replace('name = "harbour"\n', 'name = "harbour"\nbase = "material"\n'));
// What studio shows of a line `breacan check` prints: studio rebuilds, so it does not tell the reader to run the build.
const plain = (line: string) => line.replace(/^breacan: /, "").replace(/[;,]?\s*(?:change the kit's inputs and )?run breacan build(?: to make it, then commit it)?\.?$/, "").trim();

test("the Theme page is a specimen: foundation, check, each mode's colour roles, palette, type, corners, spacing, live components with badges, and guidance", async () => {
  const dir = project(CONFIG);
  onMaterial(dir);
  writeFileSync(join(dir, "notes.md"), "# harbour\n\n## Character\n\nA calm harbour at dawn.\n\n## Rules\n\n- Keep `sea` for actions.\n- Say a fact once.\n");
  const built = breacan(dir, "build");
  expect(built.exitCode, built.out).toBe(0);
  const { url } = await studio(dir);
  const page = await open(url);
  await page.waitForSelector("#theme-colours");
  // Studio opens here, and the page names the foundation, then says the check passes.
  expect(route(page).view).toBe("theme");
  expect(await page.textContent("#theme-sources")).toBe("Foundation: Material 3");
  expect(await page.textContent("#theme-verdict strong")).toBe("Check passes");
  expect(await page.$("#theme-check")).toBeNull();

  // Each mode's colour roles, drawn in that mode: the swatch is the role's value as the build resolved it.
  const tokens = (css: string, mode: string) => {
    const block = mode === "day" ? css.match(/:root \{([^}]*)\}/)![1]! : css.match(new RegExp(`\\[data-theme="${mode}"\\] \\{([^}]*)\\}`))![1]!;
    return Object.fromEntries([...block.matchAll(/--([\w-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]));
  };
  const css = read(dir, "styles/tokens.css");
  for (const mode of ["day", "night"]) {
    const chips = await page.$$eval(`#theme-colours [data-mode="${mode}"] .chip`, (list) => list.map((each) => [each.getAttribute("data-role"), each.querySelector("code")!.textContent]));
    expect(chips.length, mode).toBeGreaterThan(20);
    const values = tokens(css, mode);
    for (const [role, value] of chips) expect([role, value]).toEqual([role, values[role!.replaceAll(".", "-")] ?? value]);
    expect(Object.fromEntries(chips)["color.accent.default"], mode).toBe(mode === "day" ? "#0b5cad" : "#6cb6ff");
  }
  // Who set the roles: the fixture sets a few, and Material 3 gives the rest.
  expect(await page.textContent("#theme-colours .count")).toMatch(/^\d+ yours · \d+ from Material 3$/);
  // A role links to its field on the Roles page.
  expect(await page.getAttribute('#theme-colours [data-mode="night"] [data-role="color.accent.default"] a', "href")).toBe("#view=roles&mode=night");

  // The palette: each colour in both modes, grouped by what it colours, with its source.
  expect(await page.$eval('[data-palette="sea"]', (row) => row.closest("[data-group]")!.getAttribute("data-group"))).toBe("accents");
  expect(await page.$eval('[data-palette="paper"]', (row) => row.closest("[data-group]")!.getAttribute("data-group"))).toBe("on");
  expect(await page.textContent('[data-palette="sea"] small')).toBe("Yours");

  // The type scale in its real faces: each style's sample draws in its family, size and tracking, and the face loads.
  const styles = await page.$$eval("#theme-type li", (list) => list.map((each) => { const sample = each.querySelector<HTMLElement>(".sample")!; const style = getComputedStyle(sample); return [each.getAttribute("data-style"), style.fontFamily, style.fontSize, style.letterSpacing]; }));
  expect(styles.map(([name]) => name)).toEqual(["display", "title", "heading", "body", "label", "caption"]);
  expect(styles.every(([, family]) => /Roboto/.test(family!))).toBe(true);
  expect(await page.evaluate(async () => { await document.fonts.ready; return (await document.fonts.load('16px "Roboto"', "Aa")).length > 0; })).toBe(true);
  expect(await page.$$eval("#theme-corners li", (list) => list.map((each) => each.getAttribute("data-corner")))).toEqual(["control", "container", "overlay", "full"]);
  expect(await page.textContent('#theme-corners [data-corner="control"] code')).toBe("6px");
  expect((await page.$$eval("#theme-spacing li", (list) => list.length))).toBe(9);

  // Live components, drawn by the Material frame since the theme stands on Material 3, each with its source badge.
  const badges = async () => page.$$eval("#theme-live figure", (list) => list.map((each) => [each.querySelector("strong")!.textContent, each.querySelector(".badge")?.textContent, each.querySelector(".badge")?.getAttribute("href")]));
  await page.waitForFunction(() => document.querySelectorAll("#theme-live .badge").length === 3);
  expect(await badges()).toEqual([
    ["button", "From Material 3 · Buttons", "https://m3.material.io/components/buttons/overview"],
    ["switch", "From Material 3 · Switch", "https://m3.material.io/components/switch/overview"],
    ["text-field", "From Material 3 · Text fields", "https://m3.material.io/components/text-fields/overview"],
  ]);
  expect(await page.$$eval("#theme-live iframe", (list) => list.map((each) => each.getAttribute("src")))).toEqual(["/frame/material/", "/frame/material/", "/frame/material/"]);

  // The kit's guidance from notes.md: each section's heading, its paragraphs and lists, and code as code.
  expect(await page.$$eval("#theme-guidance h4", (list) => list.map((each) => each.textContent))).toEqual(["Character", "Rules"]);
  expect(await page.textContent("#theme-guidance .rule:first-of-type p")).toBe("A calm harbour at dawn.");
  expect(await page.$$eval("#theme-guidance li", (list) => list.map((each) => each.textContent))).toEqual(["Keep sea for actions.", "Say a fact once."]);
  expect(await page.textContent("#theme-guidance li code")).toBe("sea");
  await page.close();
}, 60_000);

test("a palette colour opens its editor in the header's mode, says what it reaches, and a refused edit says why there", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme&mode=day`);
  await page.click("#swatch-sea");
  // Night sets its own sea, so a day edit of sea reaches day alone; paper is shared, so it reaches both.
  expect(await page.textContent('[data-palette="sea"] .reach')).toBe("Yours. A change holds in day and colours 5 roles there.");
  await page.click("#swatch-paper");
  expect(await page.$('[data-palette="sea"] .reach')).toBeNull();
  expect(await page.textContent('[data-palette="paper"] .reach')).toStartWith("Yours. A change holds in day and night");
  await page.click("#swatch-sea");
  // A refused edit says why once, in the colour's editor, and the status line only names it.
  await page.fill("#palette-sea-text", "#ffffff");
  await page.press("#palette-sea-text", "Enter");
  await page.waitForSelector("#palette-refusal");
  expect(await page.textContent("#palette-refusal > p")).toStartWith("Not saved: sea = #ffffff. theme.toml is as it was.");
  expect(await page.textContent("#status")).toBe("Not saved: sea. See the colour's editor.");
  // The refusal is day's: night closes the editor, and it is gone on the way back.
  await page.check('input[name="mode"][value="night"]');
  await page.waitForFunction(() => !document.getElementById("palette-refusal"));
  await page.check('input[name="mode"][value="day"]');
  await page.click("#swatch-sea");
  expect(await page.$("#palette-refusal")).toBeNull();
  await page.close();
}, 60_000);

test("a new palette colour added on the Theme page writes its one line of theme.toml and shows in the palette", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const before = read(dir, "theme.toml");
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme&mode=day`);
  await page.waitForSelector("#palette-new-name");
  await page.fill("#palette-new-name", "foam");
  await page.fill("#palette-new-text", "#e0f2f1");
  await page.click('#theme-palette form.add button[type="submit"]');
  await page.waitForSelector("#status:text('Saved foam and rebuilt')");
  expect(read(dir, "theme.toml").replace('foam = "#e0f2f1"\n', "")).toBe(before);
  expect(Bun.TOML.parse(read(dir, "theme.toml")).palette).toMatchObject({ foam: "#e0f2f1" });
  // The new colour shows in the palette, among the colours no role uses, with its source.
  await page.waitForSelector('[data-palette="foam"]');
  expect(await page.$eval('[data-palette="foam"]', (row) => row.closest("[data-group]")!.getAttribute("data-group"))).toBe("unused");
  expect(await page.textContent('[data-palette="foam"] small')).toBe("Yours");
  // theme.toml was replaced whole, with no temporary file left beside it.
  expect(readdirSync(dir).filter((file) => file.endsWith(".tmp"))).toEqual([]);
  // A colour with no name, a name the palette has, or no hex is refused before it is sent, and theme.toml stays.
  const after = read(dir, "theme.toml");
  const add = async (name: string, hex: string, says: string) => {
    await page.fill("#palette-new-name", name);
    await page.fill("#palette-new-text", hex);
    await page.click('#theme-palette form.add button[type="submit"]');
    await page.waitForSelector(`#status.problem:text("${says}")`);
  };
  await add("", "#112233", "A new colour needs a name");
  await add("sea", "#112233", "sea is already a colour; pick it above to change it");
  await add("reef", "", "A new colour needs a hex like #rrggbb");
  expect(read(dir, "theme.toml")).toBe(after);
  // The picker and the field are named for what they set.
  expect([await page.getAttribute("#palette-new", "aria-label"), await page.getAttribute("#palette-new-text", "aria-label")]).toEqual(["New colour", "New hex"]);
  await page.close();
}, 60_000);

test("each spacing sample is as wide as its token and its own height, at 1440 and 390 wide", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const css = read(dir, "styles/tokens.css");
  const { url } = await studio(dir);
  for (const width of [1440, 390]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto(`${url}#view=theme`);
    await page.waitForSelector("#theme-spacing li");
    // A sample is 0.625rem high, its own height, not a row's.
    const high = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.625);
    const samples = await page.$$eval("#theme-spacing li", (list) => list.map((each) => {
      const box = each.querySelector(".space-sample")!.getBoundingClientRect();
      return [each.getAttribute("data-space"), box.width, box.height];
    }));
    expect(samples.length, String(width)).toBe(9);
    for (const [name, wide, tall] of samples) {
      const token = css.match(new RegExp(`--space-${name}: (\\d+(?:\\.\\d+)?)px;`))![1];
      expect([width, name, wide, tall]).toEqual([width, name, Number(token), high]);
    }
    await page.close();
  }
}, 60_000);

test("a source report that fails says why beside the specimen, which still shows its values", async () => {
  // The server: a report that fails gives the specimen a reason of its own, not values with no source.
  const view = themeView({
    context: { root: here, report: () => Promise.reject(new Error("the sea is dry")), theme: async () => ({ kits: [] }), renderers: () => [], parts: () => [] },
    live: { current: () => ({ permutations: [], unbuilt: undefined, foundation: "breacan" }), fresh: async () => [], themeFile: join(here, "theme.toml") },
  } as never);
  const answer = await (await view.route!(new Request("http://127.0.0.1/api/theme"), new URL("http://127.0.0.1/api/theme")))!.json();
  expect(answer.specimen.sourcesError).toBe("the sea is dry");
  expect(answer.specimen.foundationName).toBeUndefined();
  // The page: the reason shows above the colour roles, which still draw.
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route("**/api/theme", async (request) => {
    const response = await request.fetch();
    const body = await response.json();
    body.specimen.sourcesError = "the sea is dry";
    await request.fulfill({ response, json: body });
  });
  await page.goto(`${url}#view=theme`);
  await page.waitForSelector("#theme-sources-error");
  expect(await page.textContent("#theme-sources-error")).toBe("Where each value comes from cannot be read: the sea is dry");
  expect(await page.$("#theme-colours .count")).toBeNull();
  expect(await page.$$eval('#theme-colours [data-mode="day"] .chip', (list) => list.length)).toBeGreaterThan(20);
  await page.close();
}, 60_000);

test("a theme with no notes.md says where its guidance goes, and one on Breacán's foundation draws its live components in the theme as it is", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(url);
  await page.waitForSelector("#theme-guidance");
  expect(await page.textContent("#theme-sources")).toBe("Foundation: Breacán");
  expect(await page.textContent("#theme-guidance p")).toBe("No guidance yet. Write the kit's design rules in notes.md beside theme.toml, and they show here.");
  // The web frame draws the theme as it is, so its sections carry no source and the captions no badge.
  expect(await page.$$eval("#theme-live iframe", (list) => list.map((each) => each.getAttribute("src")))).toEqual(["/frame/web/", "/frame/web/", "/frame/web/"]);
  await page.waitForFunction(() => [...document.querySelectorAll<HTMLIFrameElement>("#theme-live iframe")].every((each) => each.contentDocument?.querySelector("[data-studio-live]")));
  expect(await page.$$eval("#theme-live .badge", (list) => list.length)).toBe(0);
  await page.close();
}, 60_000);

test("when theme.toml stops building, the Theme page says why and keeps the last good specimen", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-colours");
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}\n[roles]\ncolor.nope = "sea"\n`);
  await page.waitForSelector('#check[data-count="build"]');
  await page.waitForSelector("#theme-check pre.build");
  expect(await page.textContent("#theme-check pre.build")).toContain("does not build");
  expect(await page.textContent("#theme-verdict strong")).toBe("Build fails");
  // The specimen still draws, from the last build that worked, and its sources wait for a build without saying the message again.
  await page.waitForSelector("#theme-sources-error");
  expect(await page.textContent("#theme-sources-error")).toBe("Where each value comes from is not read while theme.toml does not build.");
  expect(await page.$$eval('#theme-colours [data-mode="day"] .chip', (list) => list.length)).toBeGreaterThan(20);
  await page.close();
}, 60_000);

test("/file opens only a file inside the project: not a path the receipt names outside it, and not a link that leads out", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  writeFileSync(join(dir, "../secret.txt"), "the secret");
  const outside = join(dir, "../secret.txt");
  // A receipt marked building that lists a sibling file and a link to it, as an edited or foreign receipt could.
  const held = JSON.parse(read(dir, "breacan.receipt.json"));
  symlinkSync(outside, join(dir, "link.txt"));
  held.outputs.push({ path: "../secret.txt", sha256: "0", output: "css" }, { path: "link.txt", sha256: "0", output: "css" });
  held.building = true;
  writeFileSync(join(dir, "breacan.receipt.json"), JSON.stringify(held));
  const { url } = await studio(dir);
  for (const path of ["..%2Fsecret.txt", "../secret.txt", "link.txt"]) {
    const response = await fetch(new URL(`/file/${path}`, url));
    expect([path, response.status, await response.text()]).toEqual([path, 404, "Not found"]);
  }
  // A file inside the project that the receipt lists still opens.
  expect((await fetch(new URL("/file/styles/tokens.css", url))).status).toBe(200);
}, 60_000);

test("a fact that fails with a thrown string keeps the string, so no page reads the failure as an empty answer", async () => {
  expect(await attempt(() => Promise.reject("the sea is dry"))).toEqual({ error: "the sea is dry" });
  expect(await attempt(() => Promise.reject(new Error("the sea is deep")))).toEqual({ error: "the sea is deep" });
});

test("guidance reads notes.md's sections: a paragraph across lines is one, a list keeps its items, and text before the first section is the title's", () => {
  expect(readGuidance("# Kit\n\nAn intro.\n\n## Character\n\nCalm and\nquiet.\n\n- one\n- two\n\nAfter.\n\n## Empty\n")).toEqual([
    { heading: "Character", blocks: [{ kind: "p", text: "Calm and quiet." }, { kind: "ul", items: ["one", "two"] }, { kind: "p", text: "After." }] },
  ]);
});

test("the badge and the Theme page read the check afresh, so a file edited by hand shows without a build", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const before = await (await fetch(new URL("/api/state", url))).json() as { problems: unknown[] };
  expect(before.problems).toEqual([]);
  writeFileSync(join(dir, "styles/tokens.css"), `${read(dir, "styles/tokens.css")}\n`);
  const printed = breacan(dir, "check").out.trim().split("\n").map((line) => line.replace(/^breacan: /, ""));
  const after = await (await fetch(new URL("/api/state", url))).json() as { problems: { message: string }[] };
  expect(after.problems.map((each) => each.message)).toEqual(printed);
  // The page says it without telling the reader to run the build.
  const page = await open(url);
  expect(await page.getAttribute("#check", "data-count")).toBe("1");
  await page.click("#check");
  await page.waitForSelector("#theme-colours");
  expect(await page.$$eval("#theme-check .problems li", (items) => items.map((each) => each.textContent))).toEqual(printed.map(plain));
  await page.close();
}, 60_000);

// A grey for muted text reads below the floor of its role, and the components that read it fail with it.
const FAILING = (dir: string) => read(dir, "theme.toml").replace('corner.control = "6px"', 'corner.control = "6px"\ncolor.text.muted = "mid"').replace('sea = "#0b5cad" # the accent', 'sea = "#0b5cad" # the accent\nmid = "#777777"');

test("studio opens on a theme that misses a contrast floor, and the Theme page groups the pairs, folded, each linked", async () => {
  const dir = project(CONFIG);
  onMaterial(dir);
  writeFileSync(join(dir, "theme.toml"), FAILING(dir));
  const failed = breacan(dir, "check");
  expect(failed.exitCode).toBe(1);
  const raw = failed.out.trim().split("\n").filter((line) => / reads [\d.]+:1 on /.test(line));
  expect(raw.length).toBeGreaterThan(20);
  // No earlier build exists, and studio still starts.
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-check");
  expect(await page.getAttribute("#check", "data-count")).toBe("build");
  // No build has drawn, so the specimen says so rather than drawing nothing.
  expect(await page.textContent("#theme > p.build")).toBe("Not read while theme.toml does not build.");
  // The build's message says it in one line, not as the wall of pairs.
  const message = (await page.textContent("#theme-check pre.build"))!;
  expect(message.split("\n")).toHaveLength(1);
  expect(message).toContain("no build has drawn yet");
  // One folded group for the role, however many places the pair fails in, with the places named.
  expect(await page.$$eval("#theme-check details.contrast", (list) => list.map((each) => [each.getAttribute("data-role"), (each as HTMLDetailsElement).open]))).toEqual([["color.text.muted", false]]);
  const lines = await page.$$eval("#theme-check details.contrast .pairs > li", (items) => items.map((each) => each.textContent!));
  expect(lines.length).toBeLessThan(raw.length / 2);
  expect(lines.filter((line) => line.startsWith("On ")).every((line) => /^On color\.[\w.-]+, needs 4\.5:1: .+\.$/.test(line))).toBe(true);
  // Each place has its own ratio, as the check prints it: apple reads the same colours differently from material.
  const printedRatio = (place: string, surface: string) => {
    const block = failed.out.replaceAll("breacan: ", "").split(/\n(?=the mode )/).find((each) => each.startsWith(`the mode ${place} does not hold:`));
    return block!.match(new RegExp(`^color\\.text\\.muted \\(#\\w+\\) reads ([\\d.]+):1 on color\\.surface\\.${surface} `, "m"))?.[1];
  };
  const surfaceLine = lines.find((line) => line.startsWith("On color.surface.default"))!;
  for (const [place, label] of [['"day"', "day"], ['"day" of the platform material', "day (material)"], ['"day" of the platform apple', "day (apple)"]]) {
    expect(surfaceLine, label).toContain(`${label} ${printedRatio(place!, "default")}:1`);
  }
  expect(new Set(["day", "day (material)", "day (apple)"].map((label) => surfaceLine.match(new RegExp(`${label.replace(/[()]/g, "\\$&")} ([\\d.]+):1`))![1])).size).toBeGreaterThan(1);
  // The role links to the Roles page, and a component part it reaches to the inspector.
  expect(await page.getAttribute("#theme-check summary a", "href")).toBe("#view=roles&mode=day");
  expect(await page.$$eval('#theme-check .pairs a[href*="view=component"]', (links) => links.map((each) => each.getAttribute("href")))).toEqual(expect.arrayContaining(["#view=component&name=text-field&part=placeholder&mode=day"]));
  // The frames say there is no build to show yet, and why.
  await page.goto(`${url}#view=screen&name=sign-in`);
  await page.reload();
  const drawn = await (await (await page.waitForSelector('iframe[data-renderer="web"]'))!.contentFrame())!.waitForSelector("body[data-error]");
  expect(await drawn.textContent()).toContain("No build has drawn yet");
  await page.close();
}, 60_000);

test("Check says a problem once, and a narrow page breaks no name mid-word and scrolls no wider than the screen", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}\n# edited\n`);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-colours");
  // The Check section says the edit once, and nothing tells the reader to run the build.
  expect(await page.$$eval("#theme-check li", (items) => items.map((each) => each.textContent))).toEqual(["theme.toml changed since the last build"]);
  expect(await page.innerText("#theme")).not.toContain("run breacan build");
  await page.setViewportSize({ width: 390, height: 800 });
  // No line breaks inside a name: a break falls at a space, a dot, a slash or a bracket.
  const midword = await page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(document.getElementById("theme")!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
      const range = document.createRange();
      let top: number | undefined;
      for (let at = 0; at < node.data.length; at++) {
        range.setStart(node, at);
        range.setEnd(node, at + 1);
        const rect = range.getClientRects()[0];
        if (!rect || rect.width === 0) continue;
        if (top !== undefined && rect.top > top + 2 && at > 0 && /[A-Za-z0-9-]/.test(node.data[at - 1]!) && /[A-Za-z0-9-]/.test(node.data[at]!)) found.push(node.data.slice(Math.max(0, at - 8), at + 8));
        top = rect.top;
      }
    }
    return found;
  });
  expect(midword).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0);
  await page.close();
}, 60_000);

test("a role links to its field on the Roles page, and Rebuild writes an output edited by hand again", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-colours");
  await page.click('#theme-colours [data-mode="day"] [data-role="color.accent.default"] a');
  await page.waitForSelector("#editor:not([hidden])");
  // The field of the role has the focus, not the top of the page.
  await page.waitForFunction((name) => document.activeElement?.getAttribute("aria-label") === name, "color.accent.default");
  expect(await page.evaluate(() => document.activeElement!.tagName)).toBe("SELECT");
  // A role in a group the page keeps folded: the group opens, and the field has the focus.
  await page.goto(`${url}#view=theme`);
  await page.waitForSelector("#theme-colours");
  expect(await page.evaluate(() => [...document.querySelectorAll("#editor [data-role]")].find((row) => (row as HTMLElement).dataset.role === "color.status.info.muted")?.closest("details")?.open)).toBe(false);
  await page.click('#theme-colours [data-mode="day"] [data-role="color.status.info.muted"] a');
  await page.waitForFunction((name) => document.activeElement?.getAttribute("aria-label") === name, "color.status.info.muted");
  expect(await page.evaluate(() => document.activeElement!.closest("details")!.open)).toBe(true);
  // A hand edit to an output: Check says it once, and Rebuild puts the file back.
  writeFileSync(join(dir, "styles/tokens.css"), `${read(dir, "styles/tokens.css")}\n`);
  await page.goto(`${url}#view=theme`);
  await page.reload();
  await page.waitForSelector("#theme-rebuild");
  expect(await page.$$eval("#theme-check li", (items) => items.map((each) => each.textContent))).toEqual(["styles/tokens.css was edited by hand"]);
  await page.click("#theme-rebuild");
  // The build reloads the page's facts, and the check now passes.
  await page.waitForFunction(() => document.getElementById("theme-verdict")?.textContent?.includes("Check passes"));
  expect(breacan(dir, "check").exitCode).toBe(0);
  await page.waitForSelector('#check[data-count="0"]');
  await page.close();
}, 60_000);

test("a rebuild comes only from the studio page", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const post = (headers: Record<string, string>) => fetch(new URL("/api/rebuild", url), { method: "POST", headers, body: "{}" });
  expect((await post({ "Content-Type": "application/json" })).status).toBe(403);
  expect((await post({ "Content-Type": "application/json", Origin: "http://evil.example" })).status).toBe(403);
  expect((await post({ "Content-Type": "application/json", Origin: url.slice(0, -1) })).status).toBe(200);
});

test("studio opens on a theme.toml that does not parse, or names a base that is missing, and the Theme page says why", async () => {
  for (const [broken, reason] of [["[roles\n", /theme\.toml does not build, and no build has drawn yet: .+/], ['name = "harbour"\nbase = "nowhere"\n', /no build has drawn yet: .*nowhere/]] as const) {
    const dir = project(CONFIG);
    writeFileSync(join(dir, "theme.toml"), broken);
    const { url } = await studio(dir);
    const page = await open(`${url}#view=theme`);
    await page.waitForSelector("#theme-check");
    expect(await page.getAttribute("#check", "data-count")).toBe("build");
    expect(await page.textContent("#theme-check pre.build")).toMatch(reason);
    expect(await page.textContent("#status")).toContain("does not build");
    // With no build to show, the specimen says so rather than drawing empty swatches.
    expect(await page.textContent("#theme > p.build")).toBe("Not read while theme.toml does not build.");
    expect(await page.$("#theme-colours")).toBeNull();
    // Fixed on disk, studio builds it, and the page has facts again.
    writeFileSync(join(dir, "theme.toml"), read(project(CONFIG), "theme.toml"));
    await page.waitForSelector('#check[data-count="0"]', { timeout: 30_000 });
    await page.close();
  }
}, 90_000);

test("before the first build, Check names the missing receipt once", async () => {
  const dir = project(CONFIG);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-colours");
  expect(await page.$$eval("#theme-check li", (items) => items.map((each) => each.textContent))).toEqual(["breacan.receipt.json is missing"]);
  await page.close();
}, 60_000);

test("a failure in night only links its summary to night's Roles page", async () => {
  const dir = project(CONFIG);
  // Dark grey muted text on night's dark surfaces misses its floor in night alone.
  const theme = read(dir, "theme.toml").replace('[modes.night.roles]', '[modes.night.roles]\ncolor.text.muted = "dim"').replace('[modes.night.palette]', '[modes.night.palette]\ndim = "#333333"');
  writeFileSync(join(dir, "theme.toml"), theme);
  expect(breacan(dir, "check").out).not.toContain('the mode "day"');
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme`);
  await page.waitForSelector("#theme-check details.contrast");
  expect(await page.getAttribute("#theme-check summary a", "href")).toBe("#view=roles&mode=night");
  await page.close();
}, 60_000);

test("/file never holds a request open on a pipe the receipt lists, and refuses it", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  rmSync(join(dir, "styles/tokens.css"));
  expect(Bun.spawnSync(["mkfifo", join(dir, "styles/tokens.css")]).exitCode).toBe(0);
  const { url } = await studio(dir);
  expect((await fetch(new URL("/file/styles/tokens.css", url), { signal: AbortSignal.timeout(10_000) })).status).toBe(404);
}, 60_000);

test("every read of the state is the check as it stands: a tree that changes under it is never answered from an earlier read", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const state = async () => ((await (await fetch(new URL("/api/state", url))).json()) as { problems: { message: string }[] }).problems.map((each) => each.message);
  const printed = () => breacan(dir, "check").out.trim().split("\n").map((line) => line.replace(/^breacan: /, "")).filter((line) => line && !line.endsWith("does not hold:"));
  expect(await state()).toEqual([]);
  // A file edited by hand, then put back: each read agrees with the check at that moment.
  const before = read(dir, "styles/tokens.css");
  writeFileSync(join(dir, "styles/tokens.css"), `${before}\n`);
  expect(await state()).toEqual(printed());
  expect((await state()).length).toBe(1);
  writeFileSync(join(dir, "styles/tokens.css"), before);
  expect(await state()).toEqual([]);
  // The theme names a kit that is not there, then it is, then it breaks a contrast floor: the read has every problem each time.
  writeFileSync(join(dir, "theme.toml"), read(dir, "theme.toml").replace('name = "harbour"\n', 'name = "harbour"\nbase = "./kit/theme.toml"\n'));
  // Studio rebuilds when theme.toml changes: wait until it has tried and failed, so it does not build the kit that comes next.
  for (let waited = 0; ((await (await fetch(new URL("/api/state", url))).json()) as { problem?: string }).problem === undefined; waited++) { expect(waited).toBeLessThan(100); await Bun.sleep(100); }
  const missing = await state();
  expect(missing).toEqual(printed());
  mkdirSync(join(dir, "kit"), { recursive: true });
  writeFileSync(join(dir, "kit/theme.toml"), 'name = "kit"\n');
  const withKit = await state();
  expect(withKit).toEqual(printed());
  expect(withKit).not.toEqual(missing);
  writeFileSync(join(dir, "kit/theme.toml"), 'name = "kit"\n\n[palette]\ngrey = "#777777"\n\n[roles]\ncolor.text.muted = "grey"\n');
  const broken = printed();
  expect(broken.length).toBeGreaterThan(withKit.length + 10);
  expect(await state()).toEqual(broken);
}, 60_000);

test("a kit created where theme.toml names one changes what studio reports, with theme.toml untouched", async () => {
  const dir = project(CONFIG);
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml").replace('name = "harbour"\n', 'name = "harbour"\nbase = "./kit/theme.toml"\n')}`);
  const { url } = await studio(dir);
  const state = async () => (await (await fetch(new URL("/api/state", url))).json()) as { problems: { kind: string; message: string }[] };
  const missing = await state();
  expect(missing.problems).toHaveLength(1);
  expect(missing.problems[0]!.message).toContain("kit");
  // The kit appears. The same read now finds the theme, and says what `breacan check` says.
  mkdirSync(join(dir, "kit"), { recursive: true });
  writeFileSync(join(dir, "kit/theme.toml"), 'name = "kit"\n');
  const printed = breacan(dir, "check").out.trim().split("\n").map((line) => line.replace(/^breacan: /, ""));
  expect(printed.join("\n")).not.toBe(missing.problems[0]!.message);
  expect((await state()).problems.map((each) => each.message)).toEqual(printed);
}, 60_000);

test("the badge counts what breacan check prints after the config is edited, not what the config said at start", async () => {
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const state = async () => (await (await fetch(new URL("/api/state", url))).json()) as { problems: { message: string }[] };
  expect((await state()).problems).toEqual([]);
  // The css output moves: the tree no longer matches, and the check says so, in a process that read the old config.
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG.replace('path: "styles/tokens.css"', 'path: "styles/other.css"'));
  const printed = breacan(dir, "check").out.trim().split("\n").map((line) => line.replace(/^breacan: /, ""));
  expect(printed.length).toBeGreaterThan(1);
  expect((await state()).problems.map((each) => each.message)).toEqual(printed);
  const page = await open(`${url}#view=theme`);
  expect(await page.getAttribute("#check", "data-count")).toBe(String(printed.length));
  // A config that does not load is what the check reports, and a fixed one clears it.
  writeFileSync(join(dir, "breacan.config.ts"), "export default {;");
  const broken = breacan(dir, "check");
  expect((await state()).problems.map((each) => each.message)).toEqual(broken.out.trim().split("\n").map((line) => line.replace(/^breacan: /, "")));
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG);
  expect((await state()).problems).toEqual([]);
  await page.close();
}, 60_000);

test("a missing font package is carried in /api/theme and answered by the font routes, and the page shows it", async () => {
  // The server, with no @fontsource package to find: the route says which, and so do /fonts.css and a font file.
  const none = mkdtempSync(join(tmpdir(), "studio-theme-fonts-"));
  const tokens = [{ path: "type.body", type: "typography", value: { fontFamily: ["Inter", "sans-serif"] } }];
  const view = themeView({
    context: { root: here, report: async () => ({ ok: true, problems: [] }), theme: async () => ({ kits: [] }), renderers: () => [], parts: () => [] },
    live: { current: () => ({ permutations: [{ tokens }], unbuilt: undefined, foundation: "breacan" }), fresh: async () => [], themeFile: join(here, "theme.toml") },
  } as never, { from: none, also: none });
  const get = async (path: string) => (await view.route!(new Request(`http://127.0.0.1${path}`), new URL(`http://127.0.0.1${path}`)))!;
  try {
    expect((await (await get("/api/theme")).json()).fonts.error).toContain("@fontsource-variable/inter is not installed");
    for (const path of ["/fonts.css", "/fonts/inter-latin-wght-normal.woff2"]) {
      const answer = await get(path);
      expect(answer.status).toBe(500);
      expect(await answer.text()).toContain("@fontsource-variable/inter is not installed");
    }
  } finally { rmSync(none, { recursive: true, force: true }); }
  // The page: the error shows in its own Fonts section.
  const dir = project(CONFIG);
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.route("**/api/theme", async (request) => {
    const response = await request.fetch();
    const body = await response.json();
    body.fonts = { error: "fonts: @fontsource-variable/inter is not installed, and the Theme page names its faces" };
    await request.fulfill({ response, json: body });
  });
  await page.goto(`${url}#view=theme`);
  await page.waitForSelector("#theme-fonts");
  expect(await page.textContent("#theme-fonts .build")).toContain("@fontsource-variable/inter is not installed");
  await page.close();
}, 60_000);
