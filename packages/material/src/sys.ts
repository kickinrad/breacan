// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The md.sys.* names Material consumers read: `--md-sys-*` CSS variables and `md.sys.*` DTCG tokens, as the 0.x CLI wrote
// them, aliased to the core's roles. The colours come with the base, which sets every md.sys.color.* role and writes
// it through the css and dtcg outputs, except the error roles: the Material outputs harmonize them to the primary
// (harmonize.ts), so this file writes their harmonized values. It also holds the rest of md.sys (type scale, shape,
// motion, state and elevation), which no base sets: each name takes the value of the core role mapping.json says carries it
// (type.body is md.sys.typescale.body-large), so a theme's role moves it, and Material's own vendored value
// where no role carries it.
import type { Permutation, Token } from "breacan";
import { cssValue, cssVar } from "breacan/css";
import mapping from "../mapping.json" with { type: "json" };
import { follow, tokenAt, vendored } from "./colors.ts";
import { settle, springEasing } from "./motion.ts";

/** One md.sys name: its dotted path, its DTCG type and value, and the CSS that writes it. */
export interface SysEntry {
  path: string;
  type: string;
  value: unknown;
  /** The declaration's value: `var(--corner-control)` for a role's alias, else the value itself. */
  css: string;
  /** The core role the name follows, and the field of its value when only one field is the name's (`fontSize` of `type.body`). */
  ref?: { token: Token; field?: string };
  /** A name only the stylesheet carries, because DTCG has no type for it: a spring's easing and settle time. */
  cssOnly?: boolean;
}

const GROUPS = ["typescale", "shape", "motion", "state", "elevation"];
// Material's names for the status colours the Material outputs harmonize; success, warning and info have none.
const HARMONIZED = ["error", "on-error", "error-container", "on-error-container"].map((name) => `md.sys.color.${name}`);
// The core role that carries a system token or a whole type style, by the token's path.
const roleOf = new Map(Object.entries(mapping.roles).flatMap(([role, row]) => ("token" in row && row.token ? [[row.token, role] as const] : [])));

const leaves = (node: Record<string, any>, path: string[]): string[][] =>
  "$value" in node ? [path] : Object.entries(node).filter(([key]) => !key.startsWith("$")).flatMap(([key, child]) => leaves(child, [...path, key]));

// A line height from a style's ratio: px to two places, rem to four (1.0625rem stays 1.0625rem).
const px = (value: number, unit: string) => {
  const places = unit === "rem" ? 10000 : 100;
  return { value: Math.round(value * places) / places, unit };
};

// The focus ring's width and its gap from the control: Material's md.sys.state.focus-indicator.*, which the vendored
// androidx files lack (Google's material-web library tokens, Apache-2.0; https://m3.material.io/foundations/interaction/states).
const FOCUS_INDICATOR = { thickness: 3, "outer-offset": 2 };

// A spring's easing and settle time, for each vendored damping and stiffness pair; CSS has no spring.
const springs = (): SysEntry[] => leaves((vendored.md.sys as Record<string, any>).motion.spring, ["md", "sys", "motion", "spring"])
  .filter((segments) => segments.at(-1) === "damping").flatMap((segments) => {
    const base = segments.slice(0, -1).join(".");
    const [ratio, stiffness] = [Number(tokenAt(`${base}.damping`).$value), Number(tokenAt(`${base}.stiffness`).$value)];
    return [
      { path: `${base}.easing`, type: "string", value: springEasing(ratio, stiffness), css: springEasing(ratio, stiffness), cssOnly: true },
      { path: `${base}.settle`, type: "string", value: `${settle(ratio, stiffness)}ms`, css: `${settle(ratio, stiffness)}ms`, cssOnly: true },
    ];
  });

/** Every md.sys name outside the colours, from the first permutation's tokens. */
export const sysEntries = (tokens: Token[]): SysEntry[] => {
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  const role = (path: string) => {
    const token = byPath.get(path);
    if (!token) throw new Error(`material: the role ${path} has no value, so the md.sys names it carries cannot follow it`);
    return token;
  };
  const harmonized = HARMONIZED.map((path) => {
    const token = role(path);
    return { path, type: token.type, value: token.value, css: cssValue(token) };
  });
  const focus = Object.entries(FOCUS_INDICATOR).map(([name, value]) => ({ path: `md.sys.state.focus-indicator.${name}`, type: "dimension", value: { value, unit: "px" }, css: `${value}px` }));
  return [...GROUPS.flatMap((group) => leaves((vendored.md.sys as Record<string, any>)[group], ["md", "sys", group]).map((segments) => {
    const path = segments.join(".");
    const own = tokenAt(path);
    // A font and a weight in the vendored type scale are aliases of a typeface token, so they carry no type of their own.
    const type = own.$type ?? (segments.at(-1) === "weight" ? "fontWeight" : "string");
    // A name a role carries: the role's value, by the CSS variable the css output writes it under.
    const carried = roleOf.get(path);
    if (carried) {
      const token = role(carried);
      return { path, type: token.type, value: token.value, ref: { token }, css: `var(${cssVar(token)})` };
    }
    const [, , , style, part] = segments;
    const styleRole = group === "typescale" ? roleOf.get(`md.sys.typescale.${style}`) : undefined;
    // A face follows the font role it names: a style a role carries reads the role's family, preferring Material's own
    // face for it when two font roles share a family; any other style's face is the base's token, or the theme's.
    if (group === "typescale" && part === "font") {
      const fontRole = (name: string) => byPath.get(name);
      const materialFace = own.$value === "{md.ref.typeface.brand}" ? "font.display" : "font.body";
      if (styleRole) {
        const family = JSON.stringify((role(styleRole).value as Record<string, unknown>).fontFamily);
        const face = [materialFace, "font.display", "font.body", "font.mono"].map(fontRole).find((token) => token && JSON.stringify(token.value) === family);
        if (face) return { path, type: face.type, value: face.value, ref: { token: face }, css: `var(${cssVar(face)})` };
        const value = JSON.parse(family);
        return { path, type: "fontFamily", value, css: cssValue({ type: "fontFamily", value } as Token) };
      }
      const token = role(path);
      const face = token.alias?.startsWith("font.") ? fontRole(token.alias) : undefined;
      if (face) return { path, type: face.type, value: face.value, ref: { token: face }, css: `var(${cssVar(face)})` };
      return { path, type: token.type, value: token.value, css: cssValue(token) };
    }
    // A part of a style no role carries: the base's token, which [platform.material.roles] sets.
    if (group === "typescale" && !styleRole) {
      const token = role(path);
      return { path, type: token.type, value: token.value, css: cssValue(token) };
    }
    if (styleRole) {
      const typography = role(styleRole).value as Record<string, any>;
      const size = typography.fontSize as { value: number; unit: string };
      const value = { size, tracking: typography.letterSpacing, weight: typography.fontWeight, "line-height": px(size.value * Number(typography.lineHeight), size.unit) }[part!];
      if (value === undefined) throw new Error(`material: ${path} is not a part of a type style`);
      const kind = part === "weight" ? "fontWeight" : "dimension";
      // A line height is a ratio in the role and a length here, so it stays a value; the rest follow the style's fields.
      const field = { size: "fontSize", tracking: "letterSpacing", weight: "fontWeight" }[part!];
      return { path, type: kind, value, ...(field && { ref: { token: role(styleRole), field } }), css: cssValue({ type: kind, value } as Token) };
    }
    const value = follow(own.$value);
    return { path, type, value, css: cssValue({ type, value } as Token) };
  })), ...harmonized, ...focus, ...springs()];
};

