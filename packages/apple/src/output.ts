// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The apple output: it draws the component spec as iOS controls (render.ts) on the theme's roles as its Look adapts
// them, and writes the page and returns it to studio (`render`). The Look (the `look` option, docs/look.md) says, part by
// part, whether the page takes Apple's values or keeps the theme's; the core applies it and hands the result over
// (`context.looks.apple`). The core's resolver document has one modifier, the mode, and the resolver spec bars a modifier
// from reading another's, so a Look is applied over each mode's resolved tokens rather than as resolver sets.
//
// With no `look` set, the page draws the theme's.
import { join } from "node:path";
import { ROLES, type ContrastException, type ContrastPair, type OutputContext, type OutputFile, type Permutation, type RenderedPage, type Token, type TokenValues } from "breacan";
import { contrast } from "breacan/color";
import { cssValue, cssVar, withTracking } from "breacan/css";
import { increased } from "./contrast.ts";
import { anatomyTable, page, type Change } from "./render.ts";

export const OPTIONS = {
  path: { type: "string", description: "The folder the apple renderer's files go in, from the project root.", default: "ports/apple" },
  look: { type: "string", description: "The iOS rendering's Look: a preset (apple, tinted, branded or theme), then any part that differs, such as \"branded, colour=apple\" (docs/look.md). With no look set, it draws the theme's." },
} as const;

/** The options the Look replaced, each with what to write instead. */
export const REMOVED = {
  dial: 'set look instead, a preset and any part that differs: "apple" for the old native, "tinted", "branded", or "theme" for the old signature (docs/look.md)',
  keep: 'set look instead, naming the part as theme: "apple, type=theme" (docs/look.md)',
  take: 'set look instead, naming the part as apple: "theme, type=apple" (docs/look.md)',
};

