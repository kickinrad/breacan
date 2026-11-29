// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// A mode's palette for outputs that fill a port's slots from raw colours (template, obsidian, mealie).
import type { Permutation } from "./addon.ts";

const colours = (permutation: Permutation) => permutation.tokens
  .filter((token) => token.type === "color" && token.segments[0] === "palette" && token.segments.length === 2)
  .map((token) => [token.segments[1]!, (token.value as { hex: string }).hex] as const);

/**
 * The palette colours of the mode `mode`, by name: the palette of the theme's mode of that name. A theme with no such
 * mode spells its modes in its palette names, `<mode>-<colour>`, and those entries of the default mode count, the
 * prefix dropped, so a palette such as `night-blue` and `day-blue` keeps working.
 */
export const paletteOf = (permutations: Permutation[], mode: string): Map<string, string> => {
  const own = permutations.find((each) => each.mode.name === mode);
  if (own) return new Map(colours(own));
  return new Map(colours(permutations[0]!).flatMap(([name, hex]) => (name.startsWith(`${mode}-`) ? [[name.slice(mode.length + 1), hex] as const] : [])));
};
