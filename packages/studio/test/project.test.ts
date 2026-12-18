// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Project place and Review, on a project with its own addon, through the real CLI and Chrome: the addon's screen
// and panel under Project, its check in Review beside a failing contrast pair, its action that asks before it runs, and
// a pair that a person fixes or approves with a reason, which `breacan check` then accepts.
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { breacan, open, project, read, setup, studio } from "./harness.ts";

setup();

const CONFIG = `import { defineConfig } from "breacan";
import web from "breacan/web";
import studio from "@breacan/studio";
import app from "./design/addon.ts";

export default defineConfig({
  addons: [web, studio, app],
  options: { web: { path: "styles" } },
});
`;
// The project's own addon: a screen, a panel, a check on brand.toml and an action that says what it did.
const ADDON = `import { writeFileSync } from "node:fs";
import { defineAddon, defineOutput } from "breacan";

const accentOf = (tokens) => tokens.find((token) => token.path === "color.accent.default").value.hex;

export default defineAddon({
  name: "app",
  own: true,
  parts: [
    defineOutput({
      name: "app-brand",
      write: () => [],
      screen: { title: "Home", page: ({ mode }) => ({ html: "<!doctype html><title>Home</title><h1>The home screen in " + mode.name + "</h1>" }) },
      panel: { title: "Brand", page: ({ theme }) => ({ html: "<!doctype html><title>Brand</title><p>Brand of " + theme.name + "</p>" }) },
      checks: [{
        name: "brand",
        run: async ({ permutations, read }) => {
          const accent = accentOf(permutations[0].tokens);
          const brand = Bun.TOML.parse(await read("brand.toml"));
          return ["accent"].filter((key) => brand[key] !== accent).map((key) => ({
            message: "brand.toml " + key + " is " + brand[key] + ", not the theme's accent " + accent,
            file: "brand.toml",
            at: key,
            fix: { file: "brand.toml", key, value: accent },
            approve: { file: "brand.toml", key: "approvals." + key, record: { was: brand[key] } },
          }));
        },
      }, {
        name: "named",
        run: async ({ read }) => (Bun.TOML.parse(await read("brand.toml")).name ? [] : [{ message: "brand.toml has no name", file: "brand.toml" }]),
      }],
      actions: [{
        name: "push-brand",
        summary: "Write the theme's accent to pushed.txt, as a design tool push would.",
        run: () => { writeFileSync("pushed.txt", "pushed\\n"); return "Pushed the brand colour."; },
      }],
    }),
  ],
});
`;
const REASON = "the marketing site keeps its older red until the relaunch";

// The fixture with the app's addon and brand file; `pair` adds an inverse text that fails its floor.
export const own = (pair = false) => {
  const dir = project(CONFIG);
  mkdirSync(join(dir, "design"));
  writeFileSync(join(dir, "design/addon.ts"), ADDON);
  writeFileSync(join(dir, "brand.toml"), 'accent = "#c0392b"\nname = "app"\n');
  if (pair) {
    const theme = read(dir, "theme.toml").replace('corner.control = "6px"', 'corner.control = "6px"\ncolor.surface.inverse = "clay"\ncolor.text.inverse = "sand"').replace('sea = "#0b5cad" # the accent', 'sea = "#0b5cad" # the accent\nsand = "#f4cfae"\nclay = "#c9a68a"');
    writeFileSync(join(dir, "theme.toml"), theme);
  }
  return dir;
};
const problems = (page: Page) => page.$$eval("#review .problem", (items) => items.map((each) => [each.getAttribute("data-kind"), each.getAttribute("data-id")]));

test("a project's own addon shows its screen in Preview, its panel under Project, and its action asks before it runs", async () => {
  const dir = own();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { url } = await studio(dir);
  const page = await open(url);
  // App screens live in Screens on the far-left navigator, while Project lists panels and actions.
  await page.click('#navigator a.place[data-place="screens"]');
  await page.waitForSelector('#library-panel a[data-view="app"][data-name="app-brand"]');
  await page.click('#library-panel a[data-view="app"][data-name="app-brand"]');
  const screenHas = (text: string) => page.waitForFunction((want) => {
    const doc = document.querySelector<HTMLIFrameElement>('iframe[data-renderer="screen.app-brand"]')?.contentDocument;
    return doc?.readyState === "complete" && doc.body?.textContent?.includes(want);
  }, text);
  await screenHas("The home screen in day");
  // The screen draws in the mode the header shows.
  await page.check("#mode-night");
  await screenHas("The home screen in night");
  // The Project place lists the addon's panel and actions, without duplicating the screen.
  await page.click('#navigator a.place[data-place="project"]');
  await page.waitForSelector("#project-frame:not([hidden])");
  expect(await page.$$eval('#navigator li[data-place="project"] a:not(.place)', (links) => links.map((each) => each.textContent))).toEqual(["Brand", "Actions"]);
  const frame = async () => (await (await page.$("#project-iframe"))!.contentFrame())!;
  await (await frame()).waitForFunction(() => document.body.textContent?.includes("Brand of harbour"));
  // Actions: cancelling the question runs nothing; answering yes runs it and shows what it returned.
  await page.click('#navigator a[data-view="project-actions"]');
  await page.click('button[data-action="push-brand"]');
  expect(await page.textContent("dialog.ask p")).toBe("Write the theme's accent to pushed.txt, as a design tool push would.");
  await page.click('dialog.ask button[value="no"]');
  expect(existsSync(join(dir, "pushed.txt"))).toBe(false);
  await page.click('button[data-action="push-brand"]');
  await page.click('dialog.ask button[value="yes"]');
  await page.waitForFunction(() => document.querySelector('#actions li[data-name="push-brand"] .answer')?.textContent === "Pushed the brand colour.");
  expect(existsSync(join(dir, "pushed.txt"))).toBe(true);
  await page.close();
});

