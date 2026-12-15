// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// bun scripts/golden.mjs [kit...]
// Rebuild frozen kits in scratch copies and rewrite their goldens, one file for each output (tests/kits/golden/, see
// docs/golden.md), printing each digest that moved. Every kit with a checkout is built by default (BOOMBOX_DESIGN names
// Boombox's).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, kits, prepare, readGolden, writeGolden } from "../tests/golden.ts";

const names = process.argv.slice(2);
const chosen = kits.filter((kit) => names.length ? names.includes(kit.name) : kit.source);
for (const name of names) if (!chosen.some((kit) => kit.name === name)) { console.error(`no kit "${name}"`); process.exit(2); }

for (const kit of chosen) {
  if (!kit.source) { console.error(`${kit.name}: set BOOMBOX_DESIGN to its pre-breacan checkout`); process.exit(2); }
  const dir = mkdtempSync(join(tmpdir(), "golden-"));
  try {
    prepare(kit, dir);
    const built = build(kit, dir);
    const before = readGolden(kit.name);
    for (const output of new Set([...Object.keys(before), ...Object.keys(built)])) {
      for (const path of new Set([...Object.keys(before[output] ?? {}), ...Object.keys(built[output] ?? {})])) {
        const was = before[output]?.[path], now = built[output]?.[path];
        if (was !== now) console.log(`${kit.name} ${output} ${path}: ${was?.slice(0, 8) ?? "none"} -> ${now?.slice(0, 8) ?? "none"}`);
      }
    }
    writeGolden(kit.name, built);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
