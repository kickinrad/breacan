// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Increase Contrast: iOS swaps each system colour for its increased-contrast swatch, and the page does the same under
// `prefers-contrast: more`. HIG Color asks for "an increased contrast option for each variant" and lists the system
// colours' swatches (https://developer.apple.com/design/human-interface-guidelines/color, "System colors"). Only a
// colour the page took from Apple moves: one the theme set, stays the theme's. A role that
// aliases another (`color.surface.inverse` follows `color.text.default`) keeps following it.
import type { Token } from "breacan";
import { cssValue } from "breacan/css";
import { appleValues } from "./values.ts";

/** Whether a token's value comes from Apple's base, or a base that starts from it. */
export const fromApple = (token: Token): boolean => token.set === "apple" || token.set.startsWith("apple.");

/** One mode's tokens at increased contrast: each colour from Apple's base takes its value at increased contrast. */
export const increased = (tokens: Token[], dark: boolean): Token[] => {
  const more = appleValues(dark, true);
  return tokens.map((token) => {
    const value = more.get(token.path);
    if (!fromApple(token) || token.alias || token.type !== "color" || !value) return token;
    const swapped = { ...token, value: value.value } as Token;
    return cssValue(swapped) === cssValue(token) ? token : swapped;
  });
};