test("an action runs only with a fresh token its question issued, and the token is spent by one run", async () => {
  const dir = own();
  breacan(dir, "build");
  const { url } = await studio(dir);
  const send = (path: string, body: unknown, origin = url.slice(0, -1)) => fetch(`${url}api/${path}`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const ran = () => existsSync(join(dir, "pushed.txt"));
  // No token, a made-up token, and the question's own text all run nothing.
  for (const body of [{ name: "push-brand" }, { name: "push-brand", token: "nope" }, { name: "push-brand", asked: "Write the theme's accent to pushed.txt, as a design tool push would." }]) {
    expect((await send("act", body)).status).toBe(400);
  }
  expect(ran()).toBe(false);
  // A token for the question runs it once; the same request again, replayed, runs nothing.
  const { token } = await (await send("ask", { name: "push-brand" })).json() as { token: string };
  expect(await (await send("act", { name: "push-brand", token })).json()).toEqual({ ran: true, result: "Pushed the brand colour." });
  expect(ran()).toBe(true);
  rmSync(join(dir, "pushed.txt"));
  expect((await send("act", { name: "push-brand", token })).status).toBe(400);
  expect(ran()).toBe(false);
  // A token spent on a wrong action, or asked for another, runs nothing, and an unknown action cannot be asked.
  expect((await send("ask", { name: "pull" })).status).toBe(400);
  const again = await (await send("ask", { name: "push-brand" })).json() as { token: string };
  expect((await send("act", { name: "pull", token: again.token })).status).toBe(400);
  expect((await send("act", { name: "push-brand", token: again.token })).status).toBe(400);
  expect(ran()).toBe(false);
  // Only the studio page asks or runs.
  expect((await send("ask", { name: "push-brand" }, "http://evil.example")).status).toBe(403);
});

test("Review lists a failing pair with its ways out, a person fixes it, and the addon's check then shows beside it and is fixed too", async () => {
  const dir = own(true);
  expect(breacan(dir, "check").exitCode).toBe(1);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme&review=open`);
  await page.waitForSelector("#review .problem");
  // The pair has all three ways out; the addon's check runs once the theme holds.
  expect((await problems(page)).every(([kind]) => kind === "contrast")).toBe(true);
  expect(await page.$$eval('#review .problem[data-kind="contrast"]:first-child [data-way]', (ways) => ways.map((each) => each.getAttribute("data-way")))).toEqual(["fix", "edit", "approve"]);
  const before = read(dir, "theme.toml");
  await page.click('#review .problem[data-kind="contrast"] [data-way="fix"] button');
  await page.waitForSelector('#review .problem[data-kind="app/brand"]');
  expect(read(dir, "theme.toml")).not.toBe(before);
  // The addon's kind reads as its check and its addon, and its problem takes the fix its check names.
  expect(await page.textContent('#review .problem[data-kind="app/brand"] .chip')).toBe("Brand · app");
  await page.click('#review .problem[data-kind="app/brand"] [data-way="fix"] button');
  await page.waitForFunction(() => !document.querySelector("#review .problem"));
  expect(read(dir, "brand.toml")).toContain('accent = "#0b5cad"');
  expect(breacan(dir, "check").exitCode).toBe(0);
  expect(await page.textContent("#review .none")).toBe("Nothing to review.");
  await page.close();
});

test("a person approves a pair with a reason, and a pair recorded with no reason shows as pending", async () => {
  const dir = own(true);
  writeFileSync(join(dir, "brand.toml"), `accent = "#0b5cad"\nname = "app"\n`);
  // An exception recorded with no reason approves nothing, and Review says it waits.
  const theme = read(dir, "theme.toml");
  writeFileSync(join(dir, "theme.toml"), `${theme}\n[contrast.exceptions.inverse]\nfg = "color.text.inverse"\nbg = "color.surface.inverse"\nmin = 1\n`);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme&review=open`);
  await page.waitForSelector('#review .problem .chip.pending');
  expect(await page.$$eval("#review .chip.pending", (chips) => chips.map((each) => each.textContent))).toContain("Pending");
  // The pending exception is said in plain words, with the pair named as roles and no theme.toml section name.
  const said = await page.$$eval("#review .problem .message", (items) => items.map((each) => each.textContent!));
  expect(said[0]).toContain("color.text.inverse");
  expect(said[0]).toContain("approval pending: add a reason for the inverse exception, which lowers nothing until a person gives one");
  expect(said.join(" ")).not.toMatch(/\[|theme\.toml/);
  // An approval needs a reason: the form will not send an empty one, and nothing is written.
  await page.click('#review .problem [data-way="approve"] button');
  expect(await page.$$eval('#review .problem [data-way="approve"] input:invalid', (inputs) => inputs.length)).toBeGreaterThan(0);
  expect(read(dir, "theme.toml")).not.toContain(REASON);
  // With a reason, it is recorded, the check passes and Review is empty.
  await page.fill('#review .problem [data-way="approve"] input', REASON);
  await page.click('#review .problem [data-way="approve"] button');
  await page.waitForFunction(() => !document.querySelector("#review .problem"));
  expect(read(dir, "theme.toml")).toContain(REASON);
  expect(breacan(dir, "check").exitCode).toBe(0);
  await page.close();
});

test("a way out a problem lacks shows disabled with its reason, and the others stay on", async () => {
  const dir = own();
  writeFileSync(join(dir, "brand.toml"), 'accent = "#0b5cad"\n');
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme&review=open`);
  await page.waitForSelector('#review .problem[data-kind="app/named"]');
  const way = (name: string) => `#review .problem[data-kind="app/named"] [data-way="${name}"]`;
  expect(await page.$$eval('#review .problem[data-kind="app/named"] [data-way]', (ways) => ways.map((each) => each.getAttribute("data-way")))).toEqual(["fix", "edit", "approve"]);
  expect(await page.isDisabled(`${way("fix")} button`)).toBe(true);
  expect(await page.textContent(`${way("fix")} .hint`)).toBe("No automatic fix");
  expect(await page.isDisabled(`${way("approve")} button`)).toBe(true);
  expect(await page.isDisabled(`${way("approve")} input`)).toBe(true);
  expect(await page.textContent(`${way("approve")} .hint`)).toBe("This check can't be approved");
  expect(await page.textContent(way("edit"))).toBe("Edit brand.toml");
  await page.close();
});

test("a build that fails on a malformed exception shows its message in Review with no section name, and the review route refuses a value that is not text", async () => {
  const dir = own();
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}\n[contrast.exceptions.bad]\nfg = "palette.sea"\nbg = "color.surface.default"\nmin = 3\nwhy = "a test"\n`);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme&review=open`);
  await page.waitForSelector('#review .problem[data-kind="build"]');
  const text = (await page.textContent("#review"))!;
  expect(text).toContain("the bad exception fg palette.sea is not a role the build holds to a ratio");
  expect(text).not.toContain("[");
  const send = (body: unknown) => fetch(`${url}api/review`, { method: "POST", headers: { Origin: url.slice(0, -1), "Content-Type": "application/json" }, body: JSON.stringify(body) });
  for (const [body, said] of [[{ approve: 7, reason: "x" }, "approve must be text, not 7"], [{ fix: ["a"] }, 'fix must be text, not ["a"]'], [{ approve: "a", reason: { x: 1 } }, 'reason must be text, not {"x":1}'], [null, "a review is"]] as const) {
    const answer = await send(body);
    expect(answer.status).toBe(400);
    expect(((await answer.json()) as { error: string }).error).toContain(said);
  }
  await page.close();
});

test("on a theme that has not built, Review's Edit on a failing pair opens its role's field in Tokens, and a valid value saves", async () => {
  const dir = own(true);
  const { url } = await studio(dir);
  const page = await open(`${url}#view=theme&review=open`);
  await page.waitForSelector('#review .problem[data-kind="contrast"] [data-way="edit"] a');
  await page.click('#review .problem[data-kind="contrast"] [data-way="edit"] a');
  await page.waitForSelector("#values:not([hidden]) #role-color-text-inverse");
  expect(await page.textContent('#values [role="alert"]')).toBe("The theme has not built yet, so there are no values to show.");
  await page.selectOption("#role-color-text-inverse", "#");
  await page.fill("#role-color-text-inverse-hex-text", "#1b2430");
  await page.press("#role-color-text-inverse-hex-text", "Enter");
  await page.waitForSelector("#status:text('Saved color.text.inverse and rebuilt')");
  expect(read(dir, "theme.toml")).toContain('color.text.inverse = "#1b2430"');
  await page.close();
});
