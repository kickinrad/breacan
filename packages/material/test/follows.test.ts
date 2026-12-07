// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What the addon writes by who follows Material, through the real CLI: its names and stylesheet only where Web follows
// it, no preview page ever, no platform of its own, and its guidance in a Material foundation's DESIGN.md.
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build, kits, prepare, root } from "../../../tests/golden.ts";
import { scratch } from "../../../tests/helpers.ts";

const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(root, "packages/core/bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};

// A project with every web output and Material, built.
const built = (theme: string, platforms = "{}") => {
  const dir = scratch("breacan-material-follows-");
  writeFileSync(join(dir, "theme.toml"), theme);
  writeFileSync(join(dir, "breacan.config.ts"), `import { defineConfig } from "breacan";
import dtcg from "breacan/dtcg";
import web from "breacan/web";
import material from "@breacan/material";
import tailwind from "@breacan/tailwind";
export default defineConfig({ addons: [web, dtcg, tailwind, material], platforms: ${platforms} });
`);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(join(root, "packages/core"), join(dir, "node_modules/breacan"));
  for (const addon of ["material", "tailwind"]) symlinkSync(join(root, "packages", addon), join(dir, "node_modules/@breacan", addon));
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 0, stderr: "" });
  const { outputs } = JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")) as { outputs: { path: string }[] };
  return { dir, written: outputs.map((each) => each.path), read: (path: string) => readFileSync(join(dir, path), "utf8") };
};

test("a kit with no foundation builds web files with no --md-sys- name, though Material is installed", () => {
  const { dir, written, read } = built('name = "plain"\n');
  expect(written).toContain("src/styles/tokens.css");
  expect(written.filter((path) => path.startsWith("ports/material/") || path.startsWith("ports/md-sys/"))).toEqual([]);
  for (const path of written) expect(read(path), path).not.toContain("--md-sys-");
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0, stderr: "" });
  // Material could draw a phone, and no phone appears: no installed output runs on one.
  expect(Object.keys(JSON.parse(breacan(dir, "check", "--json").stdout).platforms)).toEqual(["web"]);
});

test("where Web follows Material the build writes its names and stylesheet, and no preview page", () => {
  for (const [theme, platforms] of [['name = "on"\nfoundation = "material"\n', "{}"], ['name = "followed"\n', '{ web: { follows: "material" } }']] as const) {
    const { written, read } = built(theme, platforms);
    expect(written.filter((path) => path.startsWith("ports/material/"))).toEqual(["ports/material/components.css"]);
    expect(read("ports/md-sys/md-sys.css")).toContain("--md-sys-shape-corner-small:");
  }
});

test("Tokyo Material's fixture has no Look option, builds, and its DESIGN.md has Material's guidance under From Material 3", () => {
  const kit = kits.find((each) => each.name === "tokyo-material")!;
  const dir = scratch("breacan-material-tokyo-");
  prepare(kit, dir);
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).not.toMatch(/\b(look|sysLook|webLook|iosLook|androidLook)\b\s*:/);
  const files = build(kit, dir);
  expect(existsSync(join(dir, "ports/material/index.html"))).toBe(false);
  expect(Object.keys(files["design-md"]!)).toEqual(["DESIGN.md"]);
  const design = readFileSync(join(dir, "DESIGN.md"), "utf8");
  expect(design).toContain("\n## From Material 3\n\nAnswer from Material's sources, in this order");
  expect(design).toContain("1. **Tokens first.** `@breacan/material`");
});
