// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan/css`: a token as CSS, for outputs that write stylesheets.
import type { AnatomySelector, Permutation, Token, TokenValues } from "./addon.ts";
import { kebab, scalar, typography } from "./resolve.mjs";

/** The custom property's name, such as `--color-surface-default`. */
export const cssVar = (token: Pick<Token, "segments">): string => `--${kebab(token.segments)}`;

/** The token's value as a CSS scalar, such as `#fbf7f0` or `4px`. */
export const cssValue = (token: Pick<Token, "type" | "value">): string => String(scalar(token.type, token.value));

/** A typography token's fields as CSS: `fontFamily`, `fontSize`, `fontWeight`, `lineHeight` and `letterSpacing`. It fails on a missing field. */
export const cssTypography = (value: TokenValues["typography"]): Record<"fontFamily" | "fontSize" | "fontWeight" | "lineHeight" | "letterSpacing", string | number> => typography(value);

/** A px or rem length such as `0.1rem`: its number and its unit. */
export const LENGTH = /^(-?\d*\.?\d+)(px|rem)$/;

/** A text style's letter-spacing as a DTCG dimension: a length string such as `0.1rem` becomes `{ value, unit }`; a dimension stays. It fails on anything else. */
const trackingOf = (path: string, spacing: unknown): TokenValues["dimension"] => {
  const match = typeof spacing === "string" ? spacing.match(LENGTH) : undefined;
  if (match) return { value: Number(match[1]), unit: match[2] as "px" | "rem" };
  if (typeof spacing === "object" && spacing !== null && "value" in spacing && "unit" in spacing) return spacing as TokenValues["dimension"];
  throw new Error(`${path}: letterSpacing must be a px or rem length such as "0.1rem" or a dimension, not ${JSON.stringify(spacing)}`);
};

/** The tokens with each text style's tracking beside it as a dimension token of its own, `<path>.tracking` (so
 * `--type-body-tracking`), since the CSS `font` shorthand cannot carry letter-spacing. A style that aliases another
 * has its tracking alias the other's. Material's web components keep tracking apart the same way
 * (`--md-sys-typescale-body-large-tracking`, https://m3.material.io/styles/typography/type-scale-tokens). */
export const withTracking = (tokens: Token[]): Token[] => tokens.flatMap((token): Token[] => (token.type !== "typography" ? [token] : [token, {
  ...token, path: `${token.path}.tracking`, segments: [...token.segments, "tracking"], type: "dimension" as const,
  value: trackingOf(token.path, (token.value as TokenValues["typography"]).letterSpacing), ...(token.alias && { alias: `${token.alias}.tracking` }),
}]));

/** One mode as a stylesheet writes it: the mode, and its custom properties by name, `--` included, each with its CSS value. */
export interface ModeDeclarations {
  mode: Permutation["mode"];
  declarations: ReadonlyMap<string, string>;
}

/** How `modeStylesheet` and `stylesheet` write their blocks. */
export interface SheetOptions {
  /** `false` leaves `color-scheme` out, for names laid beside a sheet that sets it; modes that all agree then get :root alone. */
  colorScheme?: boolean;
  /** Every mode block holds every property, not only those that differ, for a sheet nested in a query over another, which must win entirely. */
  whole?: boolean;
}

/**
 * The mode blocks of custom properties, one entry per mode, the default first. The default mode is the :root block.
 * Each other mode is a @media block of its query, on `:root:not([data-theme])`, and each mode is a
 * [data-theme="<mode>"] block that pins it on the root or any element. A mode's block holds every property that differs
 * between modes, as that mode has it, so when two queries match at once the later mode wins entirely, and none is a
 * mix. Without a second mode there is only :root. `stylesheet` writes a family's tokens through it.
 */
export const modeStylesheet = (modes: ModeDeclarations[], options: SheetOptions = {}): string => blocks(modes, (name) => name, options);

// The blocks, each declaration kept by its key and written under `nameOf(key)`: two keys may share a name, as two token
// paths share a custom property, and each keeps its own line.
const blocks = <K>(modes: { mode: Permutation["mode"]; declarations: ReadonlyMap<K, string> }[], nameOf: (key: K) => string, { colorScheme = true, whole = false }: SheetOptions): string => {
  const [first, ...rest] = modes;
  const every = [...new Set(modes.flatMap((each) => [...each.declarations.keys()]))];
  // A property the mode lacks but another has is reset (`initial`), so a later block clears an earlier mode's value.
  const block = (selector: string, { mode, declarations }: (typeof modes)[number], only?: Iterable<K>, indent = "") => {
    const lines = [...(only ?? every.filter((key) => declarations.has(key)))].map((key) => `${indent}  ${nameOf(key)}: ${declarations.get(key) ?? "initial"};`);
    return `${indent}${selector} {\n${colorScheme ? `${indent}  color-scheme: ${mode.scheme};\n` : ""}${lines.join("\n")}\n${indent}}\n`;
  };
  const root = block(":root", first!);
  if (!rest.length) return root;
  const base = first!.declarations;
  // What varies: a property whose value differs from the default's, or that a mode has and the default lacks, or the reverse.
  const varying = new Set(whole ? every : rest.flatMap(({ declarations }) => [
    ...[...declarations].filter(([key, value]) => value !== base.get(key)).map(([key]) => key),
    ...[...base.keys()].filter((key) => !declarations.has(key)),
  ]));
  if (!colorScheme && !varying.size) return root;
  const media = rest.map((each) => {
    if (!each.mode.media) throw new Error(`css: the mode ${each.mode.name} has no media query`);
    return `@media ${each.mode.media} {\n${block(":root:not([data-theme])", each, varying, "  ")}}\n`;
  });
  const pins = modes.map((each) => block(`[data-theme="${each.mode.name}"]`, each, varying));
  return [root, ...media, ...pins].join("");
};

/**
 * The Web output's stylesheet of a family's resolutions, one per mode, the default first: every token as a custom
 * property, in `modeStylesheet`'s blocks. Each token path keeps its own declaration, in token order, even where two
 * paths give one property name (`probe.one-two` and `probe.one.two`). Each text style's tracking is a variable of its
 * own beside it (`withTracking`).
 */
export const stylesheet = (resolved: Permutation[], options: SheetOptions = {}): string => {
  const names = new Map<string, string>();
  const modes = resolved.map(({ mode, tokens }) => ({ mode, declarations: new Map(withTracking(tokens).map((token) => {
    names.set(token.path, cssVar(token));
    return [token.path, cssValue(token)] as const;
  })) }));
  return blocks(modes, (path) => names.get(path)!, options);
};

/** The declarations that set a text style on an element, from its token path: `font` and `letter-spacing`. */
export const cssFont = (path: string): string => {
  const name = cssVar({ segments: path.split(".") });
  return `font: var(${name}); letter-spacing: var(${name}-tracking)`;
};

/** A part's entry in a renderer's anatomy table: a selector that ends in a pseudo-element, such as `.x__input::placeholder`,
 * splits into the element's selector and the pseudo-element, for `matches()` and `getComputedStyle()`. */
export const anatomySelector = (selector: string): AnatomySelector => {
  const at = selector.indexOf("::");
  return at < 0 ? { selector } : { selector: selector.slice(0, at), pseudo: selector.slice(at) };
};
