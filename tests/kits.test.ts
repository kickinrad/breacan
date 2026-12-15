// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The real kits, frozen: each builds to its golden (tests/golden.ts says how). Boombox's inputs stay in its private repo,
// so it runs only when BOOMBOX_DESIGN names a checkout of its pre-breacan tag.
import { expect, test } from "bun:test";
import { build, kits, prepare, readGolden } from "./golden";
import { scratch } from "./helpers";

for (const kit of kits) {
  const name = `${kit.name} builds byte-identical to its golden`;
  if (!kit.source) test.skip(`${name} (set BOOMBOX_DESIGN to run it)`, () => {});
  else test(name, () => {
    const dir = scratch(`golden-${kit.name}-`);
    prepare(kit, dir);
    expect(build(kit, dir)).toEqual(readGolden(kit.name));
  }, 60_000);
}
