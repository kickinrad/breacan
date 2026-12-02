// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// React Native / Expo output: the theme's values as one typed TypeScript file, for every mode: `tokens` and `textStyles`
// by mode, from the theme's own resolutions. A theme that declares the platform bases `apple` or `material` (a
// `[platform.apple]` table) also gets `themes`, by native platform (`ios`, `android`) and mode, each from that platform's
// own resolutions in that platform's Look (`iosLook`, `androidLook`; docs/look.md), so it holds the platform's own
// tokens. A platform it has no native name for is skipped with a warning.
// CSS-only shadows and Material's component defaults stay out; the rest keep their DTCG path as a nested object.
import { LOOK_DEFAULT, defineAddon, defineOutput, type OutputContext, type Permutation, type Token } from "breacan";
import { cssTypography, cssValue } from "breacan/css";

// Each platform's theme has its own Look, so each has its own option.
const look = (language: string, name: string) => ({ type: "string", description: `The Look of the ${name} theme: a preset (${language}, tinted, branded or yours), then any part that differs, such as "branded, colour=${language}" (docs/look.md).`, default: LOOK_DEFAULT }) as const;
const options = {
  path: { type: "string", description: "The TypeScript file to write, from the project root; it must end in .ts.", default: "ports/react-native/tokens.ts" },
  iosLook: look("apple", "ios"),
  androidLook: look("material", "android"),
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

// The native platform each platform base is: Apple's is iOS, Material's Android.
const NATIVE: Record<string, string> = { apple: "ios", material: "android" };

const fail = (message: string): never => { throw new Error(`react-native: ${message}`); };

const write = ({ permutations, platforms, looks, options: { path }, warn }: OutputContext<{ path: string }>) => {
  if (!path.endsWith(".ts")) throw new Error("react-native: path must end in .ts");
  const tokens: Record<string, Tree> = {};
  const styles: Record<string, Tree> = {};
  for (const { mode, tokens: resolved } of permutations as Permutation[]) {
    tokens[mode.name] = tokenTree(resolved);
    styles[mode.name] = textStyles(resolved);
  }
  const themes: Record<string, Record<string, { tokens: Tree; textStyles: Tree }>> = {};
  for (const name of Object.keys(platforms)) {
    // A platform React Native has no name for is left out, with a warning: the theme declares it for another output.
    if (!Object.hasOwn(NATIVE, name)) { warn(`the platform ${JSON.stringify(name)} has no React Native name (apple is ios, material is android), so it is left out of themes`); continue; }
    // A platform's theme is its family in the Look of its option, which has a default, so the core always gives it.
    const own = (looks[name] ?? fail(`the core gave no Look for the platform ${name}`)).permutations;
    for (const { mode, tokens: resolved } of own) (themes[NATIVE[name]] ??= {})[mode.name] = { tokens: tokenTree(resolved), textStyles: textStyles(resolved) };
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
export default defineAddon({ name: "@breacan/react-native", parts: [defineOutput({ name: "react-native", title: "React Native", group: "apps", summary: "One typed file of the theme's values for a React Native or Expo app.", options, looks: { iosLook: "apple", androidLook: "material" }, write })] });
