// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// React Native / Expo output: one typed TypeScript file for each of iOS and Android that is on, `tokens.ios.ts` and
// `tokens.android.ts`, both exporting `tokens` and `textStyles` by mode. A file holds the family of the design system
// its platform follows, or of the foundation, with the platform's setting applied (`platforms.ios` in the config;
// docs/settings.md).
// CSS-only shadows and Material's component defaults stay out; the rest keep their DTCG path as a nested object.
import { posix } from "node:path";
import { defineAddon, defineOutput, type OutputContext, type Permutation, type Token } from "breacan";
import { cssTypography, cssValue } from "breacan/css";

const options = {
  path: { type: "string", description: "The folder for tokens.ios.ts and tokens.android.ts, from the project root.", default: "ports/react-native" },
} as const;
const moved = (platform: string) => `set ${platform}'s setting instead, under platforms in breacan.config.ts: platforms: { ${platform}: "branded" }, or run breacan look ${platform} branded (docs/settings.md)`;
const removed = { iosLook: moved("ios"), androidLook: moved("android") };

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

const moduleOf = (permutations: Permutation[]): string => {
  const tokens: Record<string, Tree> = {};
  const styles: Record<string, Tree> = {};
  for (const { mode, tokens: resolved } of permutations) {
    tokens[mode.name] = tokenTree(resolved);
    styles[mode.name] = textStyles(resolved);
  }
  return [
    "// Dimensions are React Native points (a rem is 16), durations are milliseconds, and font families name the first installed face.",
    `export const tokens = ${JSON.stringify(tokens, null, 2)} as const;`,
    `export const textStyles = ${JSON.stringify(styles, null, 2)} as const;`,
    "export type ThemeMode = keyof typeof tokens;",
    "export type ThemeTokens = (typeof tokens)[ThemeMode];",
    "",
  ].join("\n");
};

// `platforms` holds only the platforms this output runs on that are on, so one switched off has no file.
const write = ({ platforms, options: { path } }: OutputContext<{ path: string }>) => {
  const folder = 'the folder for tokens.ios.ts and tokens.android.ts, such as "ports/react-native"';
  if (!path.trim()) throw new Error(`react-native: path is empty; name ${folder}`);
  if (/\.ts\/*$/.test(path)) throw new Error(`react-native: path "${path}" names a .ts file; it is ${folder}`);
  return Object.entries(platforms).map(([platform, { permutations }]) => ({ path: posix.join(path, `tokens.${platform}.ts`), content: moduleOf(permutations) }));
};

/** The react-native addon: `addons: [reactNative]` in breacan.config.ts. */
export default defineAddon({ name: "@breacan/react-native", parts: [defineOutput({ name: "react-native", title: "React Native", group: "apps", summary: "A typed file of the theme's values for iOS and for Android, for a React Native or Expo app.", platforms: ["ios", "android"], options, removed, write })] });
