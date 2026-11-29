// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The obsidian output on a small project: one snippet per mode from `<mode>-<colour>` palette entries.
import { expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { read, scratch } from "../../../tests/helpers";

const packages = resolve(import.meta.dir, "../..");
const colours = { surface: "#111111", low: "#161616", high: "#222222", highest: "#2a2a2a", text: "#eeeeee", variant: "#cccccc", muted: "#999999", comment: "#777777", blue: "#7aa2f7", teal: "#73daca", purple: "#bb9af7", red: "#f79178" };
const palette = (mode: string, without?: string) => Object.entries(colours).filter(([key]) => `${mode}-${key}` !== without).map(([key, hex]) => `${mode}-${key} = "${hex}"`).join("\n");
const options = `{ path: "ports/acme", font: "monospace", "surface-container": "surface", "surface-container-low": "low", "surface-container-high": "high", "surface-container-highest": "highest",
  "on-surface": "text", "on-surface-variant": "variant", "on-surface-muted": "muted", comment: "comment", primary: "blue", secondary: "teal", tertiary: "purple", error: "red" }`;

const project = (theme: string) => {
  const dir = scratch("obsidian-");
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(join(packages, "core"), join(dir, "node_modules/breacan"));
  symlinkSync(join(packages, "obsidian"), join(dir, "node_modules/@breacan/obsidian"));
  writeFileSync(join(dir, "theme.toml"), `name = "acme"\n\n[palette]\n${theme}\n`);
  writeFileSync(join(dir, "breacan.config.ts"), `import obsidian from "@breacan/obsidian";\nexport default { addons: [obsidian], options: { "@breacan/obsidian": ${options} } };\n`);
  return dir;
};
const build = (dir: string) => Bun.spawnSync(["bun", join(packages, "core/bin/breacan.mjs"), "build"], { cwd: dir, stderr: "pipe" });

const modes = (night: string, day: string) => `${night}\n\n[modes]\ndefault = "night"\nscheme = "dark"\n\n[modes.day]\nmedia = "(prefers-color-scheme: light)"\nscheme = "light"\n\n[modes.day.palette]\n${day}`;
const unprefixed = (entries: string, mode: string) => entries.replaceAll(`${mode}-`, "");

test("it writes a snippet per mode, with the mode's colours and the hues the project did not name left out", () => {
  const dir = project(`${palette("night")}\n${palette("day")}`);
  expect(build(dir).stderr.toString()).toBe("");
  const night = read(dir, "ports/acme-night.css");
  expect(night).toContain("body.theme-dark {");
  expect(night).toContain("--bg1: #111111;");
  expect(night).toContain("--color-blue: #7aa2f7;");
  expect(night).not.toContain("--color-green");
  expect(read(dir, "ports/acme-day.css")).toContain("body.theme-light {");
});

test("a mode that lacks a named colour fails, naming the palette entry", () => {
  const result = build(project(`${palette("night")}\n${palette("day", "day-teal")}`));
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain('the mode day has no palette colour "teal"');
});

test("an empty or equal dark and light mode fails, naming the option", () => {
  const theme = `${palette("night")}\n${palette("day")}`;
  const given = (extra: string) => { const dir = project(theme); writeFileSync(join(dir, "breacan.config.ts"), `import obsidian from "@breacan/obsidian";\nexport default { addons: [obsidian], options: { "@breacan/obsidian": ${options.replace("}", `, ${extra} }`)} } };\n`); return build(dir); };
  expect(given('dark: ""').stderr.toString()).toContain("obsidian: dark must be a mode name");
  expect(given('light: "night"').stderr.toString()).toContain("obsidian: dark and light must name different modes");
});

test("a theme's own modes fill the same files as palette names that spell the modes", () => {
  const spelled = project(`${palette("night")}\n${palette("day")}`);
  const own = project(modes(unprefixed(palette("night"), "night"), unprefixed(palette("day"), "day")));
  for (const dir of [spelled, own]) expect(build(dir).stderr.toString()).toBe("");
  for (const file of ["ports/acme-night.css", "ports/acme-day.css"]) expect(read(own, file)).toBe(read(spelled, file));
});
