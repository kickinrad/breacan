// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Material and Apple as design systems, through the real CLI: a Material-founded project with Web, DTCG,
// DESIGN.md, Material, Apple and React Native builds and checks, writes one components.css (Material's), md-sys.css with
// the Web files, md-sys.tokens.json with the DTCG tokens and no Apple file, and lists only the four outputs. A theme
// that breaks Apple's increased-contrast colours fails the build before it writes anything.
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { read, root, scratch } from "./helpers";

const core = join(root, "packages/core");
const PROBE = `import { defineAddon, defineCommand } from "breacan";
const probe = defineAddon({ name: "probe", parts: [defineCommand({ name: "listed", summary: "s", run: async ({ outputs }) => { console.log(JSON.stringify((await outputs()).map((each) => [each.name, each.addon]))); } })] });
`;
const CONFIG = `import { defineConfig } from "breacan";
import dtcg from "breacan/dtcg";
import web from "breacan/web";
import apple from "@breacan/apple";
import designMd from "@breacan/design-md";
import material from "@breacan/material";
import reactNative from "@breacan/react-native";
${PROBE}export default defineConfig({ addons: [web, dtcg, designMd, material, apple, reactNative, probe], platforms: PLATFORMS });
`;

const project = (theme: string, platforms = "{}") => {
  const dir = scratch("breacan-design-systems-");
  writeFileSync(join(dir, "theme.toml"), theme);
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG.replace("PLATFORMS", platforms));
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  for (const addon of ["apple", "design-md", "material", "react-native"]) symlinkSync(join(root, "packages", addon), join(dir, "node_modules/@breacan", addon));
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const written = (dir: string) => (JSON.parse(read(dir, "breacan.receipt.json")).outputs as { path: string }[]).map((each) => each.path);

test("a Material-founded project with Web, DTCG, DESIGN.md, Material, Apple and React Native writes Material's files through Web and DTCG, and none of its own or Apple's", () => {
  const dir = project('name = "harbour"\nfoundation = "material"\n');
  const built = breacan(dir, "build");
  expect(built.exitCode, built.stderr).toBe(0);
  expect(breacan(dir, "check").exitCode).toBe(0);
  const files = written(dir);
  // One components.css, Material's, beside md-sys.css and the stylesheet.
  expect(files.filter((path) => path.endsWith("components.css"))).toEqual(["src/styles/components.css"]);
  expect(read(dir, "src/styles/components.css")).toContain("/* Material 3 anatomy */");
  // The base sets md.sys.color.* as roles, so the stylesheet holds them, and md-sys.css the rest of md.sys.
  expect(read(dir, "src/styles/tokens.css")).toContain("--md-sys-color-primary:");
  expect(read(dir, "src/styles/md-sys.css")).toContain("--md-sys-shape-corner-full: var(--corner-full);");
  // md-sys.tokens.json with the DTCG tokens, and the dark mode's differing names beside it: Material's base declares
  // a light and a dark mode.
  expect(files.filter((path) => path.startsWith("ports/tokens/")).sort()).toEqual(["ports/tokens/harbour.dark.tokens.json", "ports/tokens/harbour.resolver.json", "ports/tokens/harbour.tokens.json", "ports/tokens/md-sys.dark.tokens.json", "ports/tokens/md-sys.tokens.json"]);
  expect(JSON.parse(read(dir, "ports/tokens/md-sys.tokens.json")).md.sys.shape.corner.full.$value).toBe("{corner.full}");
  // Every file belongs to Web, DTCG, DESIGN.md or React Native: Material and Apple write none.
  expect(files.filter((path) => !/^(src\/styles\/|ports\/tokens\/|ports\/react-native\/|DESIGN\.md$)/.test(path))).toEqual([]);
  expect(files.some((path) => /apple|ios\.html|ports\/(md-sys|material)\//.test(path))).toBe(false);
  const listed = breacan(dir, "listed");
  expect(listed.stderr).toBe("");
  expect(JSON.parse(listed.stdout)).toEqual([["web", "web"], ["dtcg", "dtcg"], ["design-md", "@breacan/design-md"], ["react-native", "@breacan/react-native"]]);
});

test("a theme that breaks Apple's increased-contrast colours fails the build before any output writes", () => {
  // Navy reads on systemBlue (#0088ff) and not on its increased-contrast swatch; React Native puts iOS on. Android,
  // which would follow Material, where navy does not read on its primary, is off.
  const dir = project('name = "navy"\nfoundation = "apple"\n\n[roles]\ncolor.on-accent.default = "#001838"\n', "{ android: false }");
  const built = breacan(dir, "build");
  expect(built.exitCode).toBe(1);
  expect(built.stderr).toContain("@breacan/apple/increased-contrast: color.on-accent.default reads");
  expect(existsSync(join(dir, "breacan.receipt.json"))).toBe(false);
  expect(existsSync(join(dir, "src/styles/tokens.css"))).toBe(false);
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toContain("navy");
});
