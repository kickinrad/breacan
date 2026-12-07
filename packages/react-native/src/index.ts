// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// React Native / Expo output: the theme's values as one typed TypeScript file, for every mode: `tokens` and `textStyles`
// by mode, from the theme's own resolutions. Each of iOS and Android that is on and follows a design system (Apple,
// Material) also gets its entry in `themes`, by mode, from that platform's family with its setting applied
// (`platforms.ios` in the config; docs/look.md), so it holds the system's own tokens.
// CSS-only shadows and Material's component defaults stay out; the rest keep their DTCG path as a nested object.
import { defineAddon, defineOutput, type OutputContext, type Permutation, type Token } from "breacan";
import { cssTypography, cssValue } from "breacan/css";

const options = {
  path: { type: "string", description: "The TypeScript file to write, from the project root; it must end in .ts.", default: "ports/react-native/tokens.ts" },
} as const;
const moved = (platform: string) => `set ${platform}'s setting instead, under platforms in breacan.config.ts: platforms: { ${platform}: "branded" }, or run breacan look ${platform} branded (docs/look.md)`;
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

// The platforms whose themes it writes, in order: each that follows a design system (`systems`), not a plain foundation.
const NATIVE = ["ios", "android"] as const;

const write = ({ permutations, systems, platforms, options: { path } }: OutputContext<{ path: string }>) => {
  if (!path.endsWith(".ts")) throw new Error("react-native: path must end in .ts");
  const tokens: Record<string, Tree> = {};
  const styles: Record<string, Tree> = {};
  for (const { mode, tokens: resolved } of permutations as Permutation[]) {
    tokens[mode.name] = tokenTree(resolved);
    styles[mode.name] = textStyles(resolved);
  }
  const themes: Record<string, Record<string, { tokens: Tree; textStyles: Tree }>> = {};
  for (const name of NATIVE) {
    const platform = platforms[name];
    if (!platform || !systems[platform.follows]) continue;
    for (const { mode, tokens: resolved } of platform.permutations) (themes[name] ??= {})[mode.name] = { tokens: tokenTree(resolved), textStyles: textStyles(resolved) };
  }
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
export default defineAddon({ name: "@breacan/react-native", parts: [defineOutput({ name: "react-native", title: "React Native", group: "apps", summary: "One typed file of the theme's values for a React Native or Expo app.", platforms: ["ios", "android"], options, removed, write })] });
