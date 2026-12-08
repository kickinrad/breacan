// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Material renderer: it draws the component spec (breacan/components) as Material 3 for studio, in HTML and CSS.
// The web renderer (breacan/web) already draws every component from its tokens, and the material base publishes
// Material's own values for those tokens (components.json), so the shapes, sizes, states and motion are Material's.
// This file adds what a token cannot say, Material 3's anatomy, as one stylesheet layer: the pressed shape morph,
// the filter chip's check, the checkbox and radio halos, the outlined field's notched label and focus border, and
// the primary tab's indicator, the two-layer elevation shadows, and the Expressive springs where the blend takes Material's motion. Each rule cites the Material 3 token or page it follows. Each component's section
// carries its row in the spec's coverage table as data: published, derived from Material's pieces, or kept (Material
// has none, so the spec's own design is drawn in Material's tokens).
import { SPEC, componentTokens } from "breacan/components";
import { cssFont, cssValue, cssVar, withTracking } from "breacan/css";
import { componentCss as webCss, anatomyTable, page as webPage, renderComponent, renderScreen, type ComponentMode } from "breacan/web";
import type { Permutation, Token } from "breacan";
import { tokenAt } from "./colors.ts";
import { LEVELS, shadowCss } from "./elevation.ts";
import { settle, springEasing } from "./motion.ts";

export { anatomyTable, renderComponent, renderScreen, type ComponentMode };

const CHECK = "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Cpath d='M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z'/%3E%3C/svg%3E\")";

// Each part a component token raises, as the web renderer selects it: a root by its class, any other part inside it.
const raised = componentTokens().filter((token) => token.property === "elevation" && !token.states.length && !Object.keys(token.combo).length).map((token) => {
  const anatomy = anatomyTable()[token.component]?.[token.part];
  if (!anatomy?.length) throw new Error(`material: the web renderer's anatomy has no ${token.component} ${token.part} to raise`);
  const selectors = anatomy.map(({ selector, pseudo = "" }) => (token.part === "root" ? `${selector}${pseudo}` : `.bc-${token.component} ${selector}${pseudo}`));
  return `${selectors.join(", ")} { box-shadow: ${shadowCss(`var(${cssVar({ segments: token.path.split(".") })})`)}; }`;
});

// A vendored spring as the transition variables the web renderer's rules read: its easing and its settle time.
const spring = (path: string) => {
  const [ratio, stiffness] = ["damping", "stiffness"].map((name) => Number(tokenAt(`${path}.${name}`).$value)) as [number, number];
  return `--motion-easing-standard: ${springEasing(ratio, stiffness)}; --motion-duration-short: ${settle(ratio, stiffness)}ms;`;
};

/** Material 3's anatomy over the web renderer's token rules. It reads the core's role variables and
 * `--md-sys-color-shadow`, so it works in `components.css` beside any stylesheet that holds them. */
