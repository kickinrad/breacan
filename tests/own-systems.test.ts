// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan add` offers each platform's own design system before its addon is installed to read, so the core keeps a
// table of them (OWN_SYSTEM). It must name the addon, and its base, that is that platform's default once installed.
import { expect, test } from "bun:test";
import { PLATFORMS } from "../packages/core/src/addon.ts";
import { OWN_SYSTEM } from "../packages/core/src/platforms.ts";
import apple from "../packages/apple/src/index.ts";
import material from "../packages/material/src/index.ts";

test("add's own system for each platform is the addon whose base is that platform's default", () => {
  const defaults = Object.fromEntries([apple, material].flatMap((addon) => addon.parts.flatMap((part) => (part.kind === "base" ? (part.defaultFor ?? []).map((platform) => [platform, { addon: addon.name, base: part.name }]) : []))));
  expect(Object.fromEntries(PLATFORMS.flatMap((platform) => (OWN_SYSTEM[platform] ? [[platform, OWN_SYSTEM[platform]]] : [])))).toEqual(defaults);
});
