// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan/css`: a token as CSS, for outputs that write stylesheets.
import type { AnatomySelector, Token, TokenValues } from "./addon.ts";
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