export const LAYER = `/* Material 3 anatomy */
/* A pressed button or icon button takes the small corner: md.comp.button-small.pressed-container-shape, md.comp.small-icon-button.pressed-container-shape. */
.bc-button:active:not(:disabled), .bc-button.is-pressed, .bc-icon-button:active:not(:disabled), .bc-icon-button.is-pressed { border-radius: var(--corner-control); }
/* A selected filter chip shows a check at md.comp.filter-chip.icon-size, 18px. */
.bc-chip[data-selected="true"]::before { content: ""; flex: none; inline-size: 18px; block-size: 18px; background: currentColor; mask: ${CHECK} center / contain no-repeat; }
/* Checkbox and radio show hover and pressed as a 40px circle in the accent colour, md.comp.checkbox.state-layer-size and shape. */
.bc-checkbox .bc-checkbox__control:hover:not(:disabled), .bc-checkbox .bc-checkbox__control.is-hover { background-image: none; box-shadow: 0 0 0 calc((40px - var(--comp-checkbox-control-size)) / 2) color-mix(in srgb, var(--color-accent-default) calc(var(--state-hover) * 100%), transparent); }
.bc-checkbox .bc-checkbox__control:active:not(:disabled), .bc-checkbox .bc-checkbox__control.is-pressed { background-image: none; box-shadow: 0 0 0 calc((40px - var(--comp-checkbox-control-size)) / 2) color-mix(in srgb, var(--color-accent-default) calc(var(--state-pressed) * 100%), transparent); }
.bc-radio .bc-radio__control:hover:not(:disabled), .bc-radio .bc-radio__control.is-hover { background-image: none; box-shadow: 0 0 0 calc((40px - var(--comp-radio-control-size)) / 2) color-mix(in srgb, var(--color-accent-default) calc(var(--state-hover) * 100%), transparent); }
.bc-radio .bc-radio__control:active:not(:disabled), .bc-radio .bc-radio__control.is-pressed { background-image: none; box-shadow: 0 0 0 calc((40px - var(--comp-radio-control-size)) / 2) color-mix(in srgb, var(--color-accent-default) calc(var(--state-pressed) * 100%), transparent); }
/* An outlined field's label sits on its top border, over a notch the colour of the surface behind (--bc-notch); focus thickens the outline to 2px in the accent colour, md.comp.outlined-text-field.focus-outline-width. */
.bc-text-field { position: relative; padding-block-start: 8px; }
.bc-text-field__label { position: absolute; inset-block-start: 8px; inset-inline-start: var(--space-sm); z-index: 1; translate: 0 -50%; padding-inline: var(--space-2xs); background: var(--bc-notch, var(--color-surface-default)); ${cssFont("type.caption")}; pointer-events: none; }
.bc-card { --bc-notch: var(--comp-card-root-background); }
.bc-dialog { --bc-notch: var(--comp-dialog-root-background); }
.bc-stage { --bc-notch: var(--color-surface-sunken); }
.bc-text-field__input:focus-visible, .bc-text-field__input.is-focus, .bc-select__field:focus-visible, .bc-select__field.is-focus { outline: none; border-color: var(--color-accent-default); box-shadow: inset 0 0 0 1px var(--color-accent-default); }
/* The primary tab's indicator rounds its top corners: md.comp.primary-navigation-tab.active-indicator-shape. */
.bc-tabs__tab::after { border-radius: 3px 3px 0 0; }
/* A raised part draws Material's key and ambient shadows for its height, exact at md.sys.elevation.level0 to level5 (material-web's elevation/internal/_elevation.scss). */
${raised.join("\n")}
`;

/** The Expressive springs, which replace the theme's motion in every component: only where the blend takes Material's motion. */
export const SPRINGS = `/* Transitions take M3 Expressive's springs (ExpressiveMotionTokens.kt): a colour change the default effects spring, md.sys.motion.spring.expressive.default.effects; the switch's thumb the fast spatial one, md.sys.motion.spring.expressive.fast.spatial. */
:where([class^="bc-"], [class*=" bc-"]) { ${spring("md.sys.motion.spring.expressive.default.effects")} }
.bc-switch__track::before { ${spring("md.sys.motion.spring.expressive.fast.spatial")} }
/* Reduced motion: every change lands at once, and the thumb drops its overshooting spring (prefers-reduced-motion, https://www.w3.org/TR/mediaqueries-5/#prefers-reduced-motion). */
@media (prefers-reduced-motion: reduce) {
  :where([class^="bc-"], [class*=" bc-"]) { --motion-duration-short: 0ms; }
  .bc-switch__track::before { ${spring("md.sys.motion.spring.expressive.default.effects")} --motion-duration-short: 0ms; }
}
`;
const layer = (springs: boolean) => `${LAYER}${springs ? SPRINGS : ""}`;

// Material's six elevation levels side by side, each at its height from md.sys.elevation.level0 to level5.
const ELEVATION_CSS = `.md-elevation { display: grid; place-items: center; inline-size: 4.5rem; block-size: 4.5rem; border-radius: var(--corner-container); background: var(--color-surface-raised); color: var(--color-text-default); ${cssFont("type.label")}; }
${LEVELS.map(({ level, height }) => `.md-elevation[data-level="${level}"] { box-shadow: ${shadowCss(`${height}px`)}; }`).join("\n")}`;
const ELEVATION = `<section class="bc-specimen" id="elevation" data-elevation><h2>elevation</h2><div class="bc-row">${LEVELS.map(({ level }) => `<div class="md-elevation" data-level="${level}">${level}</div>`).join("")}</div></section>`;

