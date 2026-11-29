// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// bun scripts/golden.mjs [kit...]
// Rebuild frozen kits in scratch copies and rewrite the core's goldens, one file per addon (tests/kits/golden/new/, see
// docs/golden.md), printing each digest that moved. A kit's section is kept only where the core's bytes differ from the
// frozen golden in tests/kits/golden/, which this script never writes. Every kit with a checkout is built by default
// (BOOMBOX_DESIGN names Boombox's).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build, kits, prepare, readGolden, writeGolden, goldenAddons } from "../tests/golden.ts";

const names = process.argv.slice(2);
const chosen = kits.filter((kit) => names.length ? names.includes(kit.name) : kit.source);
for (const name of names) if (!chosen.some((kit) => kit.name === name)) { console.error(`no kit "${name}", or its checkout is not set`); process.exit(2); }
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

for (const kit of chosen) {
  if (!kit.source) { console.error(`${kit.name}: set BOOMBOX_DESIGN to its pre-breacan checkout`); process.exit(2); }
  const dir = mkdtempSync(join(tmpdir(), "golden-"));
  try {
    prepare(kit, dir);
    const built = build(kit, dir);
    let added = 0;
    for (const addon of [...new Set([...Object.keys(built), ...goldenAddons()])]) {
      const files = built[addon];
      const before = readGolden("new", addon)[kit.name];
      const keep = files && !same(files, readGolden("old", addon)[kit.name]);
      if (!files) continue;
      writeGolden("new", addon, kit.name, keep ? files : undefined);
      added += Object.keys(keep ? files : {}).filter((path) => before?.[path] === undefined).length;
      for (const path of Object.keys({ ...before, ...(keep ? files : {}) })) {
        const was = before?.[path], now = keep ? files[path] : undefined;
        if (was !== now && was !== undefined) console.log(`${kit.name} ${addon} ${path}: ${was?.slice(0, 8) ?? "none"} -> ${now?.slice(0, 8) ?? "none"}`);
      }
    }
    if (added) console.log(`${kit.name}: ${added} new golden entries`);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
