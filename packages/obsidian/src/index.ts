// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The obsidian output: a CSS snippet per mode for the Minimal theme. Minimal's contract is eight accent slots, an
// interactive accent as HSL parts, three backgrounds, three UI tints, three text tiers, two highlights, the code
// colours and the monospace face. Each option names the palette colour that fills one of them. Minimal's hue slots
// take `primary`, `secondary`, `tertiary` and `error`, and the hues `orange`, `yellow`, `green` and `cyan` when the
// project names them; a slot without one is left out and Minimal keeps its own. A mode's colour is the theme's mode's
// palette colour, or the palette entry named `<mode>-<colour>` (`night-base`) when the theme has no mode of that name.
import { defineAddon, defineOutput, paletteOf } from "breacan";
import { contrast, hsl, rgb } from "breacan/color";

const colour = (description: string, required = true) => ({ type: "string", description: `The palette colour for ${description}.`, required }) as const;
const options = {
  path: { type: "string", description: "The path prefix of the snippets: <path>-<mode>.css.", required: true },
  title: { type: "string", description: "The title in each snippet, and the name of its snippet in Obsidian. Defaults to the theme's name." },
  dark: { type: "string", description: "The mode whose palette entries are named for the dark snippet.", default: "night" },
  light: { type: "string", description: "The mode whose palette entries are named for the light snippet.", default: "day" },
  font: { type: "string", description: "The CSS font-family value for Obsidian's monospace text.", required: true },
  "surface-container": colour("the main editor background"),
  "surface-container-low": colour("panels and the sidebar"),
  "surface-container-high": colour("borders and dividers"),
  "surface-container-highest": colour("raised surfaces and hover"),
  "on-surface": colour("the text"),
  "on-surface-variant": colour("the second text tier"),
  "on-surface-muted": colour("the third text tier"),
  comment: colour("code comments and the strong border"),
  primary: colour("the interactive accent, and blue"),
  secondary: colour("pink"),
  tertiary: colour("purple"),
  error: colour("red"),
  orange: colour("orange", false),
  yellow: colour("yellow, and the second highlight", false),
  green: colour("green", false),
  cyan: colour("cyan", false),
} as const;

// Minimal's hue slots, each the option that fills it.
const SLOTS = { red: "error", orange: "orange", yellow: "yellow", green: "green", cyan: "cyan", blue: "primary", purple: "tertiary", pink: "secondary" } as const;
// Minimal's text highlights: an accent at this alpha. A port value, not a Material state layer.
const HIGHLIGHT = 0.24;

type Options = Record<string, string | undefined>;
const modeName = (option: string, value: string) => {
  if (!/^[a-z0-9][a-z0-9_-]*$/i.test(value)) throw new Error(`obsidian: ${option} must be a mode name such as "night", not ${JSON.stringify(value)}`);
  return value;
};
const label = (mode: string) => mode[0].toUpperCase() + mode.slice(1);

