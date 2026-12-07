// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The mealie output: the theme files for Mealie (v3.x), from the palette. The dark mode is Mealie's dark theme and
// the light mode its light one. A mode's colour is the theme's mode's palette colour, or the palette entry named
// `<mode>-<colour>` (`night-cyan`) when the theme has no mode of that name; each option names a colour without its mode.
//
// Mealie exposes seven colour slots per mode as THEME_LIGHT_* / THEME_DARK_* environment variables
// (mealie/core/settings/themes.py) and serves them to the frontend from /api/app/about/theme. Backgrounds
// are not configurable there. Every slot is a Vuetify theme colour that Mealie uses as a solid fill (app bar,
// buttons, chips, alerts). Vuetify picks the text colour on each fill itself: white or black by APCA
// (vuetify/src/util/colorUtils.ts hasLightForeground). The env file reproduces that choice and records the
// WCAG ratio so the mapping can be checked without a browser.
//
// The CSS overlay is the second tier: served through a reverse proxy that injects it into Mealie's index.html,
// it overrides Vuetify's theme variables, so it can set the backgrounds, the text on each fill and the app bar,
// which the env file cannot. The env file stays the fallback for clients that bypass the proxy.
//
// The options give the palette colours Mealie's slots take: the slots (the env file's fills), the overlay's
// (`overlay-<slot>`, the slot's own when unset) and the rating stars'. The five layers are the colours of
// Material's surface, surface-container-low, -container, -container-high and -container-highest, the text
// on-surface's and the quieter text on-surface-variant's.
import { basename } from "node:path";
import { defineAddon, defineOutput, paletteOf, type OptionsOf, type OutputContext, type ThemeMode } from "breacan";
import { contrast, linear, rgb } from "breacan/color";

const SLOT_KEYS = ["primary", "accent", "secondary", "success", "info", "warning", "error"] as const;
const LAYERS = ["surface", "surface-container-low", "surface-container", "surface-container-high", "surface-container-highest"] as const;
const colour = (description: string, required = true) => ({ type: "string", description: `The palette colour for ${description}.`, required }) as const;
const options = {
  path: { type: "string", description: "The path prefix of the files: <path>.env and <path>.css.", required: true },
  title: { type: "string", description: "The title in each file. Defaults to the theme's name." },
  dark: { type: "string", description: "The mode whose palette entries are named for Mealie's dark theme.", default: "night" },
  light: { type: "string", description: "The mode whose palette entries are named for Mealie's light theme.", default: "day" },
  primary: colour("the primary slot's fill"),
  accent: colour("the accent slot's fill"),
  secondary: colour("the secondary slot's fill"),
  success: colour("the success slot's fill"),
  info: colour("the info slot's fill"),
  warning: colour("the warning slot's fill"),
  error: colour("the error slot's fill"),
  "overlay-primary": colour("the overlay's primary slot; the primary option's when unset", false),
  "overlay-accent": colour("the overlay's accent slot; the accent option's when unset", false),
  "overlay-secondary": colour("the overlay's secondary slot; the secondary option's when unset", false),
  "overlay-success": colour("the overlay's success slot; the success option's when unset", false),
  "overlay-info": colour("the overlay's info slot; the info option's when unset", false),
  "overlay-warning": colour("the overlay's warning slot; the warning option's when unset", false),
  "overlay-error": colour("the overlay's error slot; the error option's when unset", false),
  stars: colour("the rating stars"),
  surface: colour("the page background"),
  "surface-container-low": colour("the app bar and cards' first layer"),
  "surface-container": colour("the base layer"),
  "surface-container-high": colour("the raised layer"),
  "surface-container-highest": colour("the border layer"),
  "on-surface": colour("the text"),
  "on-surface-variant": colour("the quieter text"),
} as const;

const modeName = (option: string, value: string) => {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(value)) throw new Error(`mealie: ${option} must be a mode name such as "night", not ${JSON.stringify(value)}`);
  return value;
};

type Palette = Record<string, string>;
interface Config {
  path: string;
  title: string;
  modes: { dark: string; light: string };
  palette: { slots: Record<string, string>; overlay: Record<string, string>; stars: string; layers: string[]; text: string; muted: string };
}