/**
 * The theme's role variables as the platform's resolutions give them, so the page draws Material's values whatever
 * base the theme starts from: the default mode on `:root`, each other mode in a `@media` block of its query, and each
 * mode pinned by `[data-theme="<mode>"]` on any element. A block holds every variable that differs between modes,
 * and resets (`initial`) one that a mode lacks, as the core's Web output does.
 */
export const variables = (resolved: Permutation[]): string => {
  // Each text style's tracking is a variable of its own beside it, as the Web output writes it (`withTracking`).
  const permutations = resolved.map((each) => ({ ...each, tokens: withTracking(each.tokens) }));
  const [first, ...rest] = permutations;
  if (!first) throw new Error("material: the renderer has no resolution to draw");
  const each = permutations.map(({ tokens }) => new Map(tokens.map((token) => [token.path, token])));
  const value = (token: Token) => cssValue(token);
  const varying = new Set([...each[0]!.keys()].filter((path) => each.some((tokens) => !tokens.has(path) || value(tokens.get(path)!) !== value(each[0]!.get(path)!))));
  for (const tokens of each.slice(1)) for (const path of tokens.keys()) if (!each[0]!.has(path)) varying.add(path);
  const block = (selector: string, index: number, indent = "") => {
    const lines = [`${indent}  color-scheme: ${permutations[index]!.mode.scheme};`, ...[...varying].map((path) => {
      const token = each[index]!.get(path);
      return `${indent}  ${cssVar({ segments: path.split(".") })}: ${token ? value(token) : "initial"};`;
    })];
    return `${indent}${selector} {\n${lines.join("\n")}\n${indent}}`;
  };
  const root = `:root {\n  color-scheme: ${first.mode.scheme};\n${[...each[0]!.values()].map((token) => `  ${cssVar(token)}: ${value(token)};`).join("\n")}\n}`;
  const media = rest.map((each, at) => {
    if (!each.mode.media) throw new Error(`material: the mode ${each.mode.name} has no media query`);
    return `@media ${each.mode.media} {\n${block(":root:not([data-theme])", at + 1, "  ")}\n}`;
  });
  return [root, ...media, ...permutations.map((each, at) => block(`[data-theme="${each.mode.name}"]`, at))].join("\n");
};

/** The renderer's stylesheet: the web renderer's token rules and Material 3's anatomy over them, with its springs when `springs`. */
export const componentCss = (components: Token[], modes: ComponentMode[], springs: boolean): string => `${webCss(components, SPEC, modes)}\n${layer(springs)}`;

const esc = (value: string) => value.replace(/[&<>"]/g, (char) => `&${({ "&": "amp", "<": "lt", ">": "gt", '"': "quot" })[char]};`);

/**
 * The static page: the gallery and the screens drawn as Material 3. Each component's section carries its row in the
 * spec's coverage table as data, for studio's source badge: `data-source` (published, derived, kept or none),
 * `data-source-name` (Material's name for it, when it has one) and `data-source-cite` (its Material 3 page). A last
 * section, `#elevation`, shows Material's six elevation levels. `icons` is the web renderer's (`breacan/web`).
 */
export const page = ({ name, variables, components, modes = [], icons, springs }: { name: string; variables: string; components: Token[]; modes?: ComponentMode[]; icons?: string; springs: boolean }): string => {
  let html = webPage({ name, variables, components, modes, icons }).replace("</style>", `${layer(springs)}${ELEVATION_CSS}\n</style>`).replace("\n</main>", `\n${ELEVATION}\n</main>`);
  if (!html.includes(LAYER)) throw new Error("material: the web renderer's page has no stylesheet to add the Material layer to");
  if (!html.includes(ELEVATION)) throw new Error("material: the web renderer's page has no main to add the elevation levels to");
  for (const [component, { platforms: { material } }] of Object.entries(SPEC.components)) {
    const open = `<section class="bc-specimen" id="component-${component}" data-component="${component}">`;
    if (!html.includes(open)) throw new Error(`material: the web renderer's page has no section for ${component}`);
    const source = ` data-source="${material.status}"${material.name ? ` data-source-name="${esc(material.name)}"` : ""} data-source-cite="${esc(material.cite!)}"`;
    html = html.replace(open, open.replace(">", `${source}>`));
  }
  return html;
};
