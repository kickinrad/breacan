// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The apple output: it writes a page that draws the component spec as iOS controls (render.ts), on the theme's roles
// as the dial adapts them. The dial says, foundation by foundation, whether Apple keeps the theme's values or takes
// its own (docs/platforms.md has the 0.x dial). The core's resolver document has one modifier, the mode, and the
// resolver spec bars a modifier from reading another's values, so the dial is applied here instead: over each mode's
// resolved tokens, as an alias-only layer that replaces a token with Apple's value for the same role and adds none.
import { join } from "node:path";
import { ROLES, type OutputContext, type OutputFile, type Permutation, type Token } from "breacan";
import { contrast } from "breacan/color";
import { cssValue, cssVar } from "breacan/css";
import { page } from "./render.ts";
import { appleValues } from "./values.ts";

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

/** One mode's tokens with Apple's values in the foundations the dial takes, and the theme's elsewhere. */
export const dialled = (tokens: Token[], dark: boolean, level: Level, takes: Record<string, boolean>): Token[] => {
  const native = appleValues(dark);
  return tokens.map((token) => {
    const foundation = foundationOf(token.path);
    const apple = native.get(token.path);
    if (!foundation || !apple || !takes[foundation] || (level !== "signature" && TINT.test(token.path))) return token;
    const { alias: _alias, ...rest } = token;
    return { ...rest, type: apple.type, value: apple.value } as Token;
  });
};

const solid = (token: Token | undefined, role: string, mode: string) => {
  const css = token ? cssValue(token) : "";
  if (!/^#[0-9a-f]{6}$/i.test(css)) throw new Error(`apple: in mode ${mode}, ${role} is ${css || "unset"}, and the renderer holds it to a contrast ratio, which needs a solid colour`);
  return css;
};

/** The roles' contrast pairs, held on the dialled tokens: the page draws text on Apple's surfaces with the theme's tint. */
export const readsProblems = (tokens: Token[], mode: string, at: string): string[] => {
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  return ROLES.flatMap((role) => {
    if (!role.contrast || role.optional) return [];
    const fore = solid(byPath.get(role.path), role.path, mode);
    return role.contrast.on.flatMap((on) => {
      const ratio = contrast(fore, solid(byPath.get(on), on, mode));
      return ratio >= role.contrast!.ratio ? [] : [`${role.path} reads ${ratio.toFixed(2)}:1 on ${on}, below ${role.contrast!.ratio}:1 (mode ${mode}, ${at})`];
    });
  });
};

// A mode's variables as CSS custom properties, in the form the css output writes: the default mode on :root, each other
// mode under its media query and pinned by [data-theme]. Each block holds every variable, so a later query wins whole.
const variables = (modes: { permutation: Permutation; tokens: Token[] }[]) => {
  const block = ({ permutation, tokens }: (typeof modes)[number]) => `color-scheme: ${permutation.mode.scheme};\n${tokens.map((token) => `  ${cssVar(token)}: ${cssValue(token)};`).join("\n")}`;
  const [first, ...rest] = modes;
  return [
    `:root {\n  ${block(first!)}\n}`,
    ...rest.map((each) => `@media ${each.permutation.mode.media} {\n  :root:not([data-theme]) {\n    ${block(each)}\n  }\n}`),
    ...modes.map((each) => `[data-theme="${each.permutation.mode.name}"] {\n  ${block(each)}\n}`),
  ].join("\n");
};

/** The apple output's files: `index.html`, the iOS rendering of every component and screen at the dial. */
export const write = ({ theme, permutations, options }: OutputContext<{ path: string; dial: string; keep: string; take: string }>): OutputFile[] => {
  const { level, takes } = readDial(options.dial, options.keep, options.take);
  const modes = permutations.map((permutation) => ({ permutation, tokens: dialled(permutation.tokens, permutation.mode.scheme === "dark", level, takes) }));
  const problems = modes.flatMap(({ permutation, tokens }) => readsProblems(tokens, permutation.mode.name, `dial ${options.dial}`));
  if (problems.length) throw new Error(`apple: ${problems.join("; ")}. Keep colour from the theme with dial tinted, or set the theme's roles to read on Apple's.`);
  const taking = Object.entries(takes).filter(([, takes]) => takes).map(([name]) => name);
  const note = `Dial ${level}: Apple's ${taking.length ? taking.join(", ") : "nothing"}, the theme's ${Object.keys(FOUNDATIONS).filter((name) => !takes[name]).join(", ") || "nothing"}.`;
  return [{ path: join(options.path, "index.html"), content: page({ name: theme.name, variables: variables(modes), note }) }];
};