// What Mealie uses each slot for, as the comments say; the overlay's primary and secondary differ.
const ENV_USE = {
  primary: "app bar, filled buttons, active nav, brand",
  accent: "secondary action buttons, chips, sidebar badge",
  secondary: "meal-plan note button",
  success: "success alerts and chips",
  info: "info alerts and chips",
  warning: "warning alerts and chips",
  error: "error alerts, destructive actions",
};
const OVERLAY_USE = { ...ENV_USE, primary: "app bar brand, filled buttons, active nav", secondary: "meal-plan note, scale and unit buttons" };

const channels = (hex: string) => rgb(hex).map((v) => v / 255);
// APCA as shipped in Vuetify 4.1.2 (packages/vuetify/src/util/color/APCA.ts), which Mealie v3.29
// uses. The constants differ from the current SAPC 0.98G release, so they are copied,
// not derived: a mid cyan takes black text here and white under 0.98G.
const apcaY = (hex: string) => {
  const [r, g, b] = channels(hex).map((v) => v ** 2.4);
  return 0.2126729 * r + 0.7151522 * g + 0.072175 * b;
};
const apca = (text: string, bg: string) => {
  const blkThrs = 0.03;
  const blkClmp = 1.45;
  const loConThresh = 0.078;
  const loConFactor = 12.82051282051282;
  const loConOffset = 0.06;
  const loClip = 0.001;
  const clamp = (y: number) => (y <= blkThrs ? y + (blkThrs - y) ** blkClmp : y);
  const yt = clamp(apcaY(text));
  const yb = clamp(apcaY(bg));
  if (Math.abs(yb - yt) < 0.0005) return 0;
  if (yb > yt) {
    const sapc = (yb ** 0.55 - yt ** 0.58) * 1.25;
    return (sapc < loClip ? 0 : sapc < loConThresh ? sapc - sapc * loConFactor * loConOffset : sapc - loConOffset) * 100;
  }
  const sapc = (yb ** 0.62 - yt ** 0.57) * 1.25;
  return (sapc > -loClip ? 0 : sapc > -loConThresh ? sapc - sapc * loConFactor * loConOffset : sapc + loConOffset) * 100;
};
const vuetifyForeground = (fill: string) => {
  const white = Math.abs(apca("#ffffff", fill));
  const black = Math.abs(apca("#000000", fill));
  return white > Math.min(black, 50) ? "#ffffff" : "#000000";
};
const level = (ratio: number) => (ratio >= 4.5 ? "AA" : ratio >= 3 ? "AA-large" : "Fail");

