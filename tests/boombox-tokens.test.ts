// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Boombox kit's own tokens (boombox-design.spacing.*, radius, duration, easing) reach the new core's css, dtcg and
// react-native outputs in both of its modes. Boombox's inputs are private, so this runs when BOOMBOX_DESIGN names a
// checkout of its pre-breacan tag.
import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { kits, prepare } from "./golden";
import { scratch } from "./helpers";

const kit = kits.find((each) => each.name === "boombox-design")!;
const run = kit.source ? test : test.skip;

run("the Boombox fixture's own tokens reach css, dtcg and react-native, in night and day", async () => {
  const dir = scratch("boombox-tokens-");
  prepare("new", kit, dir);
  writeFileSync(join(dir, "breacan.config.ts"), 'import { defineConfig } from "breacan";\nimport dtcg from "breacan/dtcg";\nimport reactNative from "@breacan/react-native";\nexport default defineConfig({ addons: [dtcg, reactNative], options: { breacan: { path: "docs/playground/boombox-design.css" }, dtcg: { path: "ports/tokens" } } });\n');
  const built = Bun.spawnSync(["bun", join(import.meta.dir, "../packages/core/bin/breacan.mjs"), "build"], { cwd: dir, stderr: "pipe" });
  expect(built.stderr.toString()).toBe("");
  const css = readFileSync(join(dir, "docs/playground/boombox-design.css"), "utf8");
  expect(css).toContain("--boombox-design-spacing-1: 0.25rem;");
  expect(css).toContain("--boombox-design-duration-fast: 150ms;");
  expect(css).toContain("--boombox-design-easing-land: cubic-bezier(0.25, 1, 0.5, 1);");
  const dtcg = JSON.parse(readFileSync(join(dir, "ports/tokens/boombox-design.tokens.json"), "utf8"));
  expect(dtcg["boombox-design"].radius.control.$value).toEqual({ value: 0.125, unit: "rem" });
  expect(dtcg["boombox-design"].easing.land).toMatchObject({ $type: "cubicBezier", $value: [0.25, 1, 0.5, 1] });
  const module = await import(join(dir, "ports/react-native/tokens.ts"));
  for (const mode of ["night", "day"]) {
    const own = module.tokens[mode]["boombox-design"];
    expect(own.spacing["1"], mode).toBe(4);
    expect(own.radius.control, mode).toBe(2);
    expect(own.duration.fast, mode).toBe(150);
    expect(own.easing.land, mode).toEqual([0.25, 1, 0.5, 1]);
    expect(own.measure.content, mode).toBe(640);
  }
});
