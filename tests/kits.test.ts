// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The real kits, frozen at d0d1c10: each addon's files build to its golden (tests/golden.ts says how). The core runs
// the addons it has an output for and skips the rest by name; its goldens are the frozen ones unless
// tests/kits/golden/new/ holds a kit's moved bytes. Boombox's inputs stay in its private repo, so it runs only when
// BOOMBOX_DESIGN names a checkout of its pre-breacan tag.
import { expect, test } from "bun:test";
import { build, expected, goldenAddons, kits, MOVES, outputNames, outputOf, prepare, unexplained, type Golden } from "./golden";
import { scratch } from "./helpers";

{
  for (const kit of kits) {
    const dir = kit.source ? scratch(`golden-${kit.name}-`) : undefined;
    if (dir) prepare(kit, dir);
    const has = dir ? await outputNames(dir) : undefined;
    let built: Golden | undefined;
    const once = () => (built ??= build(kit, dir!));
    for (const addon of goldenAddons()) {
      const files = expected(addon, kit.name);
      if (!files) continue;
      const name = `${kit.name} ${addon} builds byte-identical to its golden`;
      if (!dir) test.skip(`${name} (set BOOMBOX_DESIGN to run it)`, () => {});
      else if (has && !has.includes(outputOf(addon))) test.skip(`${name} (the new core has no "${outputOf(addon)}" output yet)`, () => {});
      else test(name, () => {
        expect(once()[addon] ?? {}).toEqual(files);
      }, 60_000);
    }
    // Every output the build writes belongs to an addon with a golden for this kit, the Web output's stylesheet included.
    if (dir) test(`${kit.name} writes no output without a golden`, () => {
      const ungolden = Object.keys(once()).filter((addon) => !expected(addon, kit.name));
      expect(ungolden).toEqual([]);
    }, 60_000);
    else test.skip(`${kit.name} writes no output without a golden (set BOOMBOX_DESIGN to run it)`, () => {});
  }
}

test("a new golden differs from an old one only where MOVES says why", () => {
  expect(unexplained()).toEqual([]);
  expect(Object.keys(MOVES).every((key) => key.split("/").length > 2)).toBe(true);
});
