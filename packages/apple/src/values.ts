// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Apple's values as the core's roles, for one colour scheme. Apple publishes its system colours, type styles and the
// 44 pt control size on its Human Interface Guidelines pages, and it names its semantic colours (label, systemFill,
// separator) in the UIKit and SwiftUI docs without listing their values. mapping.json is the mapping table: one row
// per core role with its source, Apple's symbol and its citation. This file holds the numbers behind the rows, in the
// fill order: published values first, then the roles derived from them, then the judged ones.
//
// HIG Color, "System colors" and "iOS, iPadOS system gray colors" (each swatch's value is its image's alt text):
//   https://developer.apple.com/design/human-interface-guidelines/color
// HIG Typography, "iOS, iPadOS Dynamic Type sizes" (Large, the default) and "iOS, iPadOS, visionOS tracking values" (SF Pro):
//   https://developer.apple.com/design/human-interface-guidelines/typography
// HIG Accessibility, the default control size: https://developer.apple.com/design/human-interface-guidelines/accessibility
import { bestOn, mix, srgb, textSafe } from "breacan/color";
import { roleAt, type Mapping, type MappingRow } from "breacan";
import table from "../mapping.json" with { type: "json" };

export const rows = table.roles as Record<string, MappingRow & { value?: unknown }>;

type Pair = [light: string, dark: string];

// The swatches Apple lists, light then dark, by the UIKit name. An eight-digit hex carries its alpha. The system gray is
// the increased-contrast swatch, which the mapping row says why.
const SWATCHES: Record<string, Pair> = {
  // The base, grouped and elevated backgrounds. systemGray6 and systemGray5 (dark) in the HIG are #f2f2f7, #1c1c1e and #2c2c2e; Apple lists no value for the semantic names below.
  systemBackground: ["#ffffff", "#000000"],
  tertiarySystemBackground: ["#ffffff", "#2c2c2e"],
  systemGroupedBackground: ["#f2f2f7", "#000000"],
  // HIG Color, "iOS, iPadOS system gray colors": the one swatch Apple lists that a background equals.
  systemGray6: ["#f2f2f7", "#1c1c1e"],
  label: ["#000000", "#ffffff"],
  separator: ["#3c3c434a", "#54545899"],
  // HIG Color, default swatches.
  systemBlue: ["#0088ff", "#0091ff"],
  systemRed: ["#ff383c", "#ff4245"],
  systemGreen: ["#34c759", "#30d158"],
  systemOrange: ["#ff8d28", "#ff9230"],
  systemCyan: ["#00c0e8", "#3cd3fe"],
  // HIG Color, increased-contrast swatches.
  systemGray: ["#6c6c70", "#aeaeb2"],
};
// HIG Color, "System colors", the increased-contrast columns: the swatches iOS draws when Increase Contrast is on. A
// scheme at increased contrast takes these in place of the defaults above, and the roles derived from them follow. The
// blue and red also start the accent and danger text, where the default fails 4.5:1.
const INCREASED: Record<string, Pair> = {
  systemBlue: ["#1e6ef4", "#5cb8ff"],
  systemRed: ["#e9152d", "#ff6165"],
  systemGreen: ["#008932", "#4ad968"],
  systemOrange: ["#c55300", "#ffa056"],
  systemCyan: ["#007eae", "#6dd9ff"],
};
// The translucent system colours as [r, g, b, alpha], light then dark.
const TRANSLUCENT: Record<string, [Pair, Pair]> = {
  secondaryLabel: [["#3c3c43", "#ebebf5"], ["0.6", "0.6"]],
  tertiaryLabel: [["#3c3c43", "#ebebf5"], ["0.3", "0.3"]],
  systemFill: [["#787880", "#787880"], ["0.2", "0.36"]],
  tertiarySystemFill: [["#767680", "#767680"], ["0.12", "0.24"]],
};

// HIG Typography, iOS Dynamic Type Large: size and leading in points, weight, and SF Pro's tracking at that size in points.
const STYLES: Record<string, { size: number; leading: number; weight: number; tracking: number }> = {
  largeTitle: { size: 34, leading: 41, weight: 400, tracking: 0.4 },
  title1: { size: 28, leading: 34, weight: 400, tracking: 0.38 },
  title3: { size: 20, leading: 25, weight: 600, tracking: -0.45 },
  body: { size: 17, leading: 22, weight: 400, tracking: -0.43 },
  headline: { size: 17, leading: 22, weight: 600, tracking: -0.43 },
  caption1: { size: 12, leading: 16, weight: 400, tracking: 0 },
};

/** The roles that follow another role in the base's tokens, so a theme's value for the target moves them. */
export const ALIASES: Record<string, string> = {
  "color.surface.inverse": "color.text.default",
  "color.text.inverse": "color.surface.default",
  "color.focus": "color.accent.default",
  "font.display": "font.body",
};

/** The type roles set in the display face; every other type role is set in the body face. */
export const DISPLAY_TYPE = new Set(["type.display", "type.title", "type.heading"]);

const FACE = ["SF Pro", "-apple-system", "system-ui", "sans-serif"];
const MONO = ["SF Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"];
const px = (value: number) => ({ value, unit: "px" as const });

