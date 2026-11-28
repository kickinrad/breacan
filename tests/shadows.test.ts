// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// A golden in tests/kits/golden/new/ that replaces an old golden's file with different bytes is a shadow, and it
// needs a reason in tests/kits/shadows.json, one per file. A reason with no shadow behind it is stale.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { goldenAddons, readGolden, root } from "./golden";

const reasons: Record<string, Record<string, Record<string, string>>> = JSON.parse(readFileSync(join(root, "tests/kits/shadows.json"), "utf8"));

// Every file the new golden holds where the old golden holds the same path with other bytes, as addon/kit/path.
const shadows = goldenAddons().flatMap((addon) => Object.entries(readGolden("new", addon)).flatMap(([kit, files]) =>
  Object.entries(files).filter(([path, digest]) => {
    const old = readGolden("old", addon)[kit]?.[path];
    return old !== undefined && old !== digest;
  }).map(([path]) => `${addon}/${kit}/${path}`)));
const listed = Object.entries(reasons).flatMap(([addon, kits]) => Object.entries(kits).flatMap(([kit, files]) => Object.keys(files).map((path) => `${addon}/${kit}/${path}`)));

test("every shadowed golden file has a reason", () => {
  expect(shadows.filter((shadow) => !listed.includes(shadow))).toEqual([]);
});

test("every reason names a golden file that is still shadowed, and says why", () => {
  expect(listed.filter((entry) => !shadows.includes(entry))).toEqual([]);
  for (const [addon, kits] of Object.entries(reasons)) for (const [kit, files] of Object.entries(kits)) for (const [path, reason] of Object.entries(files)) {
    expect(reason.length, `${addon}/${kit}/${path}`).toBeGreaterThan(20);
  }
});
