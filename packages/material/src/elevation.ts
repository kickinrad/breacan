// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Material 3's elevation as shadows. A level is a height in dp, md.sys.elevation.level0 to level5 in the vendored
// androidx tokens (ElevationTokens.kt). On the web Material draws each level as two shadows of md.sys.color.shadow: a
// key shadow at 30% and an ambient one at 15%. The offsets, blurs and spreads below are material-web's (Apache-2.0),
// the values its elevation/internal/_elevation.scss lists for each level:
// https://github.com/material-components/material-web/blob/main/elevation/internal/_elevation.scss
import { tokenAt } from "./colors.ts";

/** One shadow layer in px: its vertical offset, blur and spread. */
type Layer = [y: number, blur: number, spread: number];

const KEY: Layer[] = [[0, 0, 0], [1, 2, 0], [1, 2, 0], [1, 3, 0], [2, 3, 0], [4, 4, 0]];
const AMBIENT: Layer[] = [[0, 0, 0], [1, 3, 1], [2, 6, 2], [4, 8, 3], [6, 10, 4], [8, 12, 6]];
// The opacities of the two layers, over md.sys.color.shadow: tone 0 of the neutral palette, black in every scheme
// (androidx's ColorLightTokens.kt and ColorDarkTokens.kt set Shadow to PaletteTokens.Neutral0).
const OPACITY = { key: 0.3, ambient: 0.15 };
const SHADOW = "#000000";

/** Each of Material's six levels: its height from the vendored token, and its key and ambient layers. */
export const LEVELS = KEY.map((key, level) => {
  const { value, unit } = tokenAt(`md.sys.elevation.level${level}`).$value;
  if (unit !== "px") throw new Error(`material: md.sys.elevation.level${level} is in ${unit}, not px`);
  return { level, height: value as number, key, ambient: AMBIENT[level]! };
});

const px = (value: number) => ({ value, unit: "px" });
const black = (alpha: number) => ({ colorSpace: "srgb", components: [0, 0, 0], alpha, hex: SHADOW });

/** A level's two layers as a DTCG shadow value: the key shadow, then the ambient one. */
export const shadowValue = (level: number) => {
  const at = LEVELS[level];
  if (!at) throw new Error(`material: Material's elevation has no level ${level}; it has 0 to 5`);
  return ([[at.key, OPACITY.key], [at.ambient, OPACITY.ambient]] as const).map(([[y, blur, spread], alpha]) =>
    ({ color: black(alpha), offsetX: px(0), offsetY: px(y), blur: px(blur), spread: px(spread) }));
};

// One field of a layer as a CSS length of `height`: exact at each level's height and straight between two of them, and
// held at level 5's value above it, so a theme's own height between Material's levels takes the shadow between theirs.
const along = (height: string, field: (level: (typeof LEVELS)[number]) => number) => {
  const terms = LEVELS.slice(1).flatMap((to, at) => {
    const from = LEVELS[at]!;
    const [gain, span] = [field(to) - field(from), to.height - from.height];
    if (!gain) return [];
    const rise = from.height ? `${height} - ${from.height}px` : height;
    // The slope as a fraction, gain over span, so the sum is exact at each level.
    const slope = gain === span ? "" : span === 1 ? ` * ${gain}` : ` * ${gain} / ${span}`;
    return [`clamp(0px, ${rise}, ${span}px)${slope}`];
  });
  return terms.length ? `calc(${terms.join(" + ")})` : "0px";
};

/** Material's two layers for a height given as a CSS length, such as `var(--comp-card-root-elevation)`. */
export const shadowCss = (height: string): string => (["key", "ambient"] as const).map((layer) => {
  const [y, blur, spread] = [0, 1, 2].map((field) => along(height, (level) => level[layer][field]!));
  return `0 ${y} ${blur} ${spread} rgb(0 0 0 / ${OPACITY[layer] * 100}%)`;
}).join(", ");