const solid = (token: Token | undefined, role: string, mode: string) => {
  const css = token ? cssValue(token) : "";
  if (!/^#[0-9a-f]{6}$/i.test(css)) throw new Error(`apple: in mode ${mode}, ${role} is ${css || "unset"}, and the renderer holds it to a contrast ratio, which needs a solid colour`);
  return css;
};

/** The theme's required pairs, held on the Look's tokens where they have both. */
export const pairProblems = (tokens: Token[], mode: string, at: string, pairs: ContrastPair[]): string[] => {
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  return pairs.filter(({ fg, bg }) => byPath.has(fg) && byPath.has(bg)).flatMap(({ fg, bg, min }) => {
    const ratio = contrast(solid(byPath.get(fg), fg, mode), solid(byPath.get(bg), bg, mode));
    return ratio >= min ? [] : [`${fg} reads ${ratio.toFixed(2)}:1 on ${bg}, below the ${min}:1 that the required pair needs (mode ${mode}, ${at})`];
  });
};

/**
 * The roles' contrast pairs, held on the Look's tokens: the page draws text on Apple's surfaces with the theme's tint.
 * A theme's [contrast] exception lowers its pair's floor here as in the core's own check, and the pairs it requires
 * (its kit's included) hold here too, where the Look's tokens have both.
 */
export const readsProblems = (tokens: Token[], mode: string, at: string, exceptions: ContrastException[] = [], pairs: ContrastPair[] = []): string[] => {
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  return [...pairProblems(tokens, mode, at, pairs), ...ROLES.flatMap((role) => {
    if (!role.contrast || role.optional) return [];
    const fore = solid(byPath.get(role.path), role.path, mode);
    return role.contrast.on.flatMap((on) => {
      const ratio = contrast(fore, solid(byPath.get(on), on, mode));
      const floor = exceptions.find((each) => each.fg === role.path && each.bg === on)?.min ?? role.contrast!.ratio;
      return ratio >= floor ? [] : [`${role.path} reads ${ratio.toFixed(2)}:1 on ${on}, below ${floor}:1 (mode ${mode}, ${at})`];
    });
  })];
};

// A mode's variables as CSS custom properties, in the form the css output writes: the default mode on :root, each other
// mode under its media query and pinned by [data-theme]. Each block holds every variable, so a later query wins whole.
// Each text style's tracking is a variable of its own beside it, as the css output writes it (`withTracking`).
const variables = (modes: { permutation: Permutation; tokens: Token[] }[]) => {
  const block = ({ permutation, tokens }: (typeof modes)[number]) => `color-scheme: ${permutation.mode.scheme};\n${withTracking(tokens).map((token) => `  ${cssVar(token)}: ${cssValue(token)};`).join("\n")}`;
  const [first, ...rest] = modes;
  return [
    `:root {\n  ${block(first!)}\n}`,
    ...rest.map((each) => `@media ${each.permutation.mode.media} {\n  :root:not([data-theme]) {\n    ${block(each)}\n  }\n}`),
    ...modes.map((each) => `[data-theme="${each.permutation.mode.name}"] {\n  ${block(each)}\n}`),
  ].join("\n");
};

// Inter stands in for SF Pro off Apple devices, where `-apple-system` finds no face: SF Pro's licence allows it only in
// mockups of Apple's platforms, not served on the web (https://developer.apple.com/fonts/). A face stack that names
// `-apple-system` takes Inter after it, so an Apple device still draws SF Pro.
const STAND_IN = "Inter";
const standIn = (family: unknown) => (Array.isArray(family) && family.includes("-apple-system") && !family.includes(STAND_IN)
  ? family.flatMap((face) => (face === "-apple-system" ? [face, STAND_IN] : [face])) : family);
const withStandIn = (tokens: Token[]): Token[] => tokens.map((token): Token => {
  if (token.type === "fontFamily") return { ...token, value: standIn(token.value) as TokenValues["fontFamily"] };
  if (token.type === "typography") return { ...token, value: { ...(token.value as object), fontFamily: standIn((token.value as { fontFamily: unknown }).fontFamily) } };
  return token;
});

type Context = OutputContext<{ path: string; look?: string }>;

// Each mode's tokens as the Look gives them, with what it changed.
const adapted = ({ platforms, looks }: Context) => {
  const family = platforms.apple ?? fail("the apple platform's resolution is missing from the output's context");
  const look = looks.apple;
  const symbol = (path: string) => family.mapping[path]?.symbols?.swiftui;
  if (look) {
    const modes = look.permutations.map((permutation) => ({ permutation, tokens: permutation.tokens }));
    return { modes, at: `look ${look.value}`, changes: look.changes.map((each) => ({ ...each, symbol: symbol(each.path) })) };
  }
  // No look: the theme's, the platform family as the core resolved it.
  return { modes: family.permutations.map((permutation) => ({ permutation, tokens: permutation.tokens })), at: "look theme", changes: [] };
};

/** The page: the gallery and the screens in the Look, with the list of what it changed. */
const html = (context: Context): RenderedPage => {
  const { theme } = context;
  const { modes, at, changes } = adapted(context);
  const more = modes.map((each) => ({ ...each, tokens: increased(each.tokens, each.permutation.mode.scheme === "dark") }));
  const moreProblems = more.flatMap(({ permutation, tokens }) => readsProblems(tokens, permutation.mode.name, `${at} at increased contrast`, theme.contrast, theme.pairs));
  if (moreProblems.length) throw new Error(`apple: ${moreProblems.join("; ")}. Set the theme's roles to read on Apple's increased-contrast colours.`);
  const drawn = (each: (typeof modes)[number]) => ({ ...each, tokens: withStandIn(each.tokens) });
  const css = `${variables(modes.map(drawn))}\n@media (prefers-contrast: more) {\n${variables(more.map(drawn))}\n}`;
  return { html: page({ name: theme.name, variables: css, changes }), anatomy: anatomyTable() };
};
const fail = (message: string): never => { throw new Error(`apple: ${message}`); };

/** The apple output's files: `index.html`, the iOS rendering of every component and screen in its Look. */
export const write = (context: Context): OutputFile[] => [{ path: join(context.options.path, "index.html"), content: html(context).html }];
export const render = html;
