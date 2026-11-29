// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Material component tokens the base publishes for the core's component spec. components.json maps a spec token
// path to the vendored androidx token that holds Material's value for it, and the base sets that token, so a theme's
// [components] still overrides it. Material has no banner, and no slider or progress geometry that fits the spec's
// parts, so those components publish less than the others (docs/material.md).
import { PROPERTIES, componentTokens } from "breacan/components";
import type { TokenTree } from "breacan";
import table from "../components.json" with { type: "json" };
import mapping from "../mapping.json" with { type: "json" };
import { follow, tokenAt } from "./colors.ts";

/** Spec token path → the vendored token Material publishes for it. */
export const published = table.tokens as Record<string, string>;

// The core role that carries a Material system token, such as md.sys.shape.corner.full → corner.full.
const roleOf = new Map(Object.entries(mapping.roles).flatMap(([role, row]) => ("token" in row && row.token ? [[row.token, role] as const] : [])));

// One token's value: a reference to a system token (a shape or an elevation) is the core role that carries it, or
// else Material's own length.
const valueOf = (path: string, token: string) => {
  const raw = tokenAt(token).$value;
  const value = typeof raw === "string" && raw.startsWith("{") ? (roleOf.has(raw.slice(1, -1)) ? `{${roleOf.get(raw.slice(1, -1))}}` : follow(raw)) : raw;
  if (typeof value === "string" ? !value.startsWith("{") : value?.unit === undefined) throw new Error(`material: components.json gives ${path} the token ${token}, which is not a length`);
  return value;
};

/** The published component tokens as a token tree under `comp`, ready to merge into the base's tokens. */
export const publishedComponents = (): TokenTree => {
  const spec = new Map(componentTokens().map((token) => [token.path, token]));
  const tree: TokenTree = {};
  for (const [path, token] of Object.entries(published)) {
    const at = spec.get(path);
    if (!at) throw new Error(`material: components.json names ${path}, which is not a component token of the core's spec`);
    const { type, length } = PROPERTIES[at.property]!;
    if (type !== "dimension") throw new Error(`material: components.json names ${path}, a ${type}; the base publishes lengths only`);
    const value = valueOf(path, token);
    // The spec's table lets a property take a length only where it says so; any other takes a role.
    if (!length && !(typeof value === "string")) throw new Error(`material: components.json gives ${path} Material's own length from ${token}, but ${at.property} takes a core role`);
    const parts = path.split(".");
    let node = tree;
    for (const part of parts.slice(0, -1)) node = (node[part] ??= {}) as TokenTree;
    node[parts.at(-1)!] = { $type: type, $value: value };
  }
  return tree;
};
