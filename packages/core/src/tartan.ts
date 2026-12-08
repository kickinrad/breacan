// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The tartan base, Tartan's values: a value for every core role, so any chain resolves them all. It is the root a
// platform base starts from, and what a role keeps when that base has no value of its own. Its mapping table
// (tartan.json) holds each value: the colours after GitHub Primer's light theme, the touch target from WCAG 2.2, and
// our own judgment for the rest. The optional accent families, the focus ring and the accent and danger text alias other roles, so a
// theme's accent fills them too.
import type { Mapping, Scheme, TokenTree } from "./addon.ts";
import { srgb } from "./color.mjs";
import table from "./tartan.json" with { type: "json" };
import { roleAt } from "./roles.ts";

/** tartan.json's rows, by role path. */
export const mapping = table.roles as Mapping;

// A #rrggbb or #rrggbbaa hex as a DTCG colour, its alpha before the hex, where the 0.x dtcg output writes it.
const colour = (hex: string) => {
  const { hex: plain, ...value } = srgb(hex.slice(0, 7));
  const alpha = hex.length === 9 ? Math.round(Number.parseInt(hex.slice(7), 16) / 255 * 100) / 100 : undefined;
  return { ...value, ...(alpha !== undefined && { alpha }), hex: plain };
};

const put = (tree: TokenTree, path: string, token: unknown) => {
  const parts = path.split(".");
  let node = tree;
  for (const part of parts.slice(0, -1)) node = (node[part] ??= {}) as TokenTree;
  node[parts.at(-1)!] = token;
};

/** The tartan base's tokens for a scheme: the light values, or the dark values a colour row gives under `modes.dark`. */
export const tartanTokens = (scheme: Scheme): TokenTree => {
  const tree: TokenTree = {};
  for (const [path, row] of Object.entries(mapping)) {
    const { type } = roleAt(path)!;
    const value = scheme === "dark" && row.modes && Object.hasOwn(row.modes, "dark") ? row.modes.dark : row.value;
    const isHex = type === "color" && typeof value === "string" && !value.startsWith("{");
    put(tree, path, { $type: type, $value: isHex ? colour(value as string) : value });
  }
  return tree;
};

export const tartan: TokenTree = tartanTokens("light");
