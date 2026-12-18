// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan/web`: the Web output, and the web layer that draws the component spec (components.json) in plain CSS and
// HTML. Its component stylesheet has four layers. The first sets each resolved component token as a custom property, such as
// `--comp-button-root-background`, so a theme's [components] reach it. The second applies each token
// to its part by the property table. The third is each component's structure: layout that no token names. The
// fourth is the interaction states, drawn the same for every component from the `state.*` roles and `color.focus`.
// The Web output writes the theme's stylesheet and this one, and Tartan's renderer (`renderTartan`, on the core's tartan base) draws a
// static page that shows every component in every state and the spec's screens. Another platform's renderer copies this shape: read the spec, map each property to the
// platform's own, and draw each component with the platform's real controls.
import { extname, join, normalize, relative, resolve } from "node:path";
import { defineAddon, defineOutput, type AnatomyTable, type OptionsOf, type OutputContext, type OutputFile, type OwnScreen, type PageFile, type PanelContext, type RenderedPage, type ScreenPage, type SystemContext, type Token, type Viewport } from "./addon.ts";
import { axes, casesOf, children, componentTokens, instanceMarks, marks, propProblems, SPEC, tabStates, type ComponentSpec, type ComponentToken, type ScreenNode, type Spec } from "./components.ts";
import { anatomySelector, cssFont, cssValue, cssVar, stylesheet, withTracking } from "./css.ts";
import { fontFiles } from "./fonts.ts";
import { isAbsent } from "./platforms.ts";