const snippet = (palette: Map<string, string>, options: Options, { scope, mode, title, extra }: { scope: string; mode: string; title: string; extra: (surface: (role: string) => string) => string[] }) => {
  const prefixed = (name: string) => {
    const hex = palette.get(name);
    if (!hex) throw new Error(`obsidian: the mode ${mode} has no palette colour "${name}" (neither a mode ${mode} nor a palette entry "${mode}-${name}")`);
    return hex;
  };
  const role = (r: string) => prefixed(options[r]!);
  const has = (r: string) => options[r] !== undefined;
  const or = (own: string, fallback: string) => has(own) ? own : fallback;
  const slots = Object.entries(SLOTS).filter(([, r]) => has(r));
  const [muted, strong, marker] = ["on-surface-muted", "comment", or("yellow", "tertiary")];
  // Minimal's code colours (--code-*), each a role: the text roles, the accents, and the project's hues when it names them.
  const code = {
    normal: "on-surface", background: "surface-container-low", comment: muted, function: "primary", important: "error",
    keyword: "tertiary", operator: or("cyan", "primary"), property: "secondary", punctuation: "on-surface-variant",
    string: or("green", "secondary"), tag: "error", value: or("orange", "tertiary"),
  };
  const [ah, as, al] = hsl(role("primary"));
  const [bh, bs, bl] = hsl(role("surface-container"));
  const alpha = (r: string, a: number) => `rgba(${rgb(role(r)).join(", ")}, ${a})`;
  const ratio = (a: string, b: string) => `${contrast(role(a), role(b)).toFixed(2)}:1`;
  // Minimal's ui3 is the strong border; in a light mode the palette's overlay may be lighter than surface1.
  const [ui2, ui3] = ["surface-container-highest", strong].sort((a, b) => contrast(role(a), role("surface-container")) - contrast(role(b), role("surface-container")));
  return [
    "/*",
    `${title} — ${label(mode)}`,
    "Designed as a color + typography snippet for the Minimal theme by @kepano.",
    "",
    "Requires: Minimal theme (https://github.com/kepano/obsidian-minimal) installed and active.",
    "",
    "Install: drop this file in YOUR_VAULT/.obsidian/snippets/ and enable",
    `         via Settings → Appearance → CSS snippets → ${title} ${label(mode)}.`,
    "*/",
    "",
    `${scope} {`,
    "  /* Accent colors — 8-slot Minimal contract (secondary, teal, takes the pink slot) */",
    ...slots.map(([slot, r]) => `  --color-${slot}-rgb: ${rgb(role(r)).join(", ")};  /* ${r} */`),
    "",
    ...slots.map(([slot, r]) => `  --color-${slot}: ${role(r)};  /* ${r} */`),
    "",
    "  /* Interactive accent — primary */",
    `  --accent-h: ${ah};`, `  --accent-s: ${as}%;`, `  --accent-l: ${al}%;`,
    "",
    "  /* Base/UI/Text tiers — Material surface tiers and text roles */",
    `  --base-h: ${bh};`, `  --base-s: ${bs}%;`, `  --base-l: ${bl}%;`,
    "",
    `  --bg1: ${role("surface-container")};   /* surface-container — main editor bg */`,
    `  --bg2: ${role("surface-container-low")};   /* surface-container-low — panels/sidebar */`,
    `  --bg3: ${alpha("on-surface", 0.05)};`,
    "",
    `  --ui1: ${role("surface-container-high")};   /* surface-container-high — borders, dividers */`,
    `  --ui2: ${role(ui2)};   /* ${ui2} — raised surfaces, hover */`,
    `  --ui3: ${role(ui3)};   /* ${ui3} — strong borders (the stronger of the two against bg1) */`,
    "",
    `  --tx1: ${role("on-surface")};   /* on-surface, ${ratio("on-surface", "surface-container")} on bg1 */`,
    `  --tx2: ${role("on-surface-variant")};   /* on-surface-variant, ${ratio("on-surface-variant", "surface-container")} on bg1 */`,
    `  --tx3: ${role(muted)};   /* ${muted}, ${ratio(muted, "surface-container")} on bg1 */`,
    "",
    `  --hl1: ${alpha("primary", HIGHLIGHT)};  /* primary highlight */`,
    `  --hl2: ${alpha(marker, HIGHLIGHT)};  /* ${marker} — secondary highlight */`,
    "",
    "  /* Code — Minimal's syntax colours from the roles */",
    ...Object.entries(code).map(([part, r]) => `  --code-${part}: ${role(r)};  /* ${r} */`),
    "",
    "  /* Typography — monospace only; the body face stays Minimal's (Spectral), a local exception */",
    `  --font-monospace-theme: ${options.font};`,
    "}",
    "",
    ...extra((r) => role(r)),
    "",
  ].join("\n");
};

/** The obsidian addon: `addons: [obsidian]` in breacan.config.ts. */
export default defineAddon({
  name: "@breacan/obsidian",
  parts: [defineOutput({
    name: "obsidian",
    group: "themes",
    summary: "A CSS snippet for each mode, for Obsidian's Minimal theme.",
    options,
    write({ theme, permutations, options }) {
      const title = options.title ?? theme.name;
      const [dark, light] = [modeName("dark", options.dark), modeName("light", options.light)];
      if (dark === light) throw new Error(`obsidian: dark and light must name different modes, not both ${JSON.stringify(dark)}`);
      return [
        { path: `${options.path}-${dark}.css`, content: snippet(paletteOf(permutations, dark), options, { title, mode: dark, scope: "body.theme-dark",
          extra: (surface) => ["/* Dark-black subvariant fallback — don't fight Minimal's ui1 override */", "body.theme-dark.minimal-dark-black {", `  --ui1: ${surface("surface-container-low")};`, "}"] }) },
        { path: `${options.path}-${light}.css`, content: snippet(paletteOf(permutations, light), options, { title, mode: light, scope: "body.theme-light",
          extra: (surface) => ["/* Light-tonal subvariant — promote bg2 to bg1 */", "body.theme-light.minimal-light-tonal {", `  --bg2: ${surface("surface-container")};`, "}"] }) },
      ];
    },
  })],
});
