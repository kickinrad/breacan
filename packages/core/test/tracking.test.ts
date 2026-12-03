// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { expect, test } from "bun:test";
import type { Token } from "../src/addon.ts";
import { withTracking } from "../src/css.ts";

const style = (letterSpacing: unknown): Token => ({
  path: "type.body", segments: ["type", "body"], type: "typography", setBy: "base", set: "test",
  value: { fontFamily: "x", fontSize: { value: 1, unit: "rem" }, fontWeight: 400, lineHeight: 1.5, letterSpacing },
});
const trackingOf = (letterSpacing: unknown) => withTracking([style(letterSpacing)])[1]!.value;

test("a text style's tracking becomes a dimension token of its own", () => {
  expect(trackingOf("0.1rem")).toEqual({ value: 0.1, unit: "rem" });
  expect(trackingOf("-1px")).toEqual({ value: -1, unit: "px" });
  expect(trackingOf({ value: 0.25, unit: "px" })).toEqual({ value: 0.25, unit: "px" });
});

test("a tracking that is neither a px or rem length nor a dimension fails, naming the token", () => {
  expect(() => trackingOf("0.1em")).toThrow('type.body: letterSpacing must be a px or rem length such as "0.1rem" or a dimension, not "0.1em"');
  expect(() => trackingOf(undefined)).toThrow("type.body: letterSpacing must be a px or rem length");
});
