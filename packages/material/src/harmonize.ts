// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Material's status colours harmonized to the theme's primary, as Material does on Android: HarmonizedColorsOptions'
// Material defaults harmonize the error roles, and MaterialColors.harmonizeWithPrimary any colour of an app's own,
// such as success, warning and info. Each is material-color-utilities' Blend.harmonize: the colour's hue turns toward
// the primary's by half their difference, at most 15°, at the same tone.
// https://github.com/material-components/material-components-android/blob/master/docs/theming/Color.md#harmonize-colors
// https://github.com/material-foundation/material-color-utilities/blob/main/typescript/blend/blend.ts
//
// It runs only where the output's blend takes Material's colour (docs/blend.md): Material's own status colours turn toward
// the primary of the theme's family, before the blend. Where the blend keeps your colour, nothing is harmonized.
//
// Harmonizing is polish, so it never fails a theme that passes. The core held the family to its contrast rules
// (problemsIn) once the blend applied. A status whose harmonized colours would break any of them in a mode keeps
// Material's own colours there, and the build says so.
import { Blend, argbFromHex, hexFromArgb } from "@material/material-color-utilities";
import { problemsIn, type ContrastException, type ContrastPair, type Permutation, type Token } from "breacan";
import { srgb } from "breacan/color";
import { hexOf } from "breacan/components";

const STATUS = /^color\.(on-)?status\.(danger|success|warning|info)\.(default|muted)$/;
const KINDS = ["danger", "success", "warning", "info"];
const PRIMARY = "md.sys.color.primary";

/** What the theme holds its colours to beyond the roles' own floors, as the core gives it to an output. */
export interface Checks { contrast: ContrastException[]; pairs: ContrastPair[] }

// One resolution with its status roles harmonized where every contrast rule still holds.
const harmonized = (each: Permutation, theme: Permutation, { contrast, pairs }: Checks, warn: (message: string) => void): Permutation => {
  const byPath = new Map(each.tokens.map((token) => [token.path, token]));
  const primary = hexOf(theme.tokens.find((token) => token.path === PRIMARY));
  if (!primary) throw new Error(`material: the mode ${each.mode.name} has no opaque ${PRIMARY} colour to harmonize the status colours to`);
  // The theme's approved exceptions, as the core gives them to an output.
  const exceptionFor = (fg: string, bg: string) => contrast.find((exception) => exception.fg === fg && exception.bg === bg);
  const floor = (fg: string, bg: string, ratio: number): [number, string?] => {
    const excepted = exceptionFor(fg, bg);
    return excepted ? [excepted.min, excepted.name] : [ratio];
  };
  const problems = (result: Permutation) => problemsIn(result.mode, result.tokens, result.components, { floor, pairs, exceptionFor });
  // The resolution with the given statuses' roles harmonized, and every token that aliases one of them following it.
  const turn = (kinds: string[]): Permutation => {
    const turned = new Map<string, Token["value"]>();
    for (const token of each.tokens) {
      const hex = hexOf(token);
      const kind = token.path.match(STATUS)?.[2];
      if (kind && kinds.includes(kind) && hex) turned.set(token.path, srgb(hexFromArgb(Blend.harmonize(argbFromHex(hex), argbFromHex(primary)))));
    }
    const follow = (token: Token): Token => {
      let at = token.alias;
      while (at && !turned.has(at)) at = byPath.get(at)?.alias;
      const value = turned.get(token.path) ?? (at ? turned.get(at) : undefined);
      return value ? ({ ...token, value } as Token) : token;
    };
    return { ...each, tokens: each.tokens.map(follow), components: each.components.map(follow) };
  };
  const kept = KINDS.filter((kind) => {
    const missed = problems(turn([kind]));
    if (missed.length) warn(`kept Material's own ${kind} colours in the mode ${each.mode.name}: harmonized to the primary (${primary}), ${missed[0]!.message}`);
    return !missed.length;
  });
  const result = turn(kept);
  // Two statuses that hold alone could only clash in a pair that reads both; then none is harmonized in the mode.
  const together = problems(result);
  if (!together.length) return result;
  warn(`kept Material's own status colours in the mode ${each.mode.name}: harmonized together (${kept.join(", ")}), ${together[0]!.message}`);
  return each;
};

// Each build's family, harmonized once: the md-sys and material outputs and studio's render all read it. Two outputs
// with different blends harmonize apart, and each warning is said once a build all the same.
const done = new WeakMap<Permutation[], Permutation[]>();
const said = new WeakMap<Permutation[], Set<string>>();

/**
 * Each resolution with its status colours harmonized to the primary of the same mode in `theme` (the family before the
 * blend), wherever the theme's contrast rules hold.
 */
export const harmonize = (permutations: Permutation[], theme: Permutation[], checks: Checks, warn: (message: string) => void): Permutation[] => {
  const cached = done.get(permutations);
  if (cached) return cached;
  if (!said.has(theme)) said.set(theme, new Set());
  const once = (message: string) => {
    if (said.get(theme)!.has(message)) return;
    said.get(theme)!.add(message);
    warn(message);
  };
  const result = permutations.map((each) => {
    const own = theme.find((other) => other.mode.name === each.mode.name);
    if (!own) throw new Error(`material: the theme's family has no mode ${each.mode.name} to harmonize to`);
    return harmonized(each, own, checks, once);
  });
  done.set(permutations, result);
  return result;
};

/** The paths harmonizing may move: every status role, and each token that harmonizing changed in some mode. */
export const harmonizedPaths = (before: Permutation[], after: Permutation[]): Set<string> => new Set(after.flatMap((each, at) => {
  const was = new Map(before[at]!.tokens.map((token) => [token.path, JSON.stringify(token.value)]));
  return each.tokens.filter((token) => STATUS.test(token.path) || was.get(token.path) !== JSON.stringify(token.value)).map((token) => token.path);
}));
