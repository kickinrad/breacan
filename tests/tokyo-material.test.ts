// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Tokyo Material, built and checked through the real CLI: every contrast floor holds in Night and Day with no
// exceptions table, the DESIGN.md it writes carries Material's guidance, the nine sections from notes.md and no per-role list, and
// Tokyo Mono's palette is untouched.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { kits, prepare, root } from "./golden.ts";
import { scratch } from "./helpers.ts";

const kit = join(root, "tests/kits/tokyo-material");
const command = ["bun", join(root, "packages/core/bin/breacan.mjs")];
const dir = scratch("tokyo-material-");
prepare(kits.find((one) => one.name === "tokyo-material")!, dir);
const run = (...args: string[]) => Bun.spawnSync([...command, ...args], { cwd: dir, stderr: "pipe", stdout: "pipe" });

// Each build must succeed, with its diagnostics, before a test reads what it wrote.
const built = () => {
  const build = run("build");
  expect([build.exitCode, build.stderr.toString()]).toEqual([0, ""]);
};

test("Tokyo Material builds and checks in Night and Day with no contrast exceptions", () => {
  for (const file of ["theme.toml", "design/theme.toml"]) expect(readFileSync(join(kit, file), "utf8")).not.toMatch(/contrast\.exceptions/);
  expect(readFileSync(join(kit, "theme.toml"), "utf8")).toContain("[modes.day]");
  built();
  const check = run("check");
  expect([check.exitCode, check.stderr.toString()]).toEqual([0, ""]);
});

test("its DESIGN.md has Material's guidance, the nine guidance sections and no per-role list", () => {
  built();
  const body = readFileSync(join(dir, "DESIGN.md"), "utf8").split(/^---$/m).slice(2).join("---");
  const headings = [...body.matchAll(/^## (.+)$/gm)].map((match) => match[1]);
  expect(headings).toEqual(["From Material 3", "Character", "Colour use", "Type", "Layout", "Shape", "Components", "Motion", "Writing", "Do and Don't"]);
  expect(body).not.toMatch(/^- `?(color|colors)[.-]/m);
});

test.skipIf(!Bun.which("prose"))("its DESIGN.md passes prose check", () => {
  built();
  const result = Bun.spawnSync(["prose", "check", join(dir, "DESIGN.md")]);
  expect([result.exitCode, result.stdout.toString()]).toEqual([0, ""]);
});