const triplet = (hex: string) => rgb(hex).join(",");
const hexOf = (rgbValues: number[]) => `#${rgbValues.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
// sRGB <-> CIELAB, as vuetify/src/util/color/transformSRGB.ts and transformCIELAB.ts.
const toXYZ = (hex: string) => {
  const [r, g, b] = channels(hex).map(linear);
  return [
    0.4124 * r + 0.3576 * g + 0.1805 * b,
    0.2126 * r + 0.7152 * g + 0.0722 * b,
    0.0193 * r + 0.1192 * g + 0.9505 * b,
  ];
};
const fromXYZ = ([x, y, z]: number[]) => {
  const gamma = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
  return [
    3.2406 * x - 1.5372 * y - 0.4986 * z,
    -0.9689 * x + 1.8758 * y + 0.0415 * z,
    0.0557 * x - 0.204 * y + 1.057 * z,
  ].map((c) => Math.round(clamp01(gamma(c)) * 255));
};
const delta = 6 / 29;
const labForward = (t: number) => (t > delta ** 3 ? Math.cbrt(t) : t / (3 * delta ** 2) + 4 / 29);
const labReverse = (t: number) => (t > delta ? t ** 3 : 3 * delta ** 2 * (t - 4 / 29));
const toLAB = ([x, y, z]: number[]) => {
  const fy = labForward(y);
  return [116 * fy - 16, 500 * (labForward(x / 0.95047) - fy), 200 * (fy - labForward(z / 1.08883))];
};
const fromLAB = ([l, a, b]: number[]) => {
  const ln = (l + 16) / 116;
  return [labReverse(ln + a / 500) * 0.95047, labReverse(ln), labReverse(ln - b / 200) * 1.08883];
};
const shift = (hex: string, amount: number) => {
  const lab = toLAB(toXYZ(hex));
  lab[0] += amount * 10;
  return hexOf(fromXYZ(fromLAB(lab)));
};

// Mealie asks Vuetify for three lighter and three darker variations of every slot and of `background`
// (frontend/app/plugins/theme.ts) and uses them by name: the search dialog toolbar is primary-lighten-1, the
// loader primary-lighten-2, the app-bar search field primary-darken-1, the rating stars secondary-lighten-3,
// and so on. The accent variations reproduce Vuetify's lighten()/darken() (CIELAB L ± 10 per step); the
// background variations step through the layers instead, because depth is layers, not hue.
const VARIATIONS = 3;

const envFile = (c: Config, palette: Record<"dark" | "light", Palette>) => {
  const lines = [
    `# ${c.title} for Mealie.`,
    `# Light mode = ${c.modes.light}, dark mode = ${c.modes.dark}. Mealie reads these at startup; recreate the container after changes.`,
    "# Comments give the palette token and the contrast of the text Vuetify places on the fill.",
  ];
  for (const [mode, variant] of [["LIGHT", "light"], ["DARK", "dark"]] as const) {
    lines.push("", `# ${mode}: ${c.title} ${c.modes[variant]}`);
    for (const slot of SLOT_KEYS) {
      const token = c.palette.slots[slot];
      const fill = palette[variant][token];
      const fg = vuetifyForeground(fill);
      const ratio = contrast(fg, fill);
      lines.push(`# ${token}; ${ENV_USE[slot]}; ${fg === "#ffffff" ? "white" : "black"} text ${ratio.toFixed(2)}:1 ${level(ratio)}`);
      lines.push(`THEME_${mode}_${slot.toUpperCase()}=${fill}`);
    }
  }
  return `${lines.join('\n')}\n`;
};

