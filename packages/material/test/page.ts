// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Material renderer's page of a built project, which no build writes: drawn by `render("material")`, as studio draws
// it, from a command added to the project's config for the one run.
import { expect } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const PROBE = `import { defineAddon, defineCommand } from "breacan";
const probe = defineAddon({ name: "probe", parts: [defineCommand({ name: "page", summary: "s", run: async ({ render }) => { process.stdout.write((await render("material")).html); } })] });
`;

export const pageOf = (dir: string): string => {
  const file = join(dir, "breacan.config.ts");
  const config = readFileSync(file, "utf8");
  expect(config).toContain("addons: [");
  writeFileSync(file, `${PROBE}${config.replace("addons: [", "addons: [probe, ")}`);
  const drawn = Bun.spawnSync(["bun", join(import.meta.dir, "../../core/bin/breacan.mjs"), "page"], { cwd: dir, stderr: "pipe" });
  writeFileSync(file, config);
  expect(drawn.exitCode, drawn.stderr.toString()).toBe(0);
  return drawn.stdout.toString();
};
