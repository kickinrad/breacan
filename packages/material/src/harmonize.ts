// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The status colours harmonized to the theme's primary, as Material does on Android: HarmonizedColorsOptions'
// Material defaults harmonize the error roles, and MaterialColors.harmonizeWithPrimary any colour of an app's own,
// such as success, warning and info. Each is material-color-utilities' Blend.harmonize: the colour's hue turns toward
// the primary's by half their difference, at most 15°, at the same tone, so each pair's contrast holds.
// https://github.com/material-components/material-components-android/blob/master/docs/theming/Color.md#harmonize-colors
// https://github.com/material-foundation/material-color-utilities/blob/main/typescript/blend/blend.ts
import { Blend, argbFromHex, hexFromArgb } from "@material/material-color-utilities";
import { ROLES, type Permutation, type Token } from "breacan";
import { contrast, srgb } from "breacan/color";

const STATUS = /^color\.(on-)?status\.(danger|success|warning|info)\.(default|muted)$/;
const PRIMARY = "md.sys.color.primary";

const hexOf = (token: Token | undefined): string | undefined => (token?.type === "color" ? (token.value as { hex?: string }).hex : undefined);

// One resolution with its status roles harmonized, and every token that aliases one of them following it.
const harmonized = (each: Permutation): Permutation => {
  const byPath = new Map(each.tokens.map((token) => [token.path, token]));
  const primary = hexOf(byPath.get(PRIMARY));
  if (!primary) throw new Error(`material: the mode ${each.mode.name} has no ${PRIMARY} colour to harmonize the status colours to`);
  const turned = new Map<string, Token["value"]>();
  for (const token of each.tokens) {
    const hex = hexOf(token);
    if (!STATUS.test(token.path) || !hex) continue;
    const { alpha } = token.value as { alpha?: number };
    turned.set(token.path, { ...srgb(hexFromArgb(Blend.harmonize(argbFromHex(hex), argbFromHex(primary)))), ...(alpha !== undefined && { alpha }) });
  }
  const follow = (token: Token): Token => {
    let at = token.alias;
    while (at && !turned.has(at)) at = byPath.get(at)?.alias;
    const value = turned.get(token.path) ?? (at ? turned.get(at) : undefined);
    return value ? { ...token, value } : token;
  };
  const result = { ...each, tokens: each.tokens.map(follow), components: each.components.map(follow) };
  // A pair may not drop below its floor, nor below the ratio it had, where a theme's exception lowered the floor.
  const after = new Map(result.tokens.map((token) => [token.path, token]));
  for (const { path, contrast: pairs } of ROLES) for (const on of pairs?.on ?? []) {
    if (!turned.has(path) && !turned.has(on)) continue;
    const ratio = (tokens: Map<string, Token>) => contrast(hexOf(tokens.get(path))!, hexOf(tokens.get(on))!);
    const [was, now] = [ratio(byPath), ratio(after)];
    if (now < Math.min(pairs!.ratio, was)) throw new Error(`material: harmonizing ${path} on ${on} to the primary in the mode ${each.mode.name} drops it to ${now.toFixed(2)}:1, under ${Math.min(pairs!.ratio, was).toFixed(2)}:1`);
  }
  return result;
};

/** Each resolution with its status colours harmonized to its own primary. */
export const harmonize = (permutations: Permutation[]): Permutation[] => permutations.map(harmonized);