/** A #rrggbb or #rrggbbaa hex as a DTCG colour, its alpha before the hex. */
export const colour = (hex: string) => {
  const { hex: plain, ...value } = srgb(hex.slice(0, 7));
  const alpha = hex.length === 9 ? Math.round(Number.parseInt(hex.slice(7), 16) / 255 * 100) / 100 : undefined;
  return { ...value, ...(alpha !== undefined && { alpha }), hex: plain };
};
const fail = (message: string): never => { throw new Error(`apple: ${message}`); };
const hexOf = (value: unknown) => (value as { hex: string }).hex;

/** One role's value, resolved: a DTCG value of the role's type. */
export interface Value { type: string; value: unknown }

/**
 * Every role Apple has a value for, in a scheme, fully resolved: no aliases. The role is absent where the row is
 * kept. `index` is 0 for light, 1 for dark. `increased` gives the scheme at increased contrast (HIG Color, "System colors").
 */
export const appleValues = (dark: boolean, increased = false): Map<string, Value> => {
  const index = dark ? 1 : 0;
  const values = new Map<string, Value>();
  const set = (role: string, value: unknown) => values.set(role, { type: roleAt(role)!.type, value });
  const swatch = (token: string) => ((increased && INCREASED[token]) || SWATCHES[token] || fail(`no swatch for ${token}`))[index]!;
  const base = swatch("systemBackground");
  // A translucent system colour over the base surface, as an opaque hex.
  const over = (token: string) => {
    const [[light, darkRgb], [alphaLight, alphaDark]] = TRANSLUCENT[token]!;
    return mix(base, index ? darkRgb : light, Number(index ? alphaDark : alphaLight) * 100);
  };
  const hex = (role: string) => hexOf(values.get(role)!.value);

  // Published: the row's token, or its own value; a judged row gives its own value too.
  for (const [role, row] of Object.entries(rows)) {
    if (row.source === "published" && row.value === undefined && roleAt(role)!.type === "color" && row.token! in SWATCHES) set(role, colour(swatch(row.token!)));
    else if (row.source !== "kept" && row.value !== undefined && !ALIASES[role]) set(role, row.value);
  }
  // Type: Large Dynamic Type styles. The face aliases the font role, so a theme's font moves every style.
  for (const [role, row] of Object.entries(rows)) {
    if (!role.startsWith("type.")) continue;
    const style = STYLES[row.token!] ?? fail(`mapping.json gives ${role} the text style ${row.token}, which values.ts lacks`);
    set(role, { fontFamily: DISPLAY_TYPE.has(role) ? "{font.display}" : "{font.body}", fontSize: px(style.size), fontWeight: style.weight, lineHeight: Math.round(style.leading / style.size * 1e4) / 1e4, letterSpacing: px(style.tracking) });
  }
  set("font.body", FACE);
  set("font.mono", MONO);

  // Derived and judged colours, from the published ones. secondarySystemBackground has no listed value, so it takes systemGray6's.
  set("color.surface.raised", colour(swatch("systemGray6")));
  const surfaces = ["color.surface.default", "color.surface.raised", "color.surface.overlay", "color.surface.sunken"].map(hex);
  const label = hex("color.text.default");
  set("color.fill.default", colour(over("systemFill")));
  set("color.fill.muted", colour(over("tertiarySystemFill")));
  const underText = [...surfaces, hex("color.fill.default")];
  set("color.text.muted", colour(textSafe(over("secondaryLabel"), label, underText, 4.5).value));
  set("color.text.subtle", colour(textSafe(over("tertiaryLabel"), label, underText, 3).value));
  set("color.text.accent", colour(textSafe(INCREASED.systemBlue![index], label, surfaces, 4.5).value));
  set("color.text.danger", colour(textSafe(INCREASED.systemRed![index], label, surfaces, 4.5).value));
  const family = (accent: string, onAccent: string, fillHex: string) => {
    const muted = mix(base, fillHex, 15);
    set(`color.${accent}.muted`, colour(muted));
    set(`color.${onAccent}.default`, colour(bestOn(fillHex, ["#000000", "#ffffff"])[0]));
    set(`color.${onAccent}.muted`, colour(textSafe(fillHex, label, [muted], 4.5).value));
  };
  family("accent", "on-accent", hex("color.accent.default"));
  family("status.danger", "on-status.danger", hex("color.status.danger.default"));
  for (const [kind, token] of [["success", "systemGreen"], ["warning", "systemOrange"], ["info", "systemCyan"]] as const) {
    const fill = swatch(token);
    set(`color.status.${kind}.default`, colour(fill));
    family(`status.${kind}`, `on-status.${kind}`, fill);
  }
  // The roles that follow another role resolve to its value.
  for (const [role, target] of Object.entries(ALIASES)) values.set(role, { type: roleAt(role)!.type, value: values.get(target)!.value });
  // Type faces resolve to the font roles' values.
  for (const [role, { value }] of values) {
    if (!role.startsWith("type.")) continue;
    const style = value as { fontFamily: string };
    style.fontFamily = (style.fontFamily === "{font.display}" ? values.get("font.display")!.value : values.get("font.body")!.value) as string;
  }
  return values;
};
