// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What the apple base adds as a design system (docs/addons.md, "Design systems"): a renderer that draws the component
// spec as iOS controls (render.ts) on the theme's roles as iOS's blend adapts them, and the increased-contrast check.
// The apple addon writes no files. The blend (`platforms.ios` in the config,
// docs/blend.md) says, part by part, whether the page takes Apple's values or keeps the theme's; the core applies it and
// hands the result over (`context.platforms.ios`). The core's resolver document has one modifier, the mode, and the
// resolver spec bars a modifier from reading another's, so a blend is applied over each mode's resolved tokens rather
// than as resolver sets.
import { ROLES, type Check, type ContrastException, type ContrastPair, type OutputContext, type Permutation, type RenderedPage, type SystemContext, type Token, type TokenValues } from "breacan";
import { contrast } from "breacan/color";
import { cssValue, stylesheet } from "breacan/css";
import { fromApple, increased } from "./contrast.ts";
import { anatomyTable, page, type Change } from "./render.ts";

/** The options the apple addon no longer takes, each with what to write instead. */
export const REMOVED = {
  // A string quoted, any other value by its key alone, so the line holds for any value.
  path: (given: Record<string, unknown>) => `remove ${typeof given.path === "string" ? `path: ${JSON.stringify(given.path)}` : "path"} from the "@breacan/apple" options: Apple is a design system, which writes no files; studio draws its page on iOS, so switch iOS on if no output runs there, under platforms in breacan.config.ts: platforms: { ios: "theme" }`,
  look: 'set iOS\'s blend instead, under platforms in breacan.config.ts: platforms: { ios: "branded" }, or run breacan blend ios branded (docs/blend.md)',
  dial: 'set iOS\'s blend instead, under platforms in breacan.config.ts: "apple" for the old native, "tinted", "branded", or "theme" for the old signature (docs/blend.md)',
  keep: 'set iOS\'s blend instead, under platforms in breacan.config.ts, naming the part as theme: platforms: { ios: "apple, type=theme" } (docs/blend.md)',
  take: 'set iOS\'s blend instead, under platforms in breacan.config.ts, naming the part as apple: platforms: { ios: "theme, type=apple" } (docs/blend.md)',
};

