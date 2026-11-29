// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What every CLI test shares: the repo root, read, and scratch
// directories that are removed when the test run ends.
import { afterAll, setDefaultTimeout } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

export const root = resolve(import.meta.dir, "..");
export const read = (dir: string, file: string) => readFileSync(join(dir, file), "utf8");
// The first Chrome launch on a cold runner takes about 10 s (the studio and website tests start one), over bun's 5 s default.
// bunfig.toml preloads this file, so the default holds for every test file.
setDefaultTimeout(30_000);
const scratches: string[] = [];
// bunfig.toml preloads this file, so the hook is global and runs once, after every test file.
afterAll(() => { for (const dir of scratches) rmSync(dir, { recursive: true, force: true }); });
export const scratch = (prefix: string) => {
  if (/[\\/]/.test(prefix)) throw new Error(`scratch: a prefix names a directory in the temp folder, not a path: ${prefix}`);
  const dir = mkdtempSync(join(tmpdir(), prefix));
  scratches.push(dir);
  return dir;
};
