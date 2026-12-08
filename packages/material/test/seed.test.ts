// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// A project that seeds its colours on the Material foundation: the seed reaches the build, so two seeds give two sets
// of colours, as they do on Tartan.
import { expect, test } from "bun:test";
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { scratch } from "../../../tests/helpers.ts";

const core = join(import.meta.dir, "../../core");

const accentOf = (seed: string) => {
  const dir = scratch("breacan-seed-");
  cpSync(join(import.meta.dir, "fixtures/material"), dir, { recursive: true });
  writeFileSync(join(dir, "theme.toml"), 'name = "seeded"\nfoundation = "material"\n');
  writeFileSync(join(dir, "breacan.config.ts"), `import material from "@breacan/material";\nimport scheme from "breacan/scheme";\nimport { defineConfig } from "breacan";\nimport web from "breacan/web";\n\nexport default defineConfig({ addons: [web, scheme, material], options: { web: { components: false }, scheme: { seed: "${seed}" } } });\n`);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  symlinkSync(join(import.meta.dir, ".."), join(dir, "node_modules/@breacan/material"));
  const built = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "build"], { cwd: dir, stderr: "pipe" });
  expect(built.stderr.toString()).toBe("");
  return readFileSync(join(dir, "src/styles/tokens.css"), "utf8").match(/--color-accent-default: (#[0-9a-f]{6});/)![1];
};

test("two different seeds on the Material foundation give different colours", () => {
  const [red, blue] = [accentOf("#d32f2f"), accentOf("#1e4fd8")];
  expect(red).not.toBe(blue);
});