const variable = (path: string) => `var(--${path.replaceAll(".", "-")})`;
const esc = (value: unknown) => String(value).replace(/[&<>"]/g, (char) => `&${({ "&": "amp", "<": "lt", ">": "gt", '"': "quot" })[char]};`);

// A part's selectors when it is not an element of its own class: a pseudo-element, one per engine, or (after `=`)
// an element outside the component's root, as the backdrop holds the dialog.
const PARTS: Record<string, Record<string, string[]>> = {
  "text-field": { placeholder: [".bc-text-field__input::placeholder"] },
  select: {
    "picker-icon": [".bc-select__picker-icon", ".bc-select__field::picker-icon"],
    picker: [".bc-select__field::picker(select)"],
    option: [".bc-select__field option"],
  },
  checkbox: { indicator: [".bc-checkbox__control::after"] },
  radio: { indicator: [".bc-radio__control::before"] },
  switch: { thumb: [".bc-switch__track::before"] },
  slider: {
    track: [".bc-slider__input::-webkit-slider-runnable-track", ".bc-slider__input::-moz-range-track"],
    fill: [".bc-slider__input::-moz-range-progress"],
    thumb: [".bc-slider__input::-webkit-slider-thumb", ".bc-slider__input::-moz-range-thumb"],
  },
  progress: {
    track: [".bc-progress__track", ".bc-progress__track::-webkit-progress-bar"],
    fill: [".bc-progress__track::-webkit-progress-value", ".bc-progress__track::-moz-progress-bar"],
  },
  tabs: { "active-indicator": [".bc-tabs__tab::after"] },
  dialog: { backdrop: ["=.bc-dialog__backdrop", "=.bc-dialog::backdrop"] },
};
// Where a component's own state shows in the markup: the part that carries it, and the condition on that part.
const STATE: Record<string, Record<string, { on: string; when: string }>> = {
  checkbox: { selected: { on: "root", when: ":has(:checked)" } },
  radio: { selected: { on: "root", when: ":has(:checked)" } },
  switch: { selected: { on: "root", when: ":has(:checked)" } },
  chip: { selected: { on: "root", when: "[data-selected=\"true\"]" } },
  "list-item": { selected: { on: "root", when: "[data-selected=\"true\"]" } },
  tabs: { selected: { on: "tab", when: "[data-selected=\"true\"]" } },
  "text-field": { invalid: { on: "root", when: ":has([aria-invalid=\"true\"])" } },
};
// The real element the interaction states act on.
const FOCUSABLE: Record<string, string> = {
  button: ".bc-button", "icon-button": ".bc-icon-button", "text-field": ".bc-text-field__input", select: ".bc-select__field",
  checkbox: ".bc-checkbox__control", radio: ".bc-radio__control", switch: ".bc-switch__track", slider: ".bc-slider__input",
  chip: ".bc-chip", tabs: ".bc-tabs__tab", "list-item": ".bc-list-item",
};
// A component whose root holds one control dims whole, label and all, when the control is disabled.
const HOLDS_ONE = new Set(["text-field", "select", "checkbox", "radio", "switch", "slider"]);

const own = (component: string, part: string) => PARTS[component]?.[part] ?? [part === "root" ? `.bc-${component}` : `.bc-${component}__${part}`];
// A part the anatomy finds on an element its rules do not style: Chromium paints the slider's fill in the track's
// gradient, with no pseudo-element of its own, so the fill is found on the input.
const PAINTED: Record<string, Record<string, string[]>> = { slider: { fill: [".bc-slider__input"] } };
/** The page's anatomy table: each part's own selectors, before any variant or state scopes them. */
export const anatomyTable = (spec: Spec = SPEC): AnatomyTable => Object.fromEntries(Object.entries(spec.components).map(([name, component]) =>
  [name, Object.fromEntries(Object.keys(component.parts).map((part) => [part, [...own(name, part), ...(PAINTED[name]?.[part] ?? [])].map((each) => anatomySelector(each.replace(/^=/, "")))]))]));
// A combination's classes: the component's, and one for each axis value that is not the default.
const scopeOf = (name: string, component: ComponentSpec, combo: Record<string, string>) =>
  `.bc-${name}${marks(component, combo).map((value) => `.bc-${name}--${value}`).join("")}`;
// A selector under a scope: the root's own selector takes the scope in place, any other sits inside it.
const under = (scope: string, name: string, selector: string) =>
  new RegExp(`^\\.bc-${name}(?![\\w-])`).test(selector) ? `${scope}${selector.slice(`.bc-${name}`.length)}` : `${scope} ${selector}`;

const selectors = (spec: Spec, { component: name, combo, part, states }: ComponentToken): string[] => {
  const component = spec.components[name]!;
  const scope = scopeOf(name, component, combo);
  return own(name, part).map((each) => {
    if (each.startsWith("=")) return each.slice(1);
    let selector = each;
    let root = scope;
    for (const state of states) {
      const at = STATE[name]?.[state];
      if (!at) throw new Error(`web: no markup shows ${name}'s state ${state}`);
      if (at.on === "root") { root += at.when; continue; }
      const carrier = `.bc-${name}__${at.on}`;
      selector = selector.startsWith(carrier) ? `${carrier}${at.when}${selector.slice(carrier.length)}` : `${carrier}${at.when} ${selector}`;
    }
    return under(root, name, selector);
  });
};

// Components whose visual box can be smaller than `size.touch` and expand their hit area through a zero-layout `::after`
// overlay instead of outer margin (which otherwise leaks into parent container padding).
const HIT_OVERLAY = new Set(["button", "icon-button", "chip"]);

// Each token's declarations. `target` keeps the hit area: through a `::after` overlay for compact controls (`HIT_OVERLAY`),
// as a minimum height for taller parts, or as the root's minimum height when the part has no fixed height of its own.
const declare = (spec: Spec, token: ComponentToken): string => {
  const value = variable(token.path);
  const part = spec.components[token.component]!.parts[token.part]!;
  const sibling = (property: string) => (!token.states.length && part[property] !== undefined ? variable(token.path.replace(/[^.]+$/, property)) : undefined);
  switch (`${token.component}.${token.part}.${token.property}`) {
    case "checkbox.indicator.border-width": return `border-style: solid; border-width: 0 ${value} ${value} 0`;
    case "tabs.tablist.border-color": return `border-block-end-color: ${value}`;
    case "tabs.tablist.border-width": return `border-block-end-style: solid; border-block-end-width: ${value}`;
    case "slider.track.target": return "";
  }
  switch (token.property) {
    case "background": return `background-color: ${value}`;
    case "color": return `color: ${value}`;
    case "border-color": return `border-color: ${value}`;
    case "border-width": return `border-style: solid; border-width: ${value}`;
    case "corner": return `border-radius: ${value}`;
    case "padding-block": return `padding-block: ${value}`;
    case "padding-inline": return `padding-inline: ${value}`;
    case "gap": return `gap: ${value}`;
    case "width": return `inline-size: ${value}`;
    case "height": return `${part.type !== undefined ? "min-block-size" : "block-size"}: ${value}`;
    case "size": return `inline-size: ${value}; block-size: ${value}`;
    case "icon-size": return `--bc-icon-size: ${value}`;
    case "type": return cssFont(token.path);
    case "elevation": return `box-shadow: 0 ${value} calc(${value} * 3) color-mix(in srgb, var(--color-scrim) 50%, transparent)`;
    case "target": {
      const square = sibling("size");
      const tall = square ?? sibling("height");
      if (!tall) return `min-block-size: ${value}`;
      if (HIT_OVERLAY.has(token.component)) return "";
      return `min-block-size: max(${tall}, ${value})`;
    }
  }
  throw new Error(`web: no CSS for the property ${token.property}`);
};

const hitTarget = (spec: Spec, token: ComponentToken): string[] => {
  if (token.property !== "target" || !HIT_OVERLAY.has(token.component)) return [];
  const part = spec.components[token.component]!.parts[token.part]!;
  const sibling = (property: string) => (!token.states.length && part[property] !== undefined ? variable(token.path.replace(/[^.]+$/, property)) : undefined);
  const square = sibling("size");
  if (!(square ?? sibling("height"))) return [];
  const inset = `min(0px, calc((100% - ${variable(token.path)}) / 2))`;
  const box = square ? `inset: ${inset}` : `inset-block: ${inset}; inset-inline: 0`;
  return selectors(spec, token).map((selector) => `${selector}::after { content: ""; position: absolute; ${box}; }`);
};

// Each component's structure: layout and drawing that no token names.
const STRUCTURE: Record<string, string> = {
  button: `.bc-button { position: relative; display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; cursor: pointer; text-decoration: none; }`,
  "icon-button": `.bc-icon-button { position: relative; display: inline-grid; place-items: center; padding: 0; border: 0; cursor: pointer; }
.bc-icon { inline-size: var(--bc-icon-size); block-size: var(--bc-icon-size); overflow: hidden; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }`,
  "text-field": `.bc-text-field { display: grid; }
.bc-text-field__input { box-sizing: border-box; inline-size: 100%; }`,
  select: `.bc-select { display: grid; }
.bc-select__control { position: relative; display: grid; }
.bc-select__field { appearance: none; box-sizing: border-box; inline-size: 100%; }
.bc-select__picker-icon { position: absolute; inset-block: 0; inset-inline-end: var(--comp-select-field-padding-inline); display: grid; place-items: center; pointer-events: none; }
@supports (appearance: base-select) {
.bc-select__field, .bc-select__field::picker(select) { appearance: base-select; }
.bc-select__picker-icon { display: none; }
}`,
  checkbox: `.bc-checkbox { display: flex; align-items: center; cursor: pointer; }
.bc-checkbox__control { appearance: none; display: inline-grid; place-content: center; box-sizing: border-box; margin: 0; flex: none; cursor: pointer; }
.bc-checkbox__control::after { content: ""; inline-size: calc(var(--comp-checkbox-control-size) * 0.3); block-size: calc(var(--comp-checkbox-control-size) * 0.55); border-color: currentColor; transform: translateY(-10%) rotate(45deg); }`,
  radio: `.bc-radio { display: flex; align-items: center; cursor: pointer; }
.bc-radio__control { appearance: none; display: inline-grid; place-content: center; box-sizing: border-box; margin: 0; flex: none; cursor: pointer; }
.bc-radio__control::before { content: ""; transition: background-color var(--motion-duration-short) var(--motion-easing-standard); }
.bc-radio-group { display: grid; border: 0; margin: 0; padding: 0; }
.bc-radio-group legend { padding: 0; ${cssFont("comp.radio.root.type")}; }`,
  switch: `.bc-switch { display: flex; align-items: center; cursor: pointer; }
.bc-switch__track { appearance: none; position: relative; box-sizing: border-box; margin: 0; flex: none; cursor: pointer; }
.bc-switch__track::before { content: ""; position: absolute; inset-block-start: 50%; inset-inline-start: calc((var(--comp-switch-track-height) - var(--comp-switch-track-border-width) * 2 - var(--comp-switch-thumb-size)) / 2); translate: 0 -50%; transition: inset-inline-start var(--motion-duration-short) var(--motion-easing-standard), inline-size var(--motion-duration-short) var(--motion-easing-standard), block-size var(--motion-duration-short) var(--motion-easing-standard); }
.bc-switch__track:checked::before { inset-inline-start: calc(var(--comp-switch-track-width) - var(--comp-switch-track-border-width) * 2 - var(--comp-switch-thumb-selected-size) - (var(--comp-switch-track-height) - var(--comp-switch-track-border-width) * 2 - var(--comp-switch-thumb-selected-size)) / 2); }`,
  slider: `.bc-slider { display: grid; grid-template-columns: 1fr auto; align-items: center; }
.bc-slider__input { grid-column: 1 / -1; appearance: none; inline-size: 100%; margin: 0; min-block-size: var(--comp-slider-track-target); background: none; cursor: pointer; }
.bc-slider__input::-webkit-slider-runnable-track { background-image: linear-gradient(to right, var(--comp-slider-fill-background) var(--value, 50%), transparent 0); }
.bc-slider__input::-moz-range-progress { block-size: var(--comp-slider-track-height); border-radius: var(--comp-slider-track-corner); }
.bc-slider__input::-webkit-slider-thumb { appearance: none; border: 0; margin-block-start: calc((var(--comp-slider-track-height) - var(--comp-slider-thumb-size)) / 2); }
.bc-slider__input::-moz-range-thumb { border: 0; }`,
  chip: `.bc-chip { position: relative; display: inline-flex; align-items: center; box-sizing: border-box; cursor: pointer; }`,
  tabs: `.bc-tabs__tablist { display: flex; }
.bc-tabs__tab { position: relative; border: 0; cursor: default; }
.bc-tabs__tab::after { content: none; position: absolute; inset: auto var(--comp-tabs-tab-padding-inline) 0; }
.bc-tabs__tab[data-selected="true"]::after { content: ""; }`,
  card: `.bc-card { display: flex; flex-direction: column; box-sizing: border-box; min-inline-size: 0; }
.bc-card__headline, .bc-card__supporting { margin: 0; }`,
  "list-item": `.bc-list { list-style: none; margin: 0; padding: 0; }
.bc-list-item { display: flex; align-items: center; box-sizing: border-box; inline-size: 100%; text-align: start; text-decoration: none; cursor: default; }
.bc-list-item__leading { display: inline-grid; place-items: center; flex: none; }
.bc-list-item__text { display: grid; flex: 1; min-inline-size: 0; }`,
  dialog: `.bc-dialog { display: flex; flex-direction: column; position: relative; inset: auto; max-inline-size: 28rem; margin: 0; border: 0; }
.bc-dialog:not([open]) { display: none; }
.bc-dialog__headline, .bc-dialog__supporting { margin: 0; }
.bc-dialog__actions { display: flex; flex-wrap: wrap; justify-content: flex-end; }
.bc-dialog__backdrop { display: grid; place-items: center; padding: var(--comp-dialog-root-padding-block); }`,
  banner: `.bc-banner { display: grid; }
.bc-banner__headline, .bc-banner__supporting { margin: 0; }`,
  progress: `.bc-progress { display: grid; }
.bc-progress__track { appearance: none; inline-size: 100%; border: 0; overflow: hidden; }
.bc-progress__track::-webkit-progress-value { border-radius: var(--comp-progress-fill-corner); }`,
};

// The interaction states: a state layer of the content colour for hover and pressed, the focus ring, and the
// disabled opacity. `.is-hover`, `.is-pressed` and `.is-focus` show a state on a static page.
const layer = (role: string) => `background-image: linear-gradient(color-mix(in srgb, currentColor calc(${variable(role)} * 100%), transparent) 0 0)`;
const interaction = (name: string, focusable: string) => {
  const layered = name === "slider" ? "" : `${focusable}:hover:not(:disabled), ${focusable}.is-hover { ${layer("state.hover")}; }
${focusable}:active:not(:disabled), ${focusable}.is-pressed { ${layer("state.pressed")}; }
`;
  return `${focusable} { transition: background-color var(--motion-duration-short) var(--motion-easing-standard); }
${layered}${focusable}:focus-visible, ${focusable}.is-focus { outline: 2px solid var(--color-focus); outline-offset: 2px; }
${HOLDS_ONE.has(name) ? `.bc-${name}:has(:disabled), ` : ""}${focusable}:is(:disabled, [aria-disabled="true"]) { opacity: var(--state-disabled); cursor: not-allowed; }`;
};

// A component token's variable value: a token that aliases another reads that token's variable, so it follows each
// mode the stylesheet writes and each edit to the token it names; any other token holds its value.
const runtimeValue = (token: Token) => (token.alias ? `var(${cssVar({ segments: token.alias.split(".") })})` : cssValue(token));

/** One mode of the component tokens, as the stylesheet needs it. */
export interface ComponentMode { name: string; media?: string; components: Token[] }

/** The renderer's stylesheet: the default mode's component tokens as variables, then the rules that draw the spec.
 * Given every mode (the default first), each other mode also gets a `@media` block and every mode a `[data-theme]` pin,
 * each holding every token that differs between modes, so overlapping queries leave the later mode whole, as the Web
 * output's stylesheet does. */
export const componentCss = (styled: Token[], spec: Spec = SPEC, styledModes: ComponentMode[] = []): string => {
  // Each type token's tracking is a variable of its own beside it, which the `type` rules read (`cssFont`).
  const components = withTracking(styled);
  const modes = styledModes.map((mode) => ({ ...mode, components: withTracking(mode.components) }));
  const every = new Map(modes.flatMap((mode) => mode.components).concat(components).map((token) => [token.path, token]));
  const base = new Map(components.map((token) => [token.path, runtimeValue(token)]));
  // What varies: a token that differs from the default's, or that a mode has and the default lacks, or the reverse.
  const varying = new Set(modes.slice(1).flatMap((mode) => {
    const own = new Set(mode.components.map((token) => token.path));
    return [...mode.components.filter((token) => runtimeValue(token) !== base.get(token.path)).map((token) => token.path), ...[...base.keys()].filter((path) => !own.has(path))];
  }));
  // A token the mode lacks but another has is reset (`initial`), so a later block clears an earlier mode's value.
  const block = (selector: string, tokens: Token[], indent = "") => {
    const own = new Map(tokens.map((token) => [token.path, token]));
    const lines = [...varying].map((path) => `${indent}  ${cssVar(every.get(path)!)}: ${own.has(path) ? runtimeValue(own.get(path)!) : "initial"};`);
    return `${indent}${selector} {\n${lines.join("\n")}\n${indent}}`;
  };
  const blocks = varying.size ? [
    ...modes.slice(1).map((mode) => {
      if (!mode.media) throw new Error(`web: the mode ${mode.name} has no media query`);
      return `@media ${mode.media} {\n${block(":root:not([data-theme])", mode.components, "  ")}\n}`;
    }),
    ...modes.map((mode) => block(`[data-theme="${mode.name}"]`, mode.components)),
  ] : [];
  const line = (token: Token) => `  ${cssVar(token)}: ${runtimeValue(token)};`;
  const variables = [`:root {\n${components.map(line).join("\n")}\n}`, ...blocks].join("\n");
  const rules = componentTokens(spec).flatMap((token) => {
    const body = declare(spec, token);
    return [
      ...(body ? selectors(spec, token).map((selector) => `${selector} { ${body}; }`) : []),
      ...hitTarget(spec, token),
    ];
  });
  const structure = Object.keys(spec.components).map((name) => STRUCTURE[name]).filter(Boolean);
  const states = Object.entries(spec.components).filter(([, each]) => each.interactive).map(([name]) => interaction(name, FOCUSABLE[name]!));
  return `${[variables, rules.join("\n"), structure.join("\n"), states.join("\n")].join("\n\n")}\n`;
};

// The HTML: each component drawn with real elements and labels, from a node's props and, in the gallery, the state
// to show (`show`).
type Content = Record<string, any> & { show?: string; group?: { name: string; value?: string } };
let serial = 0;
const id = (stem: string) => `bc-${stem}-${++serial}`;
const showing = (content: Content) => (["hover", "pressed", "focus"].includes(content.show ?? "") ? ` is-${content.show}` : "");
const disabled = (content: Content) => (content.disabled ? " disabled" : "");
const checked = (content: Content) => (content.selected ? " checked" : "");
const classes = (name: string, content: Content, extra = "") => {
  const component = SPEC.components[name]!;
  const combo = Object.fromEntries(axes(component).map((axis) => [axis.name, (content[axis.name] as string | undefined) ?? axis.values[0]!]));
  return `bc-${name}${marks(component, combo).map((value) => ` bc-${name}--${value}`).join("")}${extra}`;
};

const ICONS: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
  delete: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
};
// An icon set the page draws as a font's glyphs, by the spec's icon names: each glyph's ligature.
// Material Symbols: https://fonts.google.com/icons.
const GLYPHS: Record<string, { className: string; names: Record<string, string> }> = {
  "Material Symbols Outlined": { className: "material-symbols-outlined", names: { search: "search", archive: "archive", delete: "delete", close: "close", chevron: "expand_more" } },
};
// A glyph's own styles, from Google's setup for Material Symbols (https://developers.google.com/fonts/docs/material_symbols#use_in_web):
// the ligature names the icon, at the icon size the component sets. The page names the face; studio loads it.
const GLYPH_CSS = `.material-symbols-outlined { font-family: "Material Symbols Outlined"; font-weight: normal; font-style: normal; font-size: var(--bc-icon-size, 24px); line-height: 1; letter-spacing: normal; text-transform: none; display: inline-block; white-space: nowrap; word-wrap: normal; direction: ltr; font-feature-settings: "liga"; -webkit-font-smoothing: antialiased; }`;
// The set the page draws its icons in, while `page` runs: strokes, or a set of `GLYPHS`.
let glyphs: (typeof GLYPHS)[string] | undefined;
const icon = (name: string) => (glyphs
  ? `<span class="bc-icon ${glyphs.className}" aria-hidden="true">${glyphs.names[name]}</span>`
  : `<svg class="bc-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`);

// The web's emphasis and tone for each dialog action role.
const ACTION: Record<string, Content> = { cancel: { emphasis: "text" }, confirm: {}, destructive: { tone: "danger" } };

const RENDER: Record<string, (content: Content) => string> = {
  button: (content) => `<button type="button"${instanceMarks("button", content)} class="${classes("button", content, showing(content))}"${disabled(content)}>${esc(content.label)}</button>`,
  "icon-button": (content) => `<button type="button"${instanceMarks("icon-button", content)} class="${classes("icon-button", content, showing(content))}" aria-label="${esc(content.label)}"${disabled(content)}>${icon(content.icon)}</button>`,
  "text-field": (content) => {
    const at = id("field");
    const error = content.invalid && content.error ? content.error : "";
    const described = [content.supporting && `${at}-supporting`, error && `${at}-error`].filter(Boolean).join(" ");
    return `<div${instanceMarks("text-field", content)} class="${classes("text-field", content)}"><label class="bc-text-field__label" for="${at}">${esc(content.label)}</label>`
      + `<input class="bc-text-field__input${showing(content)}" id="${at}" type="${esc(content.kind ?? "text")}"${content.value ? ` value="${esc(content.value)}"` : ""}${content.placeholder ? ` placeholder="${esc(content.placeholder)}"` : ""}${content.invalid ? ' aria-invalid="true"' : ""}${described ? ` aria-describedby="${described}"` : ""}${disabled(content)}>`
      + `${content.supporting ? `<span class="bc-text-field__supporting" id="${at}-supporting">${esc(content.supporting)}</span>` : ""}`
      + `${error ? `<span class="bc-text-field__error" id="${at}-error">${esc(error)}</span>` : ""}</div>`;
  },
  select: (content) => {
    const at = id("select");
    return `<div${instanceMarks("select", content)} class="${classes("select", content)}"><label class="bc-select__label" for="${at}">${esc(content.label)}</label><div class="bc-select__control">`
      + `<select class="bc-select__field${showing(content)}" id="${at}"${disabled(content)}>${(content.options as string[]).map((option) => `<option${option === content.value ? " selected" : ""}>${esc(option)}</option>`).join("")}</select>`
      + `<span class="bc-select__picker-icon">${icon("chevron")}</span></div></div>`;
  },
  checkbox: (content) => `<label${instanceMarks("checkbox", content)} class="${classes("checkbox", content)}"><input type="checkbox" class="bc-checkbox__control${showing(content)}"${checked(content)}${disabled(content)}><span>${esc(content.label)}</span></label>`,
  radio: (content) => {
    const selected = content.group ? content.group.value === content.value : content.selected;
    return `<label${instanceMarks("radio", { ...content, selected })} class="${classes("radio", content)}"><input type="radio" class="bc-radio__control${showing(content)}" name="${esc(content.group?.name ?? id("radio"))}"${content.value ? ` value="${esc(content.value)}"` : ""}${selected ? " checked" : ""}${disabled(content)}><span>${esc(content.label)}</span></label>`;
  },
  switch: (content) => `<label${instanceMarks("switch", content)} class="${classes("switch", content)}"><input type="checkbox" role="switch" class="bc-switch__track${showing(content)}"${checked(content)}${disabled(content)}><span>${esc(content.label)}</span></label>`,
  slider: (content) => {
    const at = id("slider");
    return `<div${instanceMarks("slider", content)} class="${classes("slider", content)}"><label class="bc-slider__label" for="${at}">${esc(content.label)}</label><output class="bc-slider__value" for="${at}">${esc(content.value)}</output>`
      + `<input type="range" class="bc-slider__input${showing(content)}" id="${at}" min="0" max="100" value="${esc(content.value)}" style="--value: ${Number(content.value)}%"${disabled(content)}></div>`;
  },
  chip: (content) => `<button type="button"${instanceMarks("chip", content)} class="${classes("chip", content, showing(content))}" data-selected="${content.selected ? "true" : "false"}"${disabled(content)}>${esc(content.label)}</button>`,
  tabs: (content) => {
    const at = id("tabs");
    const tabs = content.tabs as string[];
    // The gallery shows a state on the second tab, and `selected` moves the selection to it.
    const current = content.show === "selected" ? 1 : Math.max(0, tabs.indexOf(content.value));
    const marked = (index: number) => index === 1 && current !== 1;
    // A static specimen: no tablist, tab or tabpanel roles, since the page has no script to give them the WAI-ARIA tabs
    // keyboard pattern (arrow keys between tabs, one tab stop); a project that makes real tabs from these tokens adds it.
    return `<div${instanceMarks("tabs", content, [])} class="${classes("tabs", content)}"><div class="bc-tabs__tablist">${tabs.map((tab, index) =>
      `<span class="bc-tabs__tab${marked(index) ? showing(content) : ""}" id="${at}-${index}" data-selected="${index === current}" data-state="${tabStates(index === current, marked(index), content)}"${marked(index) && content.disabled ? ' aria-disabled="true"' : ""}>${esc(tab)}</span>`).join("")}</div>`
      + `<div class="bc-tabs__tabpanel" id="${at}-panel">${esc(content.panel)}</div></div>`;
  },
  card: (content) => `<article${instanceMarks("card", content)} class="${classes("card", content)}"><h3 class="bc-card__headline">${esc(content.headline)}</h3>${content.supporting ? `<p class="bc-card__supporting">${esc(content.supporting)}</p>` : ""}`
    + `${((content.children ?? []) as ScreenNode[]).map(node).join("")}</article>`,
  "list-item": (content) => `<div${instanceMarks("list-item", content)}${content.disabled ? ' aria-disabled="true"' : ""} class="${classes("list-item", content, showing(content))}"${content.selected ? ' data-selected="true"' : ""}>`
    + `${content.leading ? `<span class="bc-list-item__leading" aria-hidden="true">${esc(content.leading)}</span>` : ""}<span class="bc-list-item__text"><span class="bc-list-item__headline">${esc(content.headline)}</span>`
    + `${content.supporting ? `<span class="bc-list-item__supporting">${esc(content.supporting)}</span>` : ""}</span>${content.trailing ? `<span class="bc-list-item__trailing">${esc(content.trailing)}</span>` : ""}</div>`,
  dialog: (content) => {
    const at = id("dialog");
    const actions = (content.actions as { label: string; role: string }[]).map(({ label, role }) => RENDER.button!({ ...ACTION[role], label })).join("");
    return `<dialog open${instanceMarks("dialog", content)} class="${classes("dialog", content)}" aria-labelledby="${at}-headline"${content.supporting ? ` aria-describedby="${at}-supporting"` : ""}><h2 class="bc-dialog__headline" id="${at}-headline">${esc(content.headline)}</h2>`
      + `${content.supporting ? `<p class="bc-dialog__supporting" id="${at}-supporting">${esc(content.supporting)}</p>` : ""}<div class="bc-dialog__actions">${actions}</div></dialog>`;
  },
  banner: (content) => `<div${instanceMarks("banner", content)} class="${classes("banner", content)}" role="${content.tone === "danger" ? "alert" : "status"}"><p class="bc-banner__headline">${esc(content.headline)}</p>${content.supporting ? `<p class="bc-banner__supporting">${esc(content.supporting)}</p>` : ""}</div>`,
  progress: (content) => {
    const at = id("progress");
    return `<div${instanceMarks("progress", content)} class="${classes("progress", content)}"><label class="bc-progress__label" for="${at}">${esc(content.label)}</label><progress class="bc-progress__track" id="${at}" max="100" value="${esc(content.value)}">${esc(content.value)}%</progress></div>`;
  },
};

const LAYOUT: Record<string, string> = { stack: "bc-stack", row: "bc-row", grid: "bc-grid", split: "bc-split", center: "bc-center" };
const node = (each: ScreenNode): string => {
  if ("component" in each) {
    const render = RENDER[each.component];
    if (!render) throw new Error(`web: no renderer for the component ${each.component}`);
    return render(each as Content);
  }
  if ("radio-group" in each) {
    const group = { name: id("group"), value: each.value };
    return `<fieldset class="bc-radio-group"><legend>${esc(each["radio-group"])}</legend>${each.children.map((child) => node({ ...child, group } as ScreenNode)).join("")}</fieldset>`;
  }
  if ("list" in each) return `<ul class="bc-list">${each.list.map((item) => `<li>${node(item)}</li>`).join("")}</ul>`;
  const [kind] = Object.keys(each);
  return `<div class="${LAYOUT[kind!]}">${children(each).map(node).join("")}</div>`;
};
const backdrop = (html: string) => `<div class="bc-dialog__backdrop">${html}</div>`;

/** One component as HTML, from its props and the state to show. */
export const renderComponent = (name: string, content: Record<string, unknown>, show?: string): string => {
  const component = SPEC.components[name];
  const wrong = propProblems(name, content);
  if (!component || wrong.length) throw new Error(`web: ${wrong.join("; ")}`);
  const prop = Object.entries(component.props).find(([, each]) => each.state !== undefined && each.state === show)?.[0];
  return node({ component: name, ...content, ...(show && { show }), ...(prop && { [prop]: true }) } as ScreenNode);
};
/** One screen as HTML: its layout, and its overlay over a scrim. */
export const renderScreen = ({ layout, overlay }: { layout: ScreenNode; overlay?: ScreenNode }): string =>
  `<div class="bc-stage${overlay ? " bc-stage--overlaid" : ""}">${node(layout)}${overlay ? `<div class="bc-overlay">${backdrop(node(overlay))}</div>` : ""}</div>`;

// The gallery: each component in each of its cases (`casesOf`).
const gallery = (spec: Spec) => Object.entries(spec.components).map(([name, component]) => {
  const draw = (html: string) => (name === "dialog" ? backdrop(html) : html);
  const cases = casesOf(component).map(({ label, state, combo }): [string, string] => [label, draw(renderComponent(name, { ...component.example, ...combo }, state === "default" ? undefined : state))]);
  return `<section class="bc-specimen" id="component-${name}" data-component="${name}"><h2>${esc(name)}</h2>`
    + `<div class="bc-cases">${cases.map(([label, html]) => `<figure class="bc-case" data-case="${esc(label)}">${html}<figcaption>${esc(label)}</figcaption></figure>`).join("")}</div></section>`;
}).join("\n");

// The page's own frame, outside the spec: a column, the gallery's cases and the screens' layouts.
const FRAME = `body { margin: 0; background: var(--color-surface-default); color: var(--color-text-default); ${cssFont("type.body")}; }
main { display: grid; gap: var(--space-2xl); max-inline-size: 72rem; margin: 0 auto; padding: var(--space-xl) var(--space-md); }
h1 { ${cssFont("type.display")}; margin: 0; } h2 { ${cssFont("type.title")}; margin: 0; }
.bc-specimen, .bc-screen { display: grid; gap: var(--space-md); }
.bc-cases { display: grid; grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr)); gap: var(--space-md); }
.bc-case { display: grid; gap: var(--space-xs); align-content: start; justify-items: start; margin: 0; }
.bc-case > div, .bc-case > article, .bc-case > label { justify-self: stretch; }
.bc-case figcaption { ${cssFont("type.caption")}; color: var(--color-text-muted); }
.bc-stage { position: relative; padding: var(--space-lg); border: 1px solid var(--color-border-default); border-radius: var(--corner-container); background: var(--color-surface-sunken); overflow: hidden; }
.bc-stage--overlaid { min-block-size: 28rem; }
.bc-overlay { position: absolute; inset: 0; display: grid; }
.bc-stack { display: grid; gap: var(--space-md); }
.bc-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-xs); }
.bc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr)); gap: var(--space-md); }
.bc-split { display: grid; grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr)); gap: var(--space-lg); align-items: start; }
.bc-center { display: grid; justify-items: center; } .bc-center > * { inline-size: min(100%, 26rem); }`;

/**
 * The static page: the gallery and the screens, on the theme's variables and the renderer's stylesheet. `icons` is the
 * icon set it draws in: a set of glyphs it knows, such as Material Symbols Outlined, draws as that font's glyphs, and
 * any other, or none, as plain strokes.
 */
export const page = ({ name, variables, components, modes = [], icons }: { name: string; variables: string; components: Token[]; modes?: ComponentMode[]; icons?: string }): string => {
  const spec = SPEC;
  serial = 0;
  glyphs = icons === undefined ? undefined : GLYPHS[icons];
  try {
    const screens = Object.entries(spec.screens).map(([screen, each]) =>
      `<section class="bc-screen" id="screen-${screen}" data-screen="${screen}"><h2>${esc(screen)}</h2>${renderScreen(each)}</section>`).join("\n");
    return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} components</title>
<style>
${variables}
${componentCss(components, SPEC, modes)}
${glyphs ? GLYPH_CSS : ""}
${FRAME}
</style>
</head>
<body>
<main>
<h1>${esc(name)}</h1>
${gallery(spec)}
${screens}
</main>
</body>
</html>
`;
  } finally { glyphs = undefined; }
};

/** The icon set a resolution names: `icon.set`, or its first family. */
export const iconSet = (tokens: Token[]): string | undefined => {
  const set = [tokens.find((token) => token.path === "icon.set")?.value].flat()[0];
  return typeof set === "string" ? set : undefined;
};

// Tartan's renderer, on the core's tartan base (builtins.ts): the page inlines the stylesheet the Web output writes from
// the same family, so it opens by itself. It draws its icons in the theme's icon set, whose face studio loads. Studio
// draws it; no build writes it. It draws the platform it is told in that platform's family with its blend applied;
// so, standing in for iOS, it draws iOS's values.
export const renderTartan = (context: SystemContext<unknown>): RenderedPage => {
  const { theme: { name }, platforms, platform } = context;
  const permutations = platforms[platform]!.permutations;
  const [{ components }] = permutations;
  const modes = permutations.map((each) => ({ name: each.mode.name, media: each.mode.media, components: each.components }));
  return { html: page({ name, variables: stylesheet(permutations), components, modes, icons: iconSet(permutations[0]!.tokens) }), anatomy: anatomyTable() };
};

/** Tartan's web layer: components.css from the platform's family with its blend applied. */
export const tartanLayer = ({ platforms, platform }: SystemContext<unknown>): string => {
  const permutations = platforms[platform]!.permutations;
  const [{ components }] = permutations;
  const modes = permutations.map((each) => ({ name: each.mode.name, media: each.mode.media, components: each.components }));
  return componentCss(components, SPEC, modes);
};

const webOptions = {
  path: { type: "string", description: "The folder the Web output's files go in, from the project root.", default: "src/styles" },
  stylesheet: { type: "string", description: "The stylesheet of custom properties for every role, a file in path.", default: "tokens.css" },
  fonts: { type: "string", description: "The folder fonts.css, the font files and their licences go in, from path.", default: "fonts" },
  components: { type: "boolean", description: "Whether it writes components.css, the components' stylesheet in the style of the design system Web follows; false leaves it out.", default: true },
} as const;

/**
 * The Web output's files a reader takes by role (`readWeb`): the stylesheet, components.css unless `components: false`,
 * and the web files of the system Web follows, such as Material's md-sys.css, in the order Web writes them (none for
 * Tartan). The font files are not among them.
 */
export interface WebFiles {
  stylesheet: OutputFile;
  components?: OutputFile;
  system: OutputFile[];
}

// Each list of files this output's write returned, with the files in it by role. output("web") hands a reader that
// very list, so a list found here is this output's, and another output named "web" is not. The map is kept under a
// global symbol, so a reader that loads another copy of the core still finds it.
const WRITTEN = Symbol.for("breacan.web.written");
const written: WeakMap<OutputFile[], WebFiles> = ((globalThis as Record<symbol, unknown>)[WRITTEN] ??= new WeakMap()) as WeakMap<OutputFile[], WebFiles>;
const META = Symbol.for("breacan.web.meta");
const meta: WeakMap<OutputFile[], { folder: string; fonts: string }> = ((globalThis as Record<symbol, unknown>)[META] ??= new WeakMap()) as WeakMap<OutputFile[], { folder: string; fonts: string }>;

// The Web output: the stylesheet of Web's family with Web's blend applied, the files of each served face the theme
// names (./fonts.ts), components.css from the layer of the design system Web follows (Tartan's unless that system gives
// its own), and that system's own web files, each in the output's folder. A reader takes them by role through readWeb.
const COMPONENTS = "components.css";
const write = async ({ platforms, options, layer, warn }: OutputContext<OptionsOf<typeof webOptions>>): Promise<OutputFile[]> => {
  if (options.stylesheet === "" || /[\\/]$/.test(options.stylesheet)) throw new Error(`web: option "stylesheet" must name a file in path, such as "tokens.css", not ${JSON.stringify(options.stylesheet)}`);
  const resolved = platforms.web!.permutations;
  const at = (file: string) => join(options.path, file);
  const system = layer("web");
  const own = await system.webFiles();
  // components.css is the components' stylesheet, the system's webLayer, whether or not the output writes it.
  const taken = own.find((file) => normalize(file.path) === COMPONENTS);
  if (taken) throw new Error(`web: the web files of ${system.system} include ${taken.path}, which is the components' stylesheet's name (the system's webLayer gives it); name the file another way`);
  const stylesheetFile = { path: at(options.stylesheet), content: stylesheet(resolved) };
  const componentsFile = options.components ? { path: at(COMPONENTS), content: await system.webLayer() } : undefined;
  const named: [string, OutputFile[]][] = [
    [`the stylesheet ${options.stylesheet}`, [stylesheetFile]],
    ["the fonts", fontFiles(resolved.flatMap((each) => each.tokens), at(options.fonts), process.cwd(), warn)],
    ...(componentsFile ? [[COMPONENTS, [componentsFile]] as [string, OutputFile[]]] : []),
    [`the web files of ${system.system}`, own.map((file) => ({ ...file, path: at(file.path) }))],
  ];
  // Two of its own files at one path would leave one of them unwritten, so it names both and what to change.
  const seen = new Map<string, string>();
  for (const [what, files] of named) {
    for (const { path } of files) {
      const first = seen.get(path);
      if (first !== undefined) throw new Error(`web: ${first} and ${what} both write ${path}; give stylesheet or fonts another name${options.components ? ", or set components: false" : ""}`);
      seen.set(path, what);
    }
  }
  const files = named.flatMap(([, each]) => each);
  written.set(files, { stylesheet: stylesheetFile, ...(componentsFile && { components: componentsFile }), system: named.at(-1)![1] });
  meta.set(files, { folder: options.path, fonts: options.fonts });
  return files;
};

/** The Web output: `addons: [web]` in breacan.config.ts, which breacan init writes. A project without it has no stylesheet. */
const web = defineAddon({ name: "web", parts: [defineOutput({ name: "web", title: "Web", group: "apps", summary: "The stylesheet of custom properties for every role, the fonts, and the components' stylesheet in the style of the design system Web follows.", platforms: ["web"], options: webOptions, write })] });
export default web;

/**
 * The Web output's files by role, for another output that reads them: `readWeb(context, { by: "tailwind" })`. It
 * confirms the project's output "web" is this one, breacan/web's, and fails naming `by` when it is another output of
 * that name. A project without the Web output, or with Web switched off, fails saying to add it, or gives `undefined`
 * with `ifPresent`. `components` is absent where the config sets `components: false`.
 */
export async function readWeb(context: Pick<OutputContext<unknown>, "output">, when: { by: string; ifPresent?: false }): Promise<WebFiles>;
export async function readWeb(context: Pick<OutputContext<unknown>, "output">, when: { by: string; ifPresent: boolean }): Promise<WebFiles | undefined>;
export async function readWeb({ output }: Pick<OutputContext<unknown>, "output">, { by, ifPresent = false }: { by: string; ifPresent?: boolean }): Promise<WebFiles | undefined> {
  // Absence comes from the lookup itself; an error from inside the output's writer passes through as it is.
  const files = await output("web", { ifPresent: true });
  if (isAbsent(files)) {
    if (ifPresent) return undefined;
    throw new Error(`${by} reads the Web output's stylesheet, and this project has no Web output, or switches Web off: in breacan.config.ts, add import web from "breacan/web" and list web in addons, such as addons: [web, ${by}]`);
  }
  const found = written.get(files);
  if (!found) throw new Error(`${by} reads the Web output's stylesheet, and the output "web" here is not breacan/web's: give the project's own output another name, and add import web from "breacan/web" with web in addons`);
  return found;
}

/** Options for `webScreen`: a declarative Studio screen backed by the Web output's stylesheets and project-local HTML/CSS. */
export interface WebScreenOptions {
  /** Screen identifier, used in Studio URLs and `cols=screen:<name>`. */
  name: string;
  /** Human-readable title shown in Studio. */
  title: string;
  /** Viewport size (e.g. `"desktop"`, `"tv"`, `"phone"`, `"tablet"`, or `{ width, height }`). */
  viewport?: Viewport;
  /** HTML body markup: a file path (resolved from `root`, or the project root) or a loader function. */
  html: string | ((context: PanelContext<Record<string, unknown>>) => string | Promise<string>);
  /** Optional CSS file path or list of paths, inlined in order after the Web output's stylesheets. */
  css?: string | string[];
  /** Optional base directory for resolving relative `html` and `css` paths (e.g. `import.meta.dirname`). */
  root?: string;
  /** Optional extra files served beside the screen, or a function returning them. */
  files?: PageFile[] | ((context: PanelContext<Record<string, unknown>>) => PageFile[] | Promise<PageFile[]>);
  /**
   * Optional brand assets from `context.theme.assets` to serve beside the screen and substitute into HTML/CSS
   * (`{{<key>.src}}`, `{{<key>.alt}}`, `{{asset.<key>.src}}`, `{{asset.<key>.alt}}`). Pass `true` to expose every
   * theme asset under `assets/`, or a map of asset key to served path (e.g. `{ mark: "mark.svg", "texture.grain": "grain.jpg" }`).
   */
  assets?: boolean | Record<string, string>;
  /** Optional extra anatomy entries merged over the auto-extracted `anatomyTable()` entries. */
  anatomy?: AnatomyTable;
}

const withModeSuffix = (target: string, mode: string): string => {
  const ext = extname(target);
  return ext ? `${target.slice(0, -ext.length)}-${mode}${ext}` : `${target}-${mode}`;
};

const isSafeAssetTarget = (target: string): boolean => {
  const plain = target.replace(/^\.\//, "");
  return plain !== "" && !plain.startsWith("/") && !plain.includes("\\") && !plain.includes("\0")
    && plain.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
};

/**
 * Creates an `OwnScreen` that draws a project's HTML/CSS screen on the Web output's stylesheets (`fonts.css`, theme
 * stylesheet, system web files and `components.css`), reads every local file through `context.read()` so Studio reloads
 * it live on edits, and extracts the anatomy table for every marked `data-component` automatically.
 */
export const webScreen = (options: WebScreenOptions): OwnScreen => {
  const { name, title, viewport, html, css, root, files, assets, anatomy: extraAnatomy } = options;
  if (typeof name !== "string" || !name.trim()) throw new Error("webScreen: name must be a non-empty string");
  if (typeof title !== "string" || !title.trim()) throw new Error(`webScreen "${name}": title must be a non-empty string`);
  if (typeof html !== "function" && (typeof html !== "string" || !html.trim())) throw new Error(`webScreen "${name}": html must be a file path or a function`);
  const cssPaths = css === undefined ? [] : Array.isArray(css) ? css : [css];
  if (!cssPaths.every((each) => typeof each === "string" && each.trim() !== "")) throw new Error(`webScreen "${name}": css must be a file path or a list of file paths`);
  if (root !== undefined && (typeof root !== "string" || !root.trim())) throw new Error(`webScreen "${name}": root must be a non-empty directory path`);
  if (assets !== undefined && typeof assets !== "boolean") {
    if (assets === null || typeof assets !== "object" || Array.isArray(assets)) throw new Error(`webScreen "${name}": assets must be true, false, or an object mapping asset keys to file paths`);
    for (const [key, target] of Object.entries(assets)) {
      if (!key.trim() || typeof target !== "string" || !isSafeAssetTarget(target)) {
        throw new Error(`webScreen "${name}": assets[${JSON.stringify(key)}] must be a relative file path, not ${JSON.stringify(target)}`);
      }
    }
  }
  const pathOf = (file: string) => (root !== undefined ? resolve(root, file) : file);

  return {
    name,
    title,
    ...(viewport !== undefined && { viewport }),
    async page(context): Promise<ScreenPage> {
      const web = await readWeb(context, { by: `screen "${name}"` });
      const rawWebFiles = await context.output("web");
      const info = meta.get(rawWebFiles);
      if (!info) throw new Error(`webScreen "${name}": could not read Web output folder metadata`);
      const rel = (filePath: string) => relative(info.folder, filePath).split("\\").join("/");
      const webFiles: PageFile[] = rawWebFiles.map((file) => ({ path: rel(file.path), content: file.content }));
      const fontsCss = join(info.fonts, "fonts.css").split("\\").join("/").replace(/^\.\//, "");
      const stylesheets = [
        ...(webFiles.some((file) => file.path === fontsCss) ? [fontsCss] : []),
        rel(web.stylesheet.path),
        ...web.system.filter((file) => file.path.endsWith(".css")).map((file) => rel(file.path)),
        ...(web.components ? [rel(web.components.path)] : []),
      ];

      const [bodyRaw, cssTexts, extraFiles] = await Promise.all([
        typeof html === "function" ? html(context) : context.read(pathOf(html)),
        Promise.all(cssPaths.map((each) => context.read(pathOf(each)))),
        typeof files === "function" ? files(context) : (files ?? []),
      ]);

      const assetFiles: PageFile[] = [];
      const replacements: [string, string][] = [];
      if (assets) {
        const entries: [string, string][] = assets === true
          ? context.theme.assets.map((asset) => [asset.key, `assets/${asset.key}${extname(asset.path)}`])
          : Object.entries(assets);
        for (const [key, target] of entries) {
          const found = context.theme.assets.find((asset) => asset.key === key);
          if (!found) throw new Error(`webScreen "${name}": theme.toml's [assets] names no "${key}"`);
          const hasModes = found.modes !== undefined && Object.keys(found.modes).length > 0;
          const servedFor = (modeName: string) => (hasModes ? withModeSuffix(target, modeName) : target);
          if (hasModes) {
            const perMode = await Promise.all(context.theme.modes.map(async ({ name: modeName }) => ({
              path: servedFor(modeName),
              content: await context.readBytes(found.modes?.[modeName] ?? found.path),
            })));
            assetFiles.push(...perMode);
          } else {
            assetFiles.push({ path: target, content: await context.readBytes(found.path) });
          }
          const src = servedFor(context.mode.name);
          const alt = esc(found.alt ?? "");
          replacements.push([`{{asset.${key}.src}}`, src], [`{{asset.${key}.alt}}`, alt], [`{{${key}.src}}`, src], [`{{${key}.alt}}`, alt]);
        }
      }

      const substitute = (text: string) => replacements.reduce((acc, [token, value]) => acc.replaceAll(token, value), text);
      const body = substitute(bodyRaw);
      const styles = cssTexts.map(substitute).join("\n");
      const styleBlock = styles ? `<style>\n${styles}\n</style>\n` : "";
      const document = `<!doctype html>
<html lang="en" data-theme="${esc(context.mode.name)}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${stylesheets.map((sheet) => `<link rel="stylesheet" href="${esc(sheet)}">`).join("\n")}
${styleBlock}</head>
<body>
${body}
</body>
</html>
`;
      const marked = new Set([...body.matchAll(/\bdata-component="([^"]+)"/g)].map(([, component]) => component!));
      const extracted = Object.fromEntries(Object.entries(anatomyTable()).filter(([component]) => marked.has(component)));
      const anatomy = extraAnatomy ? { ...extracted, ...extraAnatomy } : extracted;
      return {
        html: document,
        files: [...webFiles, ...assetFiles, ...extraFiles],
        ...(Object.keys(anatomy).length > 0 && { anatomy }),
      };
    },
  };
};
