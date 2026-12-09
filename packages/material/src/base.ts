// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The material addon's base: Material 3's baseline values as the core's roles, starting from `tartan`. The mapping
// table (mapping.json) holds one row per core role and drives the base in the fill order. A published row takes the
// Material token it names, or its own value. A derived row takes its value, an alias of another role, or runs its
// derivation below on the published values. A judged row grows Material's custom colour from our seed. A kept row
// leaves the role to `tartan`. The base also sets every md.sys.color.* role under its own name, for
// [system.material.roles]: the ones a core role takes alias that role, and the rest hold Material's values. The
// scheme decides which values it builds, never the mode's name: a dark scheme builds the dark values, a light one the light.
import { argbFromHex, customColor, hexFromArgb } from "@material/material-color-utilities";
import { defineBase, roleAt, type Mapping, type MappingRow, type TokenTree } from "breacan";
import { srgb, textSafe } from "breacan/color";
import table from "../mapping.json" with { type: "json" };
import { colors, follow, tokenAt, vendored } from "./colors.ts";
import { publishedComponents } from "./components.ts";
import { LEVELS, shadowValue } from "./elevation.ts";
import { guidance } from "./guidance.ts";
import { REMOVED, dtcgFiles, render, webFiles, webLayer } from "./system.ts";

/** A row of mapping.json: the core's mapping row, and for a judged status colour its seed and its part of the group. */
export interface MaterialRow extends MappingRow {
  seed?: string;
  part?: "color" | "colorContainer" | "onColor" | "onColorContainer";
}
export const rows = table.roles as Record<string, MaterialRow>;

type Scheme = Record<string, string>;
const COLOR = "md.sys.color.";
const ROLES_PAGE = "https://m3.material.io/styles/color/roles";
const TYPESCALE = "md.sys.typescale.";
const TYPE_PAGE = "https://m3.material.io/styles/typography/type-scale-tokens";
const ELEVATION = "elevation.shadow.";
const ELEVATION_SOURCE = "https://github.com/material-components/material-web/blob/main/elevation/internal/_elevation.scss";

const colour = (hex: string, alpha?: number) => {
  const { hex: plain, ...value } = srgb(hex);
  return { ...value, ...(alpha !== undefined && { alpha }), hex: plain };
};

// A Material type style as a DTCG typography value. Its face aliases the core's font role, so a theme's font moves
// it; the brand face is font.display and the plain one font.body. Line height becomes DTCG's ratio to the size.
const typography = (style: string) => {
  const part = (name: string) => tokenAt(`${style}.${name}`).$value;
  const size = part("size");
  return {
    fontFamily: part("font") === "{md.ref.typeface.brand}" ? "{font.display}" : "{font.body}",
    fontSize: size,
    fontWeight: follow(part("weight")),
    lineHeight: Math.round(part("line-height").value / size.value * 1e4) / 1e4,
    letterSpacing: part("tracking"),
  };
};

const published = (token: string, scheme: Scheme) => {
  if (token.startsWith(COLOR)) return colour(scheme[token.slice(COLOR.length)]);
  if (token.startsWith("md.sys.typescale.")) return typography(token);
  return tokenAt(token).$value;
};

interface Context { scheme: Scheme; dark: boolean; hexOf(role: string): string }

/** Each derived role without a value of its own, and its derivation; mapping.json cites each one. */
export const derivations: Record<string, (context: Context) => unknown> = {
  // Read on every role text.subtle's contrast list names, at its ratio.
  "color.text.subtle": ({ scheme, hexOf }) => {
    const { ratio, on } = roleAt("color.text.subtle")!.contrast!;
    return colour(textSafe(scheme.outline, scheme["on-surface-variant"], on.map(hexOf), ratio).value);
  },
  "color.scrim": ({ scheme }) => colour(scheme.scrim, tokenAt("md.comp.scrim.container-opacity").$value),
};

// Material's custom colour for a status: our seed at Material's tones. The base leaves it unblended: the Material
// outputs harmonize every status colour to the theme's own primary (harmonize.ts), which the base cannot see.
const judged = (role: string, { seed, part }: MaterialRow, dark: boolean) => {
  if (!seed || !part) throw new Error(`material: mapping.json's judged row ${role} needs a seed and a part`);
  const group = customColor(argbFromHex(colors("light").primary), { value: argbFromHex(seed), name: seed, blend: false });
  return colour(hexFromArgb((dark ? group.dark : group.light)[part]));
};

const put = (tree: TokenTree, path: string, token: unknown) => {
  const parts = path.split(".");
  let node = tree;
  for (const part of parts.slice(0, -1)) node = (node[part] ??= {}) as TokenTree;
  node[parts.at(-1)!] = token;
};

