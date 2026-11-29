// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `--md-sys-*` still builds: the tokyo-material fixture, built by the new core, writes the same md.sys names as the
// old CLI's css and dtcg outputs for the kit, which the old golden holds. Each value that differs is listed in
// md-sys-differences.json with its reason (docs/material.md gives the reasons).
import { expect, test } from "bun:test";
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build, expected, kits, prepare } from "../../../tests/golden.ts";
import { scratch } from "../../../tests/helpers.ts";
import differences from "./md-sys-differences.json";

const core = join(import.meta.dir, "../../core");
const CSS = "docs/playground/tokyo-material.css";
const TOKENS = "ports/tokens/tokyo-material.tokens.json";

// The new core's project: the fixture, with the core and the addon linked as `bun add` would.
const project = (theme?: (text: string) => string) => {
  const dir = scratch("breacan-md-sys-");
  cpSync(join(import.meta.dir, "fixtures/tokyo-material"), dir, { recursive: true });
  if (theme) writeFileSync(join(dir, "theme.toml"), theme(readFileSync(join(dir, "theme.toml"), "utf8")));
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  symlinkSync(join(import.meta.dir, ".."), join(dir, "node_modules/@breacan/material"));
  const built = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: dir, stderr: "pipe" });
  return { dir, ok: built.exitCode === 0, stderr: built.stderr.toString() };
};

// The old CLI on the kit, held to the old golden before anything is read from it.
const kit = kits.find((each) => each.name === "tokyo-material")!;
const old = (() => {
  const dir = scratch("breacan-md-sys-old-");
  prepare("old", kit, dir);
  const built = build("old", kit, dir);
  return { dir, built };
})();
const fresh = project();

const read = (dir: string, path: string) => readFileSync(join(dir, path), "utf8");
// The declarations of one rule, such as `:root`, by custom property name.
const declarations = (css: string, selector: string) => {
  const at = css.startsWith(`${selector} {`) ? 0 : css.indexOf(`\n${selector} {`) + 1;
  if (at === 0 && !css.startsWith(`${selector} {`)) return new Map<string, string>();
  const start = css.indexOf("{", at) + 1;
  return new Map([...css.slice(start, css.indexOf("\n}", start)).matchAll(/^\s*(--[\w-]+):\s*(.+);$/gm)].map((match) => [match[1]!, match[2]!]));
};
const sysNames = (css: string) => [...css.matchAll(/^\s*(--md-sys-[\w-]+):/gm)].map((match) => match[1]!);
const oldCss = read(old.dir, CSS);
// The new core's value of a name in a mode: the css output's :root, over it the mode's pin, and the md-sys file's
// aliases followed through both.
const newValue = (mode: "night" | "day", name: string) => {
  const scope = new Map([...declarations(read(fresh.dir, CSS), ":root"), ...declarations(read(fresh.dir, "ports/md-sys/md-sys.css"), ":root"),
    ...(mode === "day" ? declarations(read(fresh.dir, CSS), '[data-theme="day"]') : [])]);
  const resolve = (value: string): string => value.replace(/var\((--[\w-]+)\)/g, (_, target) => resolve(scope.get(target) ?? `undefined ${target}`));
  return scope.has(name) ? resolve(scope.get(name)!) : undefined;
};
// The old css writes a colour that differs by mode as light-dark(day, night).
const oldValue = (mode: "night" | "day", value: string) => {
  const pair = value.match(/^light-dark\((.+), (.+)\)$/);
  return pair ? pair[mode === "day" ? 1 : 2] : value;
};

test("the old CLI builds the kit's css and dtcg to the old golden, so the comparison below reads the golden's bytes", () => {
  expect(old.built.css).toEqual(expected("old", "css", "tokyo-material")!);
  expect(old.built.dtcg).toEqual(expected("old", "dtcg", "tokyo-material")!);
});

test("the new core's build of the fixture writes exactly the --md-sys-* names the old css output wrote", () => {
  expect(fresh.stderr).toBe("");
  expect(fresh.ok).toBe(true);
  const names = new Set([...sysNames(read(fresh.dir, CSS)), ...sysNames(read(fresh.dir, "ports/md-sys/md-sys.css"))]);
  expect([...names].sort()).toEqual([...new Set(sysNames(oldCss))].sort());
  expect(names.size).toBe(309);
});

