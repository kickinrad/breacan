// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The apple output: it draws the component spec as iOS controls (render.ts) on the theme's roles as the dial adapts
// them, and writes the page and returns it to studio (`render`). The dial says, foundation by foundation, whether Apple
// keeps the theme's values or takes its own (docs/platforms.md has the 0.x dial). The core's resolver document has one
// modifier, the mode, and the resolver spec bars a modifier from reading another's, so the dial is applied here instead:
// over each mode's resolved tokens, as an alias-only layer that replaces a value the base chain gave with Apple's value
// for the same role (read from the output's `platform: "apple"` family) and never a value the theme set.
import { join } from "node:path";
import { ROLES, type ContrastException, type ContrastPair, type Mapping, type OutputContext, type OutputFile, type Permutation, type RenderedPage, type Token } from "breacan";
import { contrast } from "breacan/color";
import { cssValue, cssVar, withTracking } from "breacan/css";
import { increased } from "./contrast.ts";
import { anatomyTable, page, type Change } from "./render.ts";

export const LEVELS = ["native", "tinted", "branded", "signature"] as const;
type Level = (typeof LEVELS)[number];

/** Each foundation and the role groups it owns. A foundation's setting moves that foundation's roles and nothing else. */
export const FOUNDATIONS: Record<string, string[]> = {
  colour: ["color", "state"],
  type: ["type", "font"],
  shape: ["corner"],
  spacing: ["space", "size", "density"],
  motion: ["motion"],
  elevation: ["elevation"],
  icons: ["icon"],
};
// The foundations each level keeps from the theme: Native follows Apple, Tinted keeps only colour, Branded keeps colour,
// type and shape, and Signature keeps the whole look.
const KEEPS: Record<Level, string[]> = { native: [], tinted: ["colour"], branded: ["colour", "type", "shape"], signature: Object.keys(FOUNDATIONS) };
// The tint: the accent family and what reads in it. Below Signature it stays the theme's even where Apple's colours are
// taken, so Apple's own controls carry the brand's tint.
const TINT = /^color\.(on-)?accent\.|^color\.text\.accent$|^color\.focus$/;

export const OPTIONS = {
  path: { type: "string", description: "The folder the apple renderer's files go in, from the project root.", default: "ports/apple" },
  dial: { type: "string", description: `How much of the theme's look the iOS rendering keeps: ${LEVELS.join(", ")}.`, default: "native" },
  keep: { type: "string", description: `Foundations to keep from the theme whatever the dial says, comma-separated: ${Object.keys(FOUNDATIONS).join(", ")}.`, default: "" },
  take: { type: "string", description: "Foundations to take from Apple whatever the dial says, comma-separated.", default: "" },
} as const;

const foundationOf = (path: string) => Object.entries(FOUNDATIONS).find(([, groups]) => groups.includes(path.split(".")[0]!))?.[0];

const listed = (option: string, value: string) => {
  const names = value.split(",").map((name) => name.trim()).filter(Boolean);
  const unknown = names.filter((name) => !FOUNDATIONS[name]);
  if (unknown.length) throw new Error(`apple: option ${option} names ${unknown.join(", ")}, which is not a foundation; the foundations are ${Object.keys(FOUNDATIONS).join(", ")}`);
  return names;
};

/** The dial as the foundations Apple takes: true for each foundation whose values are Apple's. */
export const readDial = (dial: string, keep = "", take = ""): { level: Level; takes: Record<string, boolean> } => {
  if (!LEVELS.includes(dial as Level)) throw new Error(`apple: option dial must be one of ${LEVELS.join(", ")}, not ${JSON.stringify(dial)}`);
  const [kept, taken] = [listed("keep", keep), listed("take", take)];
  const both = kept.filter((name) => taken.includes(name));
  if (both.length) throw new Error(`apple: options keep and take both name ${both.join(", ")}`);
  const takes = Object.fromEntries(Object.keys(FOUNDATIONS).map((name) => [name, taken.includes(name) || (!kept.includes(name) && !KEEPS[dial as Level].includes(name))]));
  return { level: dial as Level, takes };
};


/**
 * One mode's tokens with Apple's values in the foundations the dial takes. It replaces only a value that came from the
 * base chain (`setBy: "base"`), never one the theme or an input set, and only with a value Apple's own base gives the role
 * (a token of Apple's family whose set is `apple`). Each replacement is listed in `changes`.
 */
