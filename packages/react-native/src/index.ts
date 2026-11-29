// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// React Native / Expo output: the theme's values as one typed TypeScript file, for every mode. A resolution with
// no `platform` input is a mode of the base theme (`tokens` and `textStyles`, by the `mode` input, or the theme's one
// mode when it has no modifier); one with a `platform` (ios, android) is that platform's own (`themes`, by platform,
// then mode). shortcut: the `platform` input is provisional, since no base or theme declares platforms yet; rename it
// with the dial (task 13).
// CSS-only shadows and Material's component defaults stay out; the rest keep their DTCG path as a nested object.
import { defineAddon, defineOutput, type OutputContext, type Permutation, type Token } from "breacan";
import { cssTypography, cssValue } from "breacan/css";

const options = {
  path: { type: "string", description: "The TypeScript file to write, from the project root; it must end in .ts.", default: "ports/react-native/tokens.ts" },
} as const;

// A rem is the web's root font size, 16px by default; em and % depend on a parent React Native does not have.
const REM = 16;
const px = (value: string | number, path: string): number => {
  const match = String(value).match(/^(-?\d+(?:\.\d+)?)(px|rem)$/);
  if (!match) throw new Error(`react-native: ${path} must use px or rem for a React Native point value`);
  return Number(match[1]) * (match[2] === "rem" ? REM : 1);
};
const ms = (value: string, path: string): number => {
  const match = value.match(/^(-?\d+(?:\.\d+)?)(ms|s)$/);
  if (!match) throw new Error(`react-native: ${path} must use ms or s`);
  return Number(match[1]) * (match[2] === "s" ? 1000 : 1);
};
const face = (value: string): string => value.split(",")[0].trim().replace(/^['"]|['"]$/g, "");

const native = (token: Token): unknown => {
  switch (token.type) {
    case "dimension": return px(cssValue(token), token.path);
    case "duration": return ms(String(cssValue(token)), token.path);
    case "fontFamily": return face(String(cssValue(token)));
    case "color": case "fontWeight": return cssValue(token);
    default: return token.value;
  }
};

type Tree = Record<string, unknown>;
const tokenTree = (tokens: Token[]): Tree => {
  const root: Tree = Object.create(null);
  for (const token of [...tokens].sort((a, b) => a.path.localeCompare(b.path))) {
    if (token.type === "shadow" || token.type === "typography" || token.path.startsWith("md.comp.")) continue;
    let node = root;
    for (const segment of token.segments.slice(0, -1)) node = (node[segment] ??= Object.create(null)) as Tree;
    node[token.segments.at(-1)!] = native(token);
  }
  return root;
};

// A unitless line height is a multiple of the font size, which React Native has no form for: it takes points.
const textStyles = (tokens: Token[]): Tree => Object.fromEntries(tokens.flatMap((token) => {
  if (token.type !== "typography" || !token.path.startsWith("type.")) return [];
  const style = cssTypography(token.value);
  const fontSize = px(style.fontSize, `${token.path}.fontSize`);
  const lineHeight = typeof style.lineHeight === "number" || /^\d*\.?\d+$/.test(style.lineHeight)
    ? Math.round(fontSize * Number(style.lineHeight) * 100) / 100 : px(style.lineHeight, `${token.path}.lineHeight`);
  return [[token.segments.slice(1).join("."), {
    fontFamily: face(String(style.fontFamily)), fontSize, fontWeight: String(style.fontWeight), lineHeight,
    letterSpacing: px(style.letterSpacing, `${token.path}.letterSpacing`),
  }]];
}));

const write = ({ theme: { modes }, permutations, options: { path } }: OutputContext<{ path: string }>) => {
  if (!path.endsWith(".ts")) throw new Error("react-native: path must end in .ts");
  const tokens: Record<string, Tree> = {};
  const styles: Record<string, Tree> = {};
  const themes: Record<string, Record<string, { tokens: Tree; textStyles: Tree }>> = {};
  const seen = new Set<string>();
  for (const { input, tokens: resolved } of permutations as Permutation[]) {
    const mode = input.mode ?? modes[0].name;
    const key = `${input.platform ?? ""}/${mode}`;
    if (seen.has(key)) throw new Error(`react-native: two resolutions are both ${input.platform ? `platform ${input.platform}, ` : ""}mode ${mode}; each needs a mode and platform of its own`);
    seen.add(key);
    if (input.platform === undefined) {
      tokens[mode] = tokenTree(resolved);
      styles[mode] = textStyles(resolved);
    } else {
      (themes[input.platform] ??= {})[mode] = { tokens: tokenTree(resolved), textStyles: textStyles(resolved) };
    }
  }
  if (Object.keys(tokens).length === 0) throw new Error("react-native: the theme resolves only for platforms; it needs a resolution with no platform");
  const content = [
    "// Dimensions are React Native points (a rem is 16), durations are milliseconds, and font families name the first installed face.",
    `export const tokens = ${JSON.stringify(tokens, null, 2)} as const;`,
    `export const textStyles = ${JSON.stringify(styles, null, 2)} as const;`,
    "export type ThemeMode = keyof typeof tokens;",
    "export type ThemeTokens = (typeof tokens)[ThemeMode];",
    ...(Object.keys(themes).length ? [
      `export const themes = ${JSON.stringify(themes, null, 2)} as const;`,
      "export type ThemePlatform = keyof typeof themes;",
      "export type Theme = (typeof themes)[ThemePlatform][ThemeMode];",
    ] : []),
    "",
  ].join("\n");
  return [{ path, content }];
};

/** The react-native addon: `addons: [reactNative]` in breacan.config.ts. */
export default defineAddon({ name: "@breacan/react-native", parts: [defineOutput({ name: "react-native", options, write })] });