test("every --md-sys-* value agrees with the old css in both modes, except the names md-sys-differences.json lists, each with its reason", () => {
  const root = declarations(oldCss, ":root");
  const differ: Record<string, string[]> = {};
  for (const [name, value] of root) {
    if (!name.startsWith("--md-sys-")) continue;
    for (const mode of ["night", "day"] as const) {
      const was = oldValue(mode, value);
      const now = newValue(mode, name);
      if (was !== now) (differ[name] ??= []).push(`${mode}: ${was} → ${now}`);
    }
  }
  expect(Object.keys(differ).sort()).toEqual(Object.keys(differences).sort());
  expect(new Set(Object.values(differences))).toEqual(new Set(["faces", "kit-derived", "contrast"]));
  // A face differs because the fixture states none, so the name is a font and the value is a family list.
  for (const [name, reason] of Object.entries(differences)) if (reason === "faces") expect(name).toMatch(/^--md-sys-typescale-[a-z-]+-font$/);
  // The same names, the same values: the type scale, shape, motion, state and elevation are Material's own in both.
  const agreed = [...root.keys()].filter((name) => name.startsWith("--md-sys-") && !(name in differ));
  expect(agreed.length).toBe(309 - Object.keys(differences).length);
  for (const group of ["typescale", "shape", "motion", "state", "elevation"]) expect(agreed.filter((name) => name.startsWith(`--md-sys-${group}-`)).length).toBeGreaterThan(0);
});

test("the colours the kit sets agree: its roles reach the same --md-sys-color-* values in both modes", () => {
  for (const name of ["surface", "on-surface", "on-surface-variant", "primary", "error", "outline", "outline-variant", "surface-container-low", "surface-container", "surface-container-high", "surface-container-highest", "inverse-surface", "inverse-on-surface", "inverse-primary", "scrim", "shadow", "surface-tint"]) {
    expect(`--md-sys-color-${name}` in differences).toBe(false);
  }
});

test("the md.sys DTCG file references the core role behind each role-backed name, and its references resolve to the old dtcg output's values outside the faces", () => {
  const oldTokens = JSON.parse(read(old.dir, TOKENS)).md.sys;
  const fileTokens = JSON.parse(read(fresh.dir, "ports/md-sys/md-sys.tokens.json")).md.sys;
  const roles = JSON.parse(read(fresh.dir, TOKENS));
  expect(Object.keys(fileTokens).sort()).toEqual(["elevation", "motion", "shape", "state", "typescale"]);
  const leaves = (node: Record<string, any>, path: string): [string, any][] =>
    "$value" in node ? [[path, node]] : Object.entries(node).filter(([key]) => !key.startsWith("$")).flatMap(([key, child]) => leaves(child, `${path}.${key}`));
  // A reference is a role token's path, or a field of a typography role's value.
  const follow = (value: any): any => {
    if (typeof value !== "string" || !/^\{.+\}$/.test(value)) return value;
    let node: any = roles;
    for (const segment of value.slice(1, -1).split(".")) node = "$value" in node && typeof node.$value === "object" ? node.$value[segment] : node[segment];
    return follow(node !== null && typeof node === "object" && "$value" in node ? node.$value : node);
  };
  const was = new Map(["elevation", "motion", "shape", "state", "typescale"].flatMap((group) => leaves(oldTokens[group], group)));
  const now = new Map(Object.entries(fileTokens).flatMap(([group, node]) => leaves(node as Record<string, any>, group)));
  expect([...now.keys()].sort()).toEqual([...was.keys()].sort());
  for (const [path, token] of now) {
    if (path.endsWith(".font")) { expect(token.$value, path).toMatch(/^\{font\.(body|display)\}$/); continue; }
    expect({ ...token, $value: follow(token.$value) }, path).toEqual(was.get(path));
  }
  // The names a core role carries are references, not copies.
  for (const path of ["shape.corner.small", "shape.corner.full", "elevation.level1", "state.hover.state-layer-opacity", "motion.duration.short4", "typescale.body-large.size", "typescale.body-large.weight"]) {
    expect(now.get(path)!.$value, path).toMatch(/^\{(corner|elevation|state|motion|type)\./);
  }
  expect(now.get("shape.corner.small")!.$value).toBe("{corner.control}");
  expect(now.get("typescale.body-large.size")!.$value).toBe("{type.body.fontSize}");
});

test("a theme that gives a role a different value in a mode, so an md.sys name would differ between modes, fails naming the name and the mode", () => {
  const built = project((text) => text.replace("[modes.day.roles]\n", '[modes.day.roles]\ncorner.control = "12px"\n'));
  expect(built.ok).toBe(false);
  expect(built.stderr).toContain("md.sys.shape.corner.small differs in the mode day");
});