const cssFile = (c: Config, palette: Record<"dark" | "light", Palette>) => {
  const { layers, text, muted, stars } = c.palette;
  const [darkest, bar, base, raised, border] = layers;
  const surfaces = { background: darkest, surface: bar, "surface-bright": raised, "surface-light": raised, "surface-variant": raised };
  const backgroundVariations = { lighten: [bar, base, raised], darken: [darkest, darkest, darkest] };
  const lines = [
    `/* ${c.title} for Mealie: full-look overlay. */`,
    `/* Served by a reverse proxy that injects <link rel="stylesheet" href="/${basename(c.path)}.css"> into the Mealie index.html. */`,
  ];
  for (const variant of ["light", "dark"] as const) {
    const p = palette[variant];
    // Text on a fill: the mode's text colour, or its darkest or base layer, whichever reads best.
    const onFill = (fill: string) => [p[text], p[darkest], p[base]].map((hex: string) => ({ c: hex, ratio: contrast(hex, fill) })).sort((x, y) => y.ratio - x.ratio)[0];
    const nameOf = (hex: string) => Object.keys(p).find((k) => p[k] === hex);
    const pair = (name: string, fill: string, note: string) => {
      const fg = onFill(fill);
      lines.push(`  --v-theme-${name}: ${triplet(fill)}; /* ${note} */`);
      lines.push(`  --v-theme-on-${name}: ${triplet(fg.c)}; /* ${nameOf(fg.c)} on it ${fg.ratio.toFixed(2)}:1 ${level(fg.ratio)} */`);
    };
    const theme = variant;
    lines.push("", `/* ${theme}: ${c.title} ${c.modes[variant]} */`, `html .v-theme--${theme} {`, `  color-scheme: ${theme};`);
    for (const [role, token] of Object.entries(surfaces)) {
      lines.push(`  --v-theme-${role}: ${triplet(p[token])}; /* ${token} */`);
      const on = role === "surface-variant" ? muted : text;
      lines.push(`  --v-theme-on-${role}: ${triplet(p[on])}; /* ${on} */`);
    }
    const rows = SLOT_KEYS.map((slot) => ({ slot, token: c.palette.overlay[slot], fill: p[c.palette.overlay[slot]] }));
    for (const r of rows) pair(r.slot, r.fill, `${r.token}; ${OVERLAY_USE[r.slot]}`);
    lines.push("  /* variations, as Vuetify derives them (CIELAB L ± 10 per step) */");
    for (const r of rows) {
      for (let i = 1; i <= VARIATIONS; i += 1) pair(`${r.slot}-lighten-${i}`, shift(r.fill, i), `${r.token} lighten ${i}`);
      for (let i = 1; i <= VARIATIONS; i += 1) {
        if (r.slot === "primary" && i === 1) {
          // The app-bar search field; it sits on the surface-coloured app bar below, so it takes the next layer.
          pair("primary-darken-1", p[raised], `${raised}; app-bar search field`);
        } else {
          pair(`${r.slot}-darken-${i}`, shift(r.fill, -i), `${r.token} darken ${i}`);
        }
      }
    }
    lines.push("  /* background variations step through the layers */");
    for (const [dir, tokens] of Object.entries(backgroundVariations)) {
      tokens.forEach((token, i) => pair(`background-${dir}-${i + 1}`, p[token], token));
    }
    lines.push(
      `  --v-border-color: ${triplet(p[border])}; /* ${border} */`,
      "  --v-border-opacity: 1;",
      "}",
      `/* App bar: a title bar on ${bar}, not a band of primary. */`,
      `html .v-theme--${theme} .v-app-bar.bg-primary {`,
      `  background-color: ${p[bar]} !important; /* ${bar} */`,
      `  color: ${p[text]} !important; /* ${text} */`,
      "}",
      `/* Rating stars are ${stars}: the card stars (Mealie's .star spans) and the v-rating on the recipe page, both coloured secondary. */`,
      `html .v-theme--${theme} .star.text-secondary,`,
      `html .v-theme--${theme} .v-rating .text-secondary,`,
      `html .v-theme--${theme} .v-rating .text-secondary-lighten-3 {`,
      `  color: ${p[stars]} !important; /* ${stars} */`,
      "}",
      "/* Filled inputs sit one layer above their card. */",
      `html .v-theme--${theme} .v-field--variant-solo-filled .v-field__overlay,`,
      `html .v-theme--${theme} .v-field--variant-filled .v-field__overlay {`,
      `  background: ${p[raised]} !important; /* ${raised} */`,
      "  opacity: 1;",
      "}",
    );
  }
  return `${lines.join('\n')}\n`;
};
type Context = Pick<OutputContext<OptionsOf<typeof options>>, "theme" | "permutations" | "options">;

// The config and the palette of each Mealie theme, from the project: what the files and the panel draw.
const resolve = ({ theme, permutations, options }: Context) => {
  const [dark, light] = [modeName("dark", options.dark!), modeName("light", options.light!)];
  if (dark === light) throw new Error(`mealie: dark and light must name different modes, not both ${JSON.stringify(dark)}`);
  const colours = (mode: string): Palette => Object.fromEntries(paletteOf(permutations, mode));
  const label = (mode: string) => mode[0]!.toUpperCase() + mode.slice(1);
  const slots = Object.fromEntries(SLOT_KEYS.map((slot) => [slot, options[slot]!]));
  const given = {
    slots, overlay: Object.fromEntries(SLOT_KEYS.map((slot) => [slot, (options[`overlay-${slot}`] ?? options[slot])!])),
    stars: options.stars!, layers: LAYERS.map((layer) => options[layer]!), text: options["on-surface"]!, muted: options["on-surface-variant"]!,
  };
  const palette = { dark: colours(dark), light: colours(light) };
  for (const [variant, set] of Object.entries(palette)) {
    for (const key of [...Object.values(given.slots), ...Object.values(given.overlay), ...given.layers, given.text, given.muted, given.stars]) {
      const mode = variant === "dark" ? dark : light;
      if (!set[key]) throw new Error(`mealie: the mode ${mode} has no palette colour "${key}" (neither a mode ${mode} nor a palette entry "${mode}-${key}")`);
    }
  }
  const c: Config = { path: options.path!, title: options.title ?? theme.name, modes: { dark: label(dark), light: label(light) }, palette: given };
  return { c, palette, names: { dark, light } };
};