export const dialled = (tokens: Token[], apple: Token[], mode: string, level: Level, takes: Record<string, boolean>, symbols: Mapping = {}): { tokens: Token[]; changes: Change[] } => {
  // A theme with several modes names the base's set `apple.<mode>` (a part name has no `.`), and one mode names it `apple`.
  const native = new Map(apple.filter((token) => token.set === "apple" || token.set.startsWith("apple.")).map((token) => [token.path, token]));
  const changes: Change[] = [];
  const out = tokens.map((token) => {
    const foundation = foundationOf(token.path);
    const own = native.get(token.path);
    if (!foundation || !own || !takes[foundation] || token.setBy !== "base" || (level !== "signature" && TINT.test(token.path))) return token;
    const [from, to] = [cssValue(token), cssValue(own)];
    if (from === to) return token;
    changes.push({ mode, path: token.path, from, to, symbol: symbols[token.path]?.symbols?.swiftui });
    const { alias: _alias, ...rest } = token;
    return { ...rest, type: own.type, value: own.value, set: own.set } as Token;
  });
  return { tokens: out, changes };
};

const solid = (token: Token | undefined, role: string, mode: string) => {
  const css = token ? cssValue(token) : "";
  if (!/^#[0-9a-f]{6}$/i.test(css)) throw new Error(`apple: in mode ${mode}, ${role} is ${css || "unset"}, and the renderer holds it to a contrast ratio, which needs a solid colour`);
  return css;
};

/** The theme's required pairs, held on the dialled tokens where they have both. */
export const pairProblems = (tokens: Token[], mode: string, at: string, pairs: ContrastPair[]): string[] => {
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  return pairs.filter(({ fg, bg }) => byPath.has(fg) && byPath.has(bg)).flatMap(({ fg, bg, min }) => {
    const ratio = contrast(solid(byPath.get(fg), fg, mode), solid(byPath.get(bg), bg, mode));
    return ratio >= min ? [] : [`${fg} reads ${ratio.toFixed(2)}:1 on ${bg}, below the ${min}:1 that [[contrast.pairs]] requires (mode ${mode}, ${at})`];
  });
};

/**
 * The roles' contrast pairs, held on the dialled tokens: the page draws text on Apple's surfaces with the theme's tint.
 * A theme's [contrast] exception lowers its pair's floor here as in the core's own check, and the pairs it requires
 * (its kit's included) hold here too, where the dialled tokens have both.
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
const withStandIn = (tokens: Token[]): Token[] => tokens.map((token) => {
  if (token.type === "fontFamily") return { ...token, value: standIn(token.value) as Token["value"] };
  if (token.type === "typography") return { ...token, value: { ...(token.value as object), fontFamily: standIn((token.value as { fontFamily: unknown }).fontFamily) } };
  return token;
});

type Context = OutputContext<{ path: string; dial: string; keep: string; take: string }>;

/** The page: the gallery and the screens at the dial, with the list of what the dial changed. */
const html = ({ theme, permutations, platforms, options }: Context): RenderedPage => {
  const { level, takes } = readDial(options.dial, options.keep, options.take);
  const family = platforms.apple ?? fail("the apple platform's resolution is missing from the output's context");
  const modes = permutations.map((permutation) => {
    const apple = family.permutations.find((each) => each.mode.name === permutation.mode.name) ?? fail(`the platform apple has no mode ${permutation.mode.name}`);
    return { permutation, ...dialled(permutation.tokens, apple.tokens, permutation.mode.name, level, takes, family.mapping) };
  });
  const problems = modes.flatMap(({ permutation, tokens }) => readsProblems(tokens, permutation.mode.name, `dial ${options.dial}`, theme.contrast, theme.pairs));
  if (problems.length) throw new Error(`apple: ${problems.join("; ")}. Keep colour from the theme with dial tinted, or set the theme's roles to read on Apple's.`);
  const taking = Object.entries(takes).filter(([, takes]) => takes).map(([name]) => name);
  const note = `Dial ${level}: Apple's ${taking.length ? taking.join(", ") : "nothing"}, the theme's ${Object.keys(FOUNDATIONS).filter((name) => !takes[name]).join(", ") || "nothing"}. It changes only values the base chain gave, never one the theme set.`;
  const more = modes.map((each) => ({ ...each, tokens: increased(each.tokens, each.permutation.mode.scheme === "dark") }));
  const moreProblems = more.flatMap(({ permutation, tokens }) => readsProblems(tokens, permutation.mode.name, `dial ${options.dial} at increased contrast`, theme.contrast, theme.pairs));
  if (moreProblems.length) throw new Error(`apple: ${moreProblems.join("; ")}. Set the theme's roles to read on Apple's increased-contrast colours.`);
  const drawn = (each: (typeof modes)[number]) => ({ ...each, tokens: withStandIn(each.tokens) });
  const css = `${variables(modes.map(drawn))}\n@media (prefers-contrast: more) {\n${variables(more.map(drawn))}\n}`;
  return { html: page({ name: theme.name, variables: css, note, changes: modes.flatMap(({ changes }) => changes) }), anatomy: anatomyTable() };
};
const fail = (message: string): never => { throw new Error(`apple: ${message}`); };

/** The apple output's files: `index.html`, the iOS rendering of every component and screen at the dial. */
export const write = (context: Context): OutputFile[] => [{ path: join(context.options.path, "index.html"), content: html(context).html }];
export const render = html;
