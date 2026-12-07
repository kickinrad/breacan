// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The apple addon: Apple's values as the core's roles (the `apple` base, starting from `neutral`) and a renderer that
// draws the component spec as iOS controls (the `apple` output, which writes no files). mapping.json is the base's mapping
// table, and values.ts holds the numbers behind its rows.
import { defineAddon, defineBase, defineOutput, type Mapping, type TokenTree } from "breacan";
import { GUIDANCE } from "./guidance.ts";
import { REMOVED, render, write } from "./output.ts";
import { ALIASES, DISPLAY_TYPE, appleValues, rows } from "./values.ts";

export { rows } from "./values.ts";

const put = (tree: TokenTree, path: string, token: unknown) => {
  const parts = path.split(".");
  let node = tree;
  for (const part of parts.slice(0, -1)) node = (node[part] ??= {}) as TokenTree;
  node[parts.at(-1)!] = token;
};

/** Apple's values as the core's roles for the light or the dark scheme, and the mapping table. */
export const appleTokens = (dark: boolean) => {
  const values = appleValues(dark);
  const tokens: TokenTree = {};
  const mapping: Mapping = {};
  for (const [role, row] of Object.entries(rows)) {
    const found = values.get(role);
    if (!found) {
      if (row.source !== "kept") throw new Error(`apple: mapping.json says ${role} is ${row.source}, and values.ts gives it no value`);
      mapping[role] = row;
      continue;
    }
    // A role that follows another, and a type style's face, alias their target so a theme's value for it moves them.
    const alias = ALIASES[role] && `{${ALIASES[role]}}`;
    const value = alias ?? (role.startsWith("type.") ? { ...(found.value as object), fontFamily: DISPLAY_TYPE.has(role) ? "{font.display}" : "{font.body}" } : found.value);
    mapping[role] = { ...row, value: alias ?? found.value };
    put(tokens, role, { $type: found.type, $value: value });
  }
  return { tokens, mapping };
};

/** The apple addon: `addons: [apple]` in breacan.config.ts, then `foundation = "apple"` in theme.toml, and its `apple` output. */
export default defineAddon({
  name: "@breacan/apple",
  parts: [
    defineBase({ name: "apple", base: "neutral", system: true, defaultFor: ["ios"], guidance: GUIDANCE, modes: { light: "light", dark: "dark" }, tokens: ({ scheme }) => appleTokens(scheme === "dark") }),
    defineOutput({ name: "apple", title: "Apple preview", group: "apps", summary: "The theme as iOS controls, drawn in studio. It writes no files.", platforms: ["ios"], draws: ["ios"], system: "apple", removed: REMOVED, write, render }),
  ],
});
