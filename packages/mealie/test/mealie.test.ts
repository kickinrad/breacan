// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The mealie output on a small project: the env file and the overlay, from `<mode>-<colour>` palette entries.
import { expect, test } from "bun:test";
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { read, scratch } from "../../../tests/helpers";

const packages = resolve(import.meta.dir, "../..");
const colours = { crust: "#141414", mantle: "#1f1f1f", base: "#292929", s0: "#333333", s1: "#3d3d3d", text: "#ffffff", sub: "#d6d6d6", blue: "#7aa2f7", teal: "#73daca", green: "#9ece6a", red: "#f79178" };
const palette = (mode: string, without?: string) => Object.entries(colours).filter(([key]) => `${mode}-${key}` !== without).map(([key, hex]) => `${mode}-${key} = "${hex}"`).join("\n");
const options = `{ path: "ports/acme", primary: "blue", accent: "teal", secondary: "teal", success: "green", info: "teal", warning: "green", error: "red", stars: "teal",
  surface: "crust", "surface-container-low": "mantle", "surface-container": "base", "surface-container-high": "s0", "surface-container-highest": "s1", "on-surface": "text", "on-surface-variant": "sub" }`;

const project = (theme: string, given = options) => {
  const dir = scratch("mealie-");
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(join(packages, "core"), join(dir, "node_modules/breacan"));
  symlinkSync(join(packages, "mealie"), join(dir, "node_modules/@breacan/mealie"));
  writeFileSync(join(dir, "theme.toml"), `name = "acme"\n\n[palette]\n${theme}\n`);
  writeFileSync(join(dir, "breacan.config.ts"), `import mealie from "@breacan/mealie";\nexport default { addons: [mealie], options: { "@breacan/mealie": ${given} } };\n`);
  return dir;
};
const build = (dir: string) => Bun.spawnSync(["bun", join(packages, "core/bin/breacan.mjs"), "build"], { cwd: dir, stderr: "pipe" });

const modes = (night: string, day: string) => `${night}\n\n[modes]\ndefault = "night"\nscheme = "dark"\n\n[modes.day]\nmedia = "(prefers-color-scheme: light)"\nscheme = "light"\n\n[modes.day.palette]\n${day}`;
const unprefixed = (entries: string, mode: string) => entries.replaceAll(`${mode}-`, "");

test("it writes the env file and the overlay, each slot filled from its mode's palette", () => {
  const dir = project(`${palette("night")}\n${palette("day")}`);
  expect(build(dir).stderr.toString()).toBe("");
  const env = read(dir, "ports/acme.env");
  expect(env).toContain("THEME_DARK_PRIMARY=#7aa2f7");
  expect(env).toContain("# LIGHT: acme Day");
  expect(read(dir, "ports/acme.css")).toContain("html .v-theme--dark {");
});

test("an overlay slot left unset takes the slot's own colour", () => {
  const dir = project(`${palette("night")}\n${palette("day")}`, options.replace("}", ', "overlay-primary": "green" }'));
  expect(build(dir).stderr.toString()).toBe("");
  expect(read(dir, "ports/acme.css")).toContain("--v-theme-primary: 158,206,106;");
});

test("a mode that lacks a named colour fails, naming the palette entry", () => {
  const result = build(project(`${palette("night")}\n${palette("day", "day-green")}`));
  expect(result.exitCode).toBe(1);
  expect(result.stderr.toString()).toContain('the mode day has no palette colour "green"');
});

test("an empty or equal dark and light mode fails, naming the option", () => {
  const theme = `${palette("night")}\n${palette("day")}`;
  expect(build(project(theme, options.replace("}", ', dark: "" }'))).stderr.toString()).toContain("mealie: dark must be a mode name");
  expect(build(project(theme, options.replace("}", ', light: "night" }'))).stderr.toString()).toContain("mealie: dark and light must name different modes");
});

test("a theme's own modes fill the same files as palette names that spell the modes", () => {
  const spelled = project(`${palette("night")}\n${palette("day")}`);
  const own = project(modes(unprefixed(palette("night"), "night"), unprefixed(palette("day"), "day")));
  for (const dir of [spelled, own]) expect(build(dir).stderr.toString()).toBe("");
  for (const file of ["ports/acme.env", "ports/acme.css"]) expect(read(own, file)).toBe(read(spelled, file));
});