/** Each mode's md.sys names, the default first, with the paths whose values differ between modes (the DTCG files' per-mode names). */
export interface SysModes { modes: { mode: Permutation["mode"]; entries: SysEntry[] }[]; varying: Set<string> }
export const sysModesOf = (permutations: Permutation[]): SysModes => {
  const modes = permutations.map((each) => ({ mode: each.mode, entries: sysEntries(each.tokens) }));
  const varying = new Set(modes.slice(1).flatMap(({ entries }) => entries.filter((entry, at) => entry.css !== modes[0]!.entries[at]!.css || JSON.stringify(entry.value) !== JSON.stringify(modes[0]!.entries[at]!.value)).map((entry) => entry.path)));
  return { modes, varying };
};

/**
 * The md.sys stylesheet: every name on :root in the default mode, then each name that differs between modes as each
 * other mode's @media block on `:root:not([data-theme])` and each mode's [data-theme] pin, as the core's css output
 * writes its modes. A theme whose names agree in every mode gets :root alone.
 */
export const sysCssByMode = ({ modes }: SysModes): string => {
  const block = (selector: string, entries: SysEntry[], indent = "") => `${indent}${selector} {\n${entries.map(({ path, css }) => `${indent}  --${path.replaceAll(".", "-")}: ${css};`).join("\n")}\n${indent}}\n`;
  // A name whose declaration is the same in every mode, such as var(--corner-control), follows the mode through the variable it names.
  const varying = new Set(modes.slice(1).flatMap(({ entries }) => entries.filter((entry, at) => entry.css !== modes[0]!.entries[at]!.css).map((entry) => entry.path)));
  if (!varying.size) return sysCss(modes[0]!.entries);
  const only = (entries: SysEntry[]) => entries.filter((entry) => varying.has(entry.path));
  return [
    sysCss(modes[0]!.entries),
    ...modes.slice(1).map(({ mode, entries }) => {
      if (!mode.media) throw new Error(`material: the mode ${mode.name} has no media query`);
      return `@media ${mode.media} {\n${block(":root:not([data-theme])", only(entries), "  ")}}\n`;
    }),
    ...modes.map(({ mode, entries }) => block(`[data-theme="${mode.name}"]`, only(entries))),
  ].join("");
};

export const sysCss = (entries: SysEntry[]): string =>
  `:root {\n${entries.map(({ path, css }) => `  --${path.replaceAll(".", "-")}: ${css};`).join("\n")}\n}\n`;

// A role's path as a JSON Pointer into the document, such as `#/type/body/$value/fontSize`.
const pointer = (path: string, field?: string) => `#/${[...path.split("."), ...(field ? ["$value", field] : [])].join("/")}`;

/**
 * The md.sys names as a DTCG 2025.10 document. A name that follows a core role refers to it: a name that is a whole role
 * is a curly reference (`{corner.control}`, §7.1 allows them to whole tokens only), and a name that is one field of a
 * typography role is a JSON Pointer `$ref` into it. The roles they refer to are in the same document, so every
 * reference resolves inside it.
 */
export const sysTokens = (entries: SysEntry[], description: string): string => {
  const root: Record<string, any> = { $description: description };
  const put = (path: string, token: Record<string, unknown>) => {
    let node = root;
    const segments = path.split(".");
    for (const segment of segments.slice(0, -1)) node = node[segment] ??= {};
    node[segments.at(-1)!] = token;
  };
  for (const { path, type, value, ref } of entries.filter((entry) => !entry.cssOnly)) {
    if (ref) put(ref.token.path, { $type: ref.token.type, $value: ref.token.value });
    put(path, { $type: type, $value: ref ? (ref.field ? { $ref: pointer(ref.token.path, ref.field) } : `{${ref.token.path}}`) : value });
  }
  return `${JSON.stringify(root, null, 2)}\n`;
};
