// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `--md-sys-*` still builds: the tokyo-material fixture, built by the new core, writes the same md.sys names as the
// 0.33 binary's css and dtcg outputs for the kit, kept in fixtures/0.33 and held to the frozen golden. Each value that differs is listed in
// md-sys-differences.json with its reason (docs/material.md gives the reasons).
import { expect, test } from "bun:test";
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { readGolden } from "../../../tests/golden.ts";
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

// The 0.33 binary's build of the kit, kept as files; the first test holds them to the frozen golden.
const old = join(import.meta.dir, "fixtures/0.33");
const sha = (path: string) => createHash("sha256").update(readFileSync(join(old, path))).digest("hex");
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
const oldCss = readFileSync(join(old, "tokyo-material.css"), "utf8");
// The new core's value of a name in a mode: the Web output's stylesheet's :root, over it the mode's pin, and the md-sys file's
// aliases followed through both.
const newValue = (mode: "night" | "day", name: string) => {
  const scope = new Map([...declarations(read(fresh.dir, CSS), ":root"), ...declarations(read(fresh.dir, "docs/playground/md-sys.css"), ":root"),
    ...(mode === "day" ? declarations(read(fresh.dir, CSS), '[data-theme="day"]') : [])]);
  const resolve = (value: string): string => value.replace(/var\((--[\w-]+)\)/g, (_, target) => resolve(scope.get(target) ?? `undefined ${target}`));
  return scope.has(name) ? resolve(scope.get(name)!) : undefined;
};
// The old css writes a colour that differs by mode as light-dark(day, night).
const oldValue = (mode: "night" | "day", value: string) => {
  const pair = value.match(/^light-dark\((.+), (.+)\)$/);
  return pair ? pair[mode === "day" ? 1 : 2] : value;
};

test("the kept 0.33 files are the frozen golden's bytes, so the comparison below reads the golden's bytes", () => {
  expect(sha("tokyo-material.css")).toBe(readGolden("old", "css")["tokyo-material"][CSS]);
  expect(sha("tokyo-material.tokens.json")).toBe(readGolden("old", "dtcg")["tokyo-material"][TOKENS]);
});

