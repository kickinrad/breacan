// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The status colours harmonized to the theme's primary, as Material does on Android: HarmonizedColorsOptions'
// Material defaults harmonize the error roles, and MaterialColors.harmonizeWithPrimary any colour of an app's own,
// such as success, warning and info. Each is material-color-utilities' Blend.harmonize: the colour's hue turns toward
// the primary's by half their difference, at most 15°, at the same tone.
// https://github.com/material-components/material-components-android/blob/master/docs/theming/Color.md#harmonize-colors
// https://github.com/material-foundation/material-color-utilities/blob/main/typescript/blend/blend.ts
import { Blend, argbFromHex, hexFromArgb } from "@material/material-color-utilities";
import { ROLES, type ContrastException, type ContrastPair, type Permutation, type Token } from "breacan";
import { contrast, srgb } from "breacan/color";
import { contrastProblems, hexOf } from "breacan/components";

const STATUS = /^color\.(on-)?status\.(danger|success|warning|info)\.(default|muted)$/;
const PRIMARY = "md.sys.color.primary";

/** What the theme holds its colours to beyond the roles' own floors, as the core gives it to an output. */
export interface Checks { contrast: ContrastException[]; pairs: ContrastPair[] }

// Each pair the harmonized resolution misses, by the rules the build held it to: every role pair at its floor or its
// exception's, the theme's required pairs, and every pair a component draws.
const problems = ({ tokens, components }: Permutation, { contrast: exceptions, pairs }: Checks): string[] => {
  const floor = (fg: string, bg: string, ratio: number) => exceptions.find((each) => each.fg === fg && each.bg === bg)?.min ?? ratio;
  const every = new Map([...tokens, ...components].map((token) => [token.path, token]));
  const missed = (fg: string, bg: string, needs: number) => {
    const [fore, back] = [hexOf(every.get(fg)), hexOf(every.get(bg))];
    if (!fore || !back) return [];
    const ratio = contrast(fore, back);
    return ratio < needs ? [`${fg} (${fore}) reads ${ratio.toFixed(2)}:1 on ${bg} (${back}), below ${needs}:1`] : [];
  };
  return [
    ...ROLES.flatMap(({ path, contrast: role }) => (role?.on ?? []).flatMap((on) => missed(path, on, floor(path, on, role!.ratio)))),
    ...pairs.flatMap(({ fg, bg, min }) => missed(fg, bg, min)),
    ...contrastProblems(tokens, components, undefined, floor).map((problem) => problem.message),
  ];
};

// One resolution with its status roles harmonized, and every token that aliases one of them following it.
const harmonized = (each: Permutation, checks: Checks): Permutation => {
  const byPath = new Map(each.tokens.map((token) => [token.path, token]));
  const primary = hexOf(byPath.get(PRIMARY));
  if (!primary) throw new Error(`material: the mode ${each.mode.name} has no opaque ${PRIMARY} colour to harmonize the status colours to`);
  const turned = new Map<string, Token["value"]>();
  for (const token of each.tokens) {
    const hex = hexOf(token);
    if (STATUS.test(token.path) && hex) turned.set(token.path, srgb(hexFromArgb(Blend.harmonize(argbFromHex(hex), argbFromHex(primary)))));
  }
  const follow = (token: Token): Token => {
    let at = token.alias;
    while (at && !turned.has(at)) at = byPath.get(at)?.alias;
    const value = turned.get(token.path) ?? (at ? turned.get(at) : undefined);
    return value ? { ...token, value } : token;
  };
  const result = { ...each, tokens: each.tokens.map(follow), components: each.components.map(follow) };
  const missed = problems(result, checks);
  if (missed.length) throw new Error(`material: harmonizing the status colours to the primary (${primary}) in the mode ${each.mode.name} breaks a contrast floor:\n${missed.map((line) => `  ${line}`).join("\n")}\nMove the status colour or the primary so the harmonized pair reads.`);
  return result;
};

/** Each resolution with its status colours harmonized to its own primary, held to the theme's contrast rules. */
export const harmonize = (permutations: Permutation[], checks: Checks): Permutation[] => permutations.map((each) => harmonized(each, checks));
