// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `buildFreshAsync`'s timeout setting: a bad `BREACAN_BUILD_TIMEOUT` fails and names itself. The hung build is tested
// through studio (packages/studio/test/outputs.test.ts).
import { afterEach, expect, test } from "bun:test";
import { buildFreshAsync } from "../src/add.ts";

afterEach(() => { delete process.env.BREACAN_BUILD_TIMEOUT; });

test("a BREACAN_BUILD_TIMEOUT that is not seconds above zero fails and names the setting", async () => {
  for (const bad of ["", "soon", "0", "-5"]) {
    process.env.BREACAN_BUILD_TIMEOUT = bad;
    await expect(buildFreshAsync("/nonexistent")).rejects.toThrow(`BREACAN_BUILD_TIMEOUT is a number of seconds above zero, not ${JSON.stringify(bad)}`);
  }
});