const esc = (value: string) => value.replace(/[&<>"]/g, (char) => `&${({ "&": "amp", "<": "lt", ">": "gt", '"': "quot" })[char]};`);

// A sample recipe page in Mealie's look for the mode: the app bar, a recipe card with the rating stars and a
// chip of each slot, on the mode's layers. The fill of a chip takes the text colour Vuetify would pick for it.
const sample = ({ c, palette: both, names }: ReturnType<typeof resolve>, mode: ThemeMode) => {
  const variant = mode.name === names.dark ? "dark" : mode.name === names.light ? "light" : mode.scheme === "dark" ? "dark" : "light";
  const p = both[variant];
  const { layers, text, muted, stars, overlay } = c.palette;
  const [darkest, bar, base, raised, border] = layers.map((layer) => p[layer]!);
  const chips = SLOT_KEYS.map((slot) => {
    const fill = p[overlay[slot]!]!;
    return `<li style="background:${fill};color:${vuetifyForeground(fill)}">${slot}</li>`;
  }).join("");
  return `<!doctype html>
<html lang="en" data-theme="${esc(mode.name)}" style="color-scheme:${variant}">
<head>
<meta charset="utf-8">
<title>${esc(c.title)} for Mealie</title>
<style>
body { margin: 0; font: 0.875rem/1.5 system-ui, sans-serif; color: ${p[text]}; background: ${darkest}; }
header { display: flex; align-items: center; gap: 1rem; padding: 0.75rem 1.5rem; background: ${bar}; border-block-end: 1px solid ${border}; }
header strong { font-size: 1.125rem; color: ${p[c.palette.slots.primary!]}; }
main { max-inline-size: 40rem; margin: 1.5rem auto; padding: 1.5rem; background: ${base}; border: 1px solid ${border}; border-radius: 0.5rem; }
h1 { margin: 0 0 0.25rem; font-size: 1.5rem; }
.stars { color: ${p[stars]}; letter-spacing: 0.125rem; }
.muted { color: ${p[muted]}; }
ul { display: flex; flex-wrap: wrap; gap: 0.5rem; margin: 1rem 0; padding: 0; list-style: none; }
ul li { padding: 0.125rem 0.75rem; border-radius: 1rem; }
.step { margin: 1rem 0 0; padding: 0.75rem 1rem; background: ${raised}; border-radius: 0.25rem; }
</style>
</head>
<body>
<header><strong>${esc(c.title)}</strong><span class="muted">Recipes</span></header>
<main>
<h1>Lemon ricotta pancakes</h1>
<p class="stars" aria-label="4 of 5 stars">★★★★☆</p>
<p class="muted">Serves 4. Ready in 25 minutes.</p>
<ul aria-label="Theme slots">${chips}</ul>
<p>Whisk the ricotta, eggs and lemon zest, fold in the flour, and cook in butter until golden.</p>
<p class="step">Step 1: Whisk the ricotta with the eggs and the zest.</p>
</main>
</body>
</html>
`;
};

/** The mealie addon: `addons: [mealie]` in breacan.config.ts. */
export default defineAddon({
  name: "@breacan/mealie",
  parts: [defineOutput({
    name: "mealie",
    group: "themes",
    summary: "Theme colours for a Mealie server.",
    options,
    write(context) {
      const { c, palette } = resolve(context);
      return [
        { path: `${context.options.path}.env`, content: envFile(c, palette) },
        { path: `${context.options.path}.css`, content: cssFile(c, palette) },
      ];
    },
    // What studio shows: Mealie's theme on a sample recipe page, in the mode the header shows.
    panel: { title: "Mealie", page: (context) => ({ html: sample(resolve(context), context.mode) }) },
  })],
});