const solid = (token: Token | undefined, role: string, mode: string) => {
  const css = token ? cssValue(token) : "";
  if (!/^#[0-9a-f]{6}$/i.test(css)) throw new Error(`apple: in mode ${mode}, ${role} is ${css || "unset"}, and the renderer holds it to a contrast ratio, which needs a solid colour`);
  return css;
};

/** A pair that does not read: its message, the foreground, background and mode it was read in, and the rule it breaks. */
export interface Unread { message: string; token: string; bg: string; mode: string; rule: "pair" | "floor" }

/** The theme's required pairs, held on the blend's tokens where they have both. */
export const pairProblems = (tokens: Token[], mode: string, at: string, pairs: ContrastPair[]): Unread[] => {
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  return pairs.filter(({ fg, bg }) => byPath.has(fg) && byPath.has(bg)).flatMap(({ fg, bg, min }) => {
    const ratio = contrast(solid(byPath.get(fg), fg, mode), solid(byPath.get(bg), bg, mode));
    return ratio >= min ? [] : [{ message: `${fg} reads ${ratio.toFixed(2)}:1 on ${bg}, below the ${min}:1 that the required pair needs (mode ${mode}, ${at})`, token: fg, bg, mode, rule: "pair" as const }];
  });
};

/**
 * The roles' contrast pairs, held on the blend's tokens: the page draws text on Apple's surfaces with the theme's tint.
 * A theme's [contrast] exception lowers its pair's floor here as in the core's own check, and the pairs it requires
 * (its kit's included) hold here too, where the blend's tokens have both.
 */
export const readsProblems = (tokens: Token[], mode: string, at: string, exceptions: ContrastException[] = [], pairs: ContrastPair[] = []): Unread[] => {
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  return [...pairProblems(tokens, mode, at, pairs), ...ROLES.flatMap((role) => {
    if (!role.contrast || role.optional) return [];
    const fore = solid(byPath.get(role.path), role.path, mode);
    return role.contrast.on.flatMap((on) => {
      const ratio = contrast(fore, solid(byPath.get(on), on, mode));
      const floor = exceptions.find((each) => each.fg === role.path && each.bg === on)?.min ?? role.contrast!.ratio;
      return ratio >= floor ? [] : [{ message: `${role.path} reads ${ratio.toFixed(2)}:1 on ${on}, below ${floor}:1 (mode ${mode}, ${at})`, token: role.path, bg: on, mode, rule: "floor" as const }];
    });
  })];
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

type Context = OutputContext<unknown>;

// iOS's blend: the base's renderer and check get it whenever iOS is on, and run only then.
const iosOf = ({ platforms }: Context) => platforms.ios ?? fail("the core gave the apple system no iOS blend");

// Each mode at increased contrast, and what does not read there: the theme's roles on Apple's increased-contrast colours.
const atIncreased = (context: Context) => {
  const ios = iosOf(context);
  const at = `ios ${ios.blend}`;
  const modes = ios.permutations.map((permutation) => ({ permutation, tokens: permutation.tokens }));
  const more = modes.map((each) => ({ ...each, tokens: increased(each.tokens, each.permutation.mode.scheme === "dark") }));
  const problems = more.flatMap(({ permutation, tokens }) => readsProblems(tokens, permutation.mode.name, `${at} at increased contrast`, context.theme.contrast, context.theme.pairs));
  return { modes, more, problems };
};

/**
 * HIG Color asks for "an increased contrast option for each variant"
 * (https://developer.apple.com/design/human-interface-guidelines/color, "System colors"), so the theme's roles must read
 * on Apple's increased-contrast colours in every mode. A design system's own check: a problem stops `breacan build`
 * before it writes anything and fails `breacan check`; with iOS off, it does not run.
 */
export const increasedContrast: Check<unknown> = {
  name: "increased-contrast",
  // A role's floor and a required pair may name one pair in one mode, so each problem's place says which rule it breaks.
  // iOS may follow another system, such as Material: with no colour of Apple's in its blend, Apple has nothing to hold.
  run: (context) => !iosOf(context).permutations.some(({ tokens }) => tokens.some(fromApple)) ? [] : atIncreased(context).problems.map(({ message, token, bg, mode, rule }) => ({ message: `${message}. Set the theme's roles to read on Apple's increased-contrast colours.`, platform: "ios", token, bg, mode, at: rule })),
};

// The page sets every variable in each mode block, since its increased-contrast block, nested in a query over the
// others, must win entirely (`whole`).
const variables = (modes: { permutation: Permutation; tokens: Token[] }[]) => stylesheet(modes.map(({ permutation, tokens }) => ({ ...permutation, tokens })), { whole: true });

/** The page: the gallery and the screens in iOS's blend, with the list of what it changed. Where the theme does not
 * read at increased contrast, the page fails as the check does, so studio says why. */
export const render = (context: SystemContext<unknown>): RenderedPage => {
  // Apple's own resolution, for its mapping's SwiftUI symbols: the core resolves it for its renderer whichever system
  // the platform follows, so a system that extends Apple, whose own mapping is empty, still gets Apple's symbols. The
  // values drawn are the platform's own family, in `platforms.ios`.
  const family = context.systems.apple ?? fail("the apple system's resolution is missing from its context");
  const changes = iosOf(context).changes.map((each) => ({ ...each, symbol: family.mapping[each.path]?.symbols?.swiftui }));
  const { modes, more, problems } = atIncreased(context);
  if (problems.length) throw new Error(`apple: ${problems.map((each) => each.message).join("; ")}. Set the theme's roles to read on Apple's increased-contrast colours.`);
  const drawn = (each: (typeof modes)[number]) => ({ ...each, tokens: withStandIn(each.tokens) });
  const css = `${variables(modes.map(drawn))}@media (prefers-contrast: more) {\n${variables(more.map(drawn))}}`;
  return { html: page({ name: context.theme.name, variables: css, changes }), anatomy: anatomyTable() };
};
const fail = (message: string): never => { throw new Error(`apple: ${message}`); };