/** Material's values as the core's roles, for the light or the dark scheme, and the mapping table. */
export const materialTokens = (dark: boolean) => {
  const scheme = colors(dark ? "dark" : "light");
  const values = new Map<string, unknown>();
  const hexOf = (role: string) => {
    const value = values.get(role) as { hex?: string } | undefined;
    if (!value?.hex) throw new Error(`material: a derivation reads ${role}, which has no published colour`);
    return value.hex;
  };
  const value = (role: string, row: MaterialRow) => {
    const given = row.modes ? row.modes[dark ? "dark" : "light"] : row.value;
    if (row.source === "published") return given ?? published(row.token!, scheme);
    if (row.source === "judged") return judged(role, row, dark);
    if (given !== undefined) return given;
    const derive = derivations[role];
    if (!derive) throw new Error(`material: mapping.json says ${role} is derived, and gives no value or derivation`);
    return derive({ scheme, dark, hexOf });
  };
  // The fill order: every published value first, since a derivation reads them.
  const order = ["published", "derived", "judged"];
  const filled = Object.entries(rows).filter(([, row]) => row.source !== "kept")
    .sort(([, a], [, b]) => order.indexOf(a.source) - order.indexOf(b.source));
  for (const [role, row] of filled) values.set(role, value(role, row));

  const tokens: TokenTree = {};
  const mapping: Mapping = {};
  const taken = new Map<string, string>();
  for (const [role, { seed, part, modes, ...row }] of Object.entries(rows)) {
    const type = roleAt(role)?.type;
    if (!type) throw new Error(`material: mapping.json names ${role}, which is not a core role`);
    if (row.token?.startsWith(COLOR)) taken.set(row.token, role);
    if (!values.has(role)) { mapping[role] = row; continue; }
    mapping[role] = { ...row, value: values.get(role) };
    put(tokens, role, { $type: type, $value: values.get(role) });
  }
  for (const [name, hex] of Object.entries(scheme)) {
    const role = taken.get(`${COLOR}${name}`);
    put(tokens, `${COLOR}${name}`, { $type: "color", $value: role ? `{${role}}` : colour(hex) });
    if (!role) mapping[`${COLOR}${name}`] = { source: "published", value: colour(hex), cite: ROLES_PAGE };
  }
  // The parts of each md.sys.typescale style no core role carries, for [system.material.roles]: Material's values, the
  // face as an alias of the core's font role. A style a role carries (body-large is type.body) is the role's to set.
  const carried = new Set(Object.values(rows).flatMap((row) => (row.token?.startsWith(TYPESCALE) ? [row.token] : [])));
  for (const style of Object.keys((vendored.md.sys as Record<string, object>).typescale)) {
    const path = `${TYPESCALE}${style}`;
    if (carried.has(path)) continue;
    const part = (name: string) => tokenAt(`${path}.${name}`).$value;
    const parts: Record<string, [string, unknown]> = {
      font: ["fontFamily", part("font") === "{md.ref.typeface.brand}" ? "{font.display}" : "{font.body}"],
      size: ["dimension", part("size")], weight: ["fontWeight", follow(part("weight"))],
      "line-height": ["dimension", part("line-height")], tracking: ["dimension", part("tracking")],
    };
    for (const [name, [type, value]] of Object.entries(parts)) {
      put(tokens, `${path}.${name}`, { $type: type, $value: value });
      mapping[`${path}.${name}`] = { source: "published", value, cite: TYPE_PAGE };
    }
  }
  // Each elevation level's two shadows, under Breacán's name: Material defines none for them.
  for (const { level } of LEVELS) {
    const value = shadowValue(level, colour(scheme.shadow));
    put(tokens, `${ELEVATION}level${level}`, { $type: "shadow", $value: value });
    // Derived, not published: Material's tokens give the heights only; the layers are material-web's.
    mapping[`${ELEVATION}level${level}`] = { source: "derived", value, cite: ELEVATION_SOURCE, note: `md.sys.elevation.level${level}'s height, drawn as material-web's key and ambient shadows in md.sys.color.shadow` };
  }
  return { tokens: { ...tokens, ...publishedComponents() }, mapping };
};

/** The material base: Material 3 as a design system. It carries the values, the guidance, the renderer that draws web,
 * iOS and Android in studio, and the files a platform that follows it gets (system.ts); it writes none by itself. */
export const materialBase = defineBase({
  name: "material", base: "tartan", system: true, defaultFor: ["android"], guidance, modes: { light: "light", dark: "dark" },
  tokens: ({ scheme }) => materialTokens(scheme === "dark"),
  removed: REMOVED, render, draws: ["web", "ios", "android"], webLayer, webFiles, dtcgFiles,
});
