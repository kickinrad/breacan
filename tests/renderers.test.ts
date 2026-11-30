// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What a command such as studio reads from the core, through the real CLI on a theme on Material with the web,
// Material and Apple renderers: each page's parts table, which finds every part of every component in that page, and
// the theme's facts, its base chain and the problems `breacan check` reports, as data.
import { expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Window } from "happy-dom";
import type { PartsTable } from "breacan";
import { SPEC } from "breacan/components";
import { read, root, scratch } from "./helpers.ts";

const core = join(root, "packages/core");
const RENDERERS = ["web", "material", "apple"];
const CONFIG = `import { defineAddon, defineCommand, defineConfig, defineOutput } from "breacan";
import web from "breacan/web";
import material from "@breacan/material";
import apple from "@breacan/apple";
const probe = defineAddon({ name: "probe", parts: [
  defineOutput({ name: "bad", write: () => [], render: () => ({ html: "<p>x</p>", parts: { button: { root: ".x" } } }) }),
  defineCommand({ name: "pages", summary: "s", run: async ({ render }) => {
    const pages = {};
    for (const name of ${JSON.stringify(RENDERERS)}) pages[name] = await render(name);
    pages.bad = await render("bad").catch((error) => error.message);
    console.log(JSON.stringify(pages));
  } }),
  defineCommand({ name: "facts", summary: "s", run: async ({ theme, problems }) => {
    console.log(JSON.stringify({ bases: (await theme()).bases, problems: await problems() }));
  } }),
] });
export default defineConfig({ addons: [web, material, apple, probe], options: { breacan: { path: "styles/tokens.css" } } });
`;

// Two modes on the material base, a palette and a few roles.
const THEME = `name = "harbour"
base = "material"

[modes]
default = "day"
scheme = "light"

[modes.night]
media = "(prefers-color-scheme: dark)"
scheme = "dark"

[modes.night.palette]
sea = "#6cb6ff"

[modes.night.roles]
color.on-accent.default = "ink"

[palette]
paper = "#f7f9fb"
ink = "#1b2430"
sea = "#0b5cad"

[roles]
color.accent.default = "sea"
color.text.accent = "sea"
color.on-accent.default = "paper"
`;

// A project that ran `bun add` for breacan, material and apple.
const project = () => {
  const dir = scratch("breacan-renderers-");
  writeFileSync(join(dir, "theme.toml"), THEME);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  for (const addon of ["material", "apple"]) symlinkSync(join(root, "packages", addon), join(dir, `node_modules/@breacan/${addon}`));
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const last = (text: string) => JSON.parse(text.trim().split("\n").at(-1)!);

test("each renderer's parts table finds every part of every component in its own page, and a bad table fails naming it", () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const said = breacan(dir, "pages");
  expect(said.stderr).toBe("");
  expect(said.exitCode).toBe(0);
  const { bad, ...pages }: Record<string, { html: string; parts: PartsTable }> = last(said.stdout);
  expect(bad).toBe('the renderer of the output "bad" gives button in its parts table no table of parts, each a list of { selector, host? }');
  for (const name of RENDERERS) {
    const window = new Window();
    window.document.write(pages[name]!.html);
    for (const [component, { parts }] of Object.entries(SPEC.components)) {
      const own = pages[name]!.parts[component];
      expect(Object.keys(own ?? {}), `${name}: ${component}`).toEqual(Object.keys(parts));
      for (const [part, selectors] of Object.entries(own!)) {
        expect(selectors.length, `${name}: ${component}'s ${part}`).toBeGreaterThan(0);
        // A pseudo-element cannot be queried, so its host stands for it.
        for (const { selector, host } of selectors) {
          if (host === undefined) expect(selector, name).not.toContain("::");
          else expect(selector.startsWith(`${host}::`), `${name}: ${selector}`).toBe(true);
          expect(window.document.querySelector(host ?? selector), `${name}: ${component}'s ${part} at ${host ?? selector}`).not.toBeNull();
        }
      }
    }
  }
});

test("the facts call gives the base chain and the problems breacan check prints, as data", () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(last(breacan(dir, "facts").stdout)).toEqual({ bases: ["material", "neutral"], problems: [] });

  // One contrast problem: a pair the theme requires reads below its floor.
  writeFileSync(join(dir, "theme.toml"), `${read(dir, "theme.toml")}\n[[contrast.pairs]]\nfg = "color.text.default"\nbg = "color.surface.default"\nmin = 20\n`);
  const check = breacan(dir, "check");
  expect(check.exitCode).toBe(1);
  const printed = check.stderr.trim().split("\n");
  expect(printed[0]).toBe('breacan: the mode "day" does not hold:');
  const { problems } = last(breacan(dir, "facts").stdout);
  expect(problems).toEqual([{ kind: "contrast", path: "color.text.default", mode: "day", message: expect.stringMatching(/^color\.text\.default \(#[0-9a-f]{6}\) reads [\d.]+:1 on color\.surface\.default/) }]);
  expect(problems.map((each: { message: string }) => each.message)).toEqual(printed.slice(1));
});

test("the facts call names the file that no longer matches the receipt", () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  writeFileSync(join(dir, "styles/tokens.css"), "edited\n");
  const message = breacan(dir, "check").stderr.trim().replace(/^breacan: /, "");
  expect(last(breacan(dir, "facts").stdout).problems).toEqual([{ kind: "receipt", path: "styles/tokens.css", message }]);
});