test("the new core's build of the fixture writes exactly the --md-sys-* names the old css output wrote", () => {
  expect(fresh.stderr).toBe("");
  expect(fresh.ok).toBe(true);
  const names = new Set([...sysNames(read(fresh.dir, CSS)), ...sysNames(read(fresh.dir, "docs/playground/md-sys.css"))]);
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
  // Web's blend keeps the kit's colour (branded), so md-sys.css harmonizes nothing (docs/blend.md).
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

// Every reference in a DTCG 2025.10 document is valid: a curly reference names a whole token of the document (§7.1), and
// a `$ref` is a JSON Pointer to a path that exists in it.
const references = (doc: Record<string, any>) => {
  const curly: string[] = [];
  const pointers: string[] = [];
  const walk = (node: any) => {
    if (node === null || typeof node !== "object") return;
    if ("$ref" in node) pointers.push(node.$ref);
    if (typeof node.$value === "string" && /^\{.+\}$/.test(node.$value)) curly.push(node.$value.slice(1, -1));
    for (const [key, child] of Object.entries(node)) if (key !== "$ref") walk(child);
  };
  walk(doc);
  const tokenAt = (path: string[]) => path.reduce<any>((node, segment) => node?.[segment], doc);
  return { curly, pointers, tokenAt };
};

test("every reference in md-sys.tokens.json is valid DTCG: a curly reference names a whole token of the file, a $ref points at a path that exists in it", () => {
  const doc = JSON.parse(read(fresh.dir, "ports/tokens/md-sys.tokens.json"));
  const { curly, pointers, tokenAt } = references(doc);
  expect(curly.length).toBeGreaterThan(40);
  expect(pointers.length).toBeGreaterThan(15);
  for (const path of curly) expect(tokenAt(path.split(".")), `{${path}}`).toHaveProperty("$value");
  for (const pointer of pointers) {
    expect(pointer, pointer).toMatch(/^#\//);
    expect(tokenAt(pointer.slice(2).split("/")), pointer).toBeDefined();
  }
  // A curly reference never reaches into a token's value: no `{type.body.fontSize}`.
  expect(curly.filter((path) => path.startsWith("type.") && path.split(".").length > 2)).toEqual([]);
  expect(curly).toContain("corner.control");
  expect(pointers).toContain("#/type/body/$value/fontSize");
  // The roles the references reach are the build's own: the same values the core's dtcg output writes.
  const roles = JSON.parse(read(fresh.dir, TOKENS));
  for (const path of [...curly, ...pointers.map((pointer) => pointer.slice(2).split("/").slice(0, 2).join("."))]) {
    expect(tokenAt(path.split(".")), path).toEqual(path.split(".").reduce<any>((node, segment) => node?.[segment], roles));
  }
});

test("the md.sys DTCG file's references resolve to the old dtcg output's values outside the faces", () => {
  const oldTokens = JSON.parse(readFileSync(join(old, "tokyo-material.tokens.json"), "utf8")).md.sys;
  const doc = JSON.parse(read(fresh.dir, "ports/tokens/md-sys.tokens.json"));
  const fileTokens = doc.md.sys;
  expect(Object.keys(fileTokens).sort()).toEqual(["color", "elevation", "motion", "shape", "state", "typescale"]);
  // The colours are the base's, through the dtcg output; the md-sys file holds only the error roles it harmonizes.
  expect(Object.keys(fileTokens.color).sort()).toEqual(["error", "error-container", "on-error", "on-error-container"]);
  delete fileTokens.color;
  const leaves = (node: Record<string, any>, path: string): [string, any][] =>
    "$value" in node ? [[path, node]] : Object.entries(node).filter(([key]) => !key.startsWith("$")).flatMap(([key, child]) => leaves(child, `${path}.${key}`));
  // A curly reference to a token of the file, or a `$ref` pointer into one's value.
  const follow = (value: any): any => {
    if (value !== null && typeof value === "object" && "$ref" in value) {
      const node = value.$ref.slice(2).split("/").reduce((at: any, segment: string) => at[segment], doc);
      return follow(node);
    }
    if (typeof value !== "string" || !/^\{.+\}$/.test(value)) return value;
    return follow(value.slice(1, -1).split(".").reduce((at: any, segment: string) => at[segment], doc).$value);
  };
  const was = new Map(["elevation", "motion", "shape", "state", "typescale"].flatMap((group) => leaves(oldTokens[group], group)));
  const now = new Map(Object.entries(fileTokens).flatMap(([group, node]) => leaves(node as Record<string, any>, group)));
  expect([...now.keys()].sort()).toEqual([...was.keys()].sort());
  for (const [path, token] of now) {
    if (path.endsWith(".font")) { expect(token.$value, path).toMatch(/^\{font\.(body|display)\}$/); continue; }
    expect({ ...token, $value: follow(token.$value) }, path).toEqual(was.get(path));
  }
  // The names a core role carries are references, not copies.
  expect(now.get("shape.corner.small")!.$value).toBe("{corner.control}");
  expect(now.get("typescale.body-large.size")!.$value).toEqual({ $ref: "#/type/body/$value/fontSize" });
  expect(now.get("typescale.body-large.weight")!.$value).toEqual({ $ref: "#/type/body/$value/fontWeight" });
  expect(now.get("typescale.body-large.line-height")!.$value).toEqual({ value: 24, unit: "px" });
});

test("a role that differs in a mode reaches the md.sys names through its variable, and the mode's DTCG file holds the name", () => {
  const built = project((text) => text.replace("[modes.day.roles]\n", '[modes.day.roles]\ncorner.control = "12px"\n'));
  expect(built.stderr).toBe("");
  // The declaration is var(--corner-control) in both modes, so the stylesheet needs no pin; the Web output's stylesheet has the value.
  // Only the harmonized colours, which differ by mode, are pinned: the error names, and the status roles md-sys.css
  // carries so the harmonized values win over the Web stylesheet.
  const pinned = declarations(read(built.dir, "docs/playground/md-sys.css"), '[data-theme="day"]');
  expect([...pinned.keys()].filter((name) => name.startsWith("--md-sys-")).sort()).toEqual(["--md-sys-color-error", "--md-sys-color-error-container", "--md-sys-color-on-error", "--md-sys-color-on-error-container"]);
  expect([...pinned.keys()].filter((name) => !name.startsWith("--md-sys-")).every((name) => /^--color-(on-)?status-/.test(name))).toBe(true);
  expect([...pinned.keys()].some((name) => name.startsWith("--corner-"))).toBe(false);
  const day = JSON.parse(read(built.dir, "ports/tokens/md-sys.day.tokens.json"));
  expect(day.md.sys.shape.corner.small.$value).toBe("{corner.control}");
  expect(day.corner.control.$value).toEqual({ value: 12, unit: "px" });
});

test("[system.material.roles] sets the parts of a style no role carries, per mode, and [roles] sets a carried style's", () => {
  const built = project((text) => text
    .replace("[system.material.roles]\n", '[system.material.roles]\nmd.sys.typescale.label-small = { font = "mono", size = "0.75rem", weight = 500, line-height = "1rem", tracking = "0.03rem" }\nmd.sys.typescale.display-large.size = "3rem"\n')
    .replace("[modes.day.system.material.roles]\n", '[modes.day.system.material.roles]\nmd.sys.typescale.display-large.size = "2.75rem"\n')
    .replace("[roles]\n", '[roles]\ntype.label = { family = "mono", weight = 600 }\n'));
  expect(built.stderr).toBe("");
  const css = read(built.dir, "docs/playground/md-sys.css");
  const root = declarations(css, ":root");
  expect(root.get("--md-sys-typescale-label-small-font")).toBe("var(--font-mono)");
  expect(root.get("--md-sys-typescale-label-small-size")).toBe("0.75rem");
  expect(root.get("--md-sys-typescale-label-small-line-height")).toBe("1rem");
  expect(root.get("--md-sys-typescale-label-large-font")).toBe("var(--font-mono)");
  expect(root.get("--md-sys-typescale-label-large-weight")).toBe("600");
  expect(root.get("--md-sys-typescale-display-large-size")).toBe("3rem");
  expect(declarations(css, '[data-theme="day"]').get("--md-sys-typescale-display-large-size")).toBe("2.75rem");
  expect(css).toContain("@media (prefers-color-scheme: light) {\n  :root:not([data-theme]) {\n    --md-sys-typescale-display-large-size: 2.75rem;");
  const tokens = JSON.parse(read(built.dir, "ports/tokens/md-sys.tokens.json"));
  expect(tokens.md.sys.typescale["label-small"].font.$value).toBe("{font.mono}");
  expect(JSON.parse(read(built.dir, "ports/tokens/md-sys.day.tokens.json")).md.sys.typescale["display-large"].size.$value).toEqual({ value: 2.75, unit: "rem" });
  expect(Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "check"], { cwd: built.dir }).exitCode).toBe(0);
});

test("a part of a style a role carries, set under [system.material.roles], fails naming the role to set", () => {
  const built = project((text) => text.replace("[system.material.roles]\n", '[system.material.roles]\nmd.sys.typescale.body-large.size = "1rem"\n'));
  expect(built.stderr).toContain("system.material.roles md.sys.typescale.body-large.size is part of md.sys.typescale.body-large, which the core role type.body carries; set type.body.size under roles");
});

test("a foundation and a theme: Material, then a kit: the same files as the one-file theme, so Material's shape, motion and md.sys colours reach every output", () => {
  // The fixture's own theme becomes a kit on tartan; the project's theme.toml stands on material, then brings the kit.
  const kit = (text: string) => text.replace('foundation = "material"\n', "");
  const split = project(() => 'name = "tokyo-material"\nfoundation = "material"\ntheme = "kit/theme.toml"\n');
  // project() builds before the kit is there, which fails; write the kit and build again.
  mkdirSync(join(split.dir, "kit"));
  writeFileSync(join(split.dir, "kit/theme.toml"), kit(read(fresh.dir, "theme.toml")));
  const built = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: split.dir, stderr: "pipe" });
  expect(built.stderr.toString()).toBe("");
  for (const path of [CSS, TOKENS, "docs/playground/md-sys.css", "ports/tokens/md-sys.tokens.json"]) expect(read(split.dir, path), path).toBe(read(fresh.dir, path));
  const css = read(split.dir, CSS);
  expect(declarations(css, ":root").get("--corner-control")).toBe("8px");
  expect(declarations(css, ":root").get("--md-sys-color-primary")).toBeDefined();
  expect(JSON.parse(read(split.dir, TOKENS)).md.sys.color.primary).toBeDefined();
  const sys = declarations(read(split.dir, "docs/playground/md-sys.css"), ":root");
  expect(sys.get("--md-sys-shape-corner-small")).toBe("var(--corner-control)");
  expect(sys.get("--md-sys-motion-duration-short1")).toBe("50ms");
});

test("a rem line height round-trips, a platform part's size or line height is above 0, and a carried face names family", () => {
  const built = project((text) => text.replace("[roles]\n", '[roles]\ntype.body = { size = "1rem", line-height = "1.0625rem" }\n'));
  expect(built.stderr).toBe("");
  expect(declarations(read(built.dir, "docs/playground/md-sys.css"), ":root").get("--md-sys-typescale-body-large-line-height")).toBe("1.0625rem");
  for (const part of ['size = "0rem"', 'line-height = "-1rem"']) {
    expect(project((text) => text.replace("[system.material.roles]\n", `[system.material.roles]\nmd.sys.typescale.label-small.${part}\n`)).stderr).toContain("must be a px or rem length above 0");
  }
  expect(project((text) => text.replace("[system.material.roles]\n", '[system.material.roles]\nmd.sys.typescale.body-large.font = "mono"\n')).stderr).toContain("which the core role type.body carries; set type.body.family under roles");
});
