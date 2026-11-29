// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The template output on a small project: slots filled from `<mode>-<colour>` palette entries, and the failures.
import { expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { read, scratch } from "../../../tests/helpers";

const packages = resolve(import.meta.dir, "../..");
const THEME = 'name = "acme"\n\n[palette]\nnight-bg = "#101010"\nnight-blue = "#7aa2f7"\nday-bg = "#fafafa"\nday-blue = "#2e7de9"\n';
const CONFIG = (options: string) => `import template from "@breacan/template";\nexport default { addons: [template], options: { "@breacan/template": ${options} } };\n`;

const project = (files: Record<string, string>, options = '{ from: "templates", to: "ports" }', theme = THEME) => {
  const dir = scratch("template-");
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(join(packages, "core"), join(dir, "node_modules/breacan"));
  symlinkSync(join(packages, "template"), join(dir, "node_modules/@breacan/template"));
  writeFileSync(join(dir, "theme.toml"), theme);
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG(options));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(dir, "templates", path, ".."), { recursive: true });
    writeFileSync(join(dir, "templates", path), content);
  }
  return dir;
};
const build = (dir: string) => Bun.spawnSync(["bun", join(packages, "core/bin/breacan.mjs"), "build"], { cwd: dir, stderr: "pipe" });

test("each slot becomes its mode's palette colour, a slot takes an alpha after it, and every other byte stays", () => {
  const dir = project({ "term/acme.json": '{ "background": "{{night.bg}}", "dim": "{{ night.blue }}80", "name": "{{name}}" } {{day.bg}}\n\tkeep #2c2c2c as is\n' });
  const result = build(dir);
  expect(result.stderr.toString()).toBe("");
  expect(read(dir, "ports/term/acme.json")).toBe('{ "background": "#101010", "dim": "#7aa2f780", "name": "acme" } #fafafa\n\tkeep #2c2c2c as is\n');
  expect(Bun.spawnSync(["bun", join(packages, "core/bin/breacan.mjs"), "check"], { cwd: dir }).exitCode).toBe(0);
});

test("a slot the palette lacks fails, naming the template and the slot", () => {
  const result = build(project({ "a.conf": "fg {{night.pink}}\n" }));
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain("template: templates/a.conf has {{night.pink}}, which the theme lacks (slots: <mode>.<palette colour>, name)");
});

test("an empty template folder fails, and so does a missing option", () => {
  expect(build(project({})).stderr.toString()).toContain("template: no files under templates");
  expect(build(project({ "a.conf": "x\n" }, '{ from: "templates" }')).stderr.toString()).toContain("to");
});

test("a theme's own modes fill each mode's slots, and a mode's palette beats a name that spells it", () => {
  const theme = 'name = "acme"\n\n[modes]\ndefault = "night"\nscheme = "dark"\n\n[modes.day]\nmedia = "(prefers-color-scheme: light)"\nscheme = "light"\n\n'
    + '[palette]\nbg = "#101010"\nblue = "#7aa2f7"\nday-blue = "#000000"\n\n[modes.day.palette]\nbg = "#fafafa"\nblue = "#2e7de9"\n';
  const dir = project({ "a.conf": "{{night.bg}} {{night.blue}} {{day.bg}} {{day.blue}} {{name}}\n" }, undefined, theme);
  expect(build(dir).stderr.toString()).toBe("");
  expect(read(dir, "ports/a.conf")).toBe("#101010 #7aa2f7 #fafafa #2e7de9 acme\n");
});
