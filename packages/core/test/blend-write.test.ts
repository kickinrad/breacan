// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// writeBlend, the receipt and studio replace a file through a temporary one beside it, which must never follow a link.
import { afterAll, expect, test } from "bun:test";
import { lstatSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { replaceFile, writeBlend } from "../src/index.ts";

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });
const folder = () => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-blend-write-"));
  dirs.push(dir);
  return dir;
};

test("a link at the temporary config's path is refused, and neither the config nor the link's target changes", async () => {
  const dir = folder();
  const outside = join(folder(), "victim");
  const config = 'export default { platforms: { ios: "theme" } };\n';
  writeFileSync(outside, "untouched\n");
  writeFileSync(join(dir, "breacan.config.ts"), config);
  const temporary = join(dir, `.breacan.config.ts.${process.pid}.tmp`);
  symlinkSync(outside, temporary);
  await expect(writeBlend(dir, "ios", { follows: "apple", blend: "theme" }, ["branded"], () => "")).rejects.toThrow(temporary);
  expect(readFileSync(outside, "utf8")).toBe("untouched\n");
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(config);
  expect(lstatSync(temporary).isSymbolicLink()).toBe(true);
});

test("a link at the temporary receipt's path is refused, and its target is left alone", async () => {
  const dir = folder();
  const outside = join(folder(), "victim");
  writeFileSync(outside, "untouched\n");
  const temporary = join(dir, `.breacan.receipt.json.${process.pid}.tmp`);
  symlinkSync(outside, temporary);
  await expect(replaceFile(join(dir, "breacan.receipt.json"), "{}\n")).rejects.toThrow(temporary);
  expect(readFileSync(outside, "utf8")).toBe("untouched\n");
});
