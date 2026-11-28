// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan/web`: the web renderer, which draws the component spec (components.json) in plain CSS and HTML. Its
// stylesheet has three layers. The first sets each component token as a custom property that aliases its role's,
// so `--comp-button-root-background: var(--color-accent-default)`. The second applies each token to its part, by a
// fixed property map. The third is each component's structure, the geometry no role names, and the interaction
// states, drawn the same for every component from the `state.*` roles and `color.focus`.
// The `web` output writes the stylesheet and a static page that shows every component in every state and the
// spec's screens, built on the css output's variables. Another platform's renderer copies this shape: read the
// spec, map each property to the platform's own, and draw each component with the platform's real controls.
import { join } from "node:path";
import { defineAddon, defineOutput, type OutputContext, type OutputFile } from "./addon.ts";
import { children, componentTokens, INTERACTION, SPEC, TRANSPARENT, type ComponentToken, type ScreenNode, type Spec } from "./components.ts";

const kebab = (path: string) => `--${path.replaceAll(".", "-")}`;
const ref = (path: string) => `var(${kebab(path)})`;
const esc = (value: unknown) => String(value).replace(/[&<>"]/g, (char) => `&${({ "&": "amp", "<": "lt", ">": "gt", '"': "quot" })[char]};`);

// Each property as CSS declarations, given the token's custom property.
const DECLARE: Record<string, (value: string) => string> = {
  background: (value) => `background-color: ${value}`,
  color: (value) => `color: ${value}`,
  "border-color": (value) => `border: 1px solid ${value}`,
  corner: (value) => `border-radius: ${value}`,
  "padding-block": (value) => `padding-block: ${value}`,
  "padding-inline": (value) => `padding-inline: ${value}`,
  gap: (value) => `gap: ${value}`,
  "min-height": (value) => `min-block-size: ${value}`,
  size: (value) => `inline-size: ${value}; block-size: ${value}`,
  type: (value) => `font: ${value}`,
  elevation: (value) => `box-shadow: 0 ${value} calc(${value} * 3) color-mix(in srgb, var(--color-scrim) 50%, transparent)`,
};

// A part's selectors, when a part is not an element of its own class: a pseudo-element, or one per engine. A
// selector after `=` stands alone, outside the component's root, as the dialog's backdrop holds the dialog.
const PARTS: Record<string, Record<string, string[]>> = {
  "text-field": { placeholder: [".bc-text-field__input::placeholder"] },
  select: { picker: [".bc-select__button::picker(select)"], option: [".bc-select__button option"] },
  radio: { "checked-indicator": [".bc-radio__indicator::before"] },
  switch: { thumb: [".bc-switch__track::before"] },
  slider: {
    track: [".bc-slider__input::-webkit-slider-runnable-track", ".bc-slider__input::-moz-range-track"],
    fill: [".bc-slider__input::-moz-range-progress"],
    handle: [".bc-slider__input::-webkit-slider-thumb", ".bc-slider__input::-moz-range-thumb"],
  },
  progress: {
    track: [".bc-progress__track", ".bc-progress__track::-webkit-progress-bar"],
    indicator: [".bc-progress__track::-webkit-progress-value", ".bc-progress__track::-moz-progress-bar"],
  },
  tabs: { indicator: [".bc-tabs__tab[aria-selected=\"true\"]::after"] },
  dialog: { backdrop: [".bc-dialog::backdrop", "=.bc-dialog__backdrop"] },
};
// A component state as a condition: on the component's root, or on the part itself.
const WHEN: Record<string, { root?: string; self?: string }> = {
  checked: { root: ":has(:checked)" },
  invalid: { root: ":has([aria-invalid=\"true\"])" },
  selected: { self: ":is([aria-pressed=\"true\"], [aria-selected=\"true\"])" },
};
// The real element the interaction states act on, for each interactive component.
const FOCUSABLE: Record<string, string> = {
  button: ".bc-button", "icon-button": ".bc-icon-button", "text-field": ".bc-text-field__input", select: ".bc-select__button",
  checkbox: ".bc-checkbox__indicator", radio: ".bc-radio__indicator", switch: ".bc-switch__track", slider: ".bc-slider__input",
  chip: ".bc-chip", tabs: ".bc-tabs__tab", "list-item": ".bc-list-item",
};

const selectors = ({ component, variant, state, part }: ComponentToken): string[] => {
  const root = `.bc-${component}${variant ? `.bc-${component}--${variant}` : ""}`;
  const own = PARTS[component]?.[part] ?? [part === "root" ? `.bc-${component}` : `.bc-${component}__${part}`];
  return own.map((each) => {
    if (each.startsWith("=")) return each.slice(1);
    // A part's own rule stays one class deep, so the structure, which follows it, can refine it.
    if (!variant && !state) return each;
    let selector = each;
    const when = state ? WHEN[state] : undefined;
    if (when?.self) selector = selector.replace(/(::.*)?$/, (pseudo) => `${when.self}${pseudo}`);
    const scope = `${root}${when?.root ?? ""}`;
    if (selector.startsWith(`.bc-${component}`) && !selector.startsWith(`.bc-${component}__`) && !selector.startsWith(`.bc-${component}-`)) {
      return `${scope}${selector.slice(`.bc-${component}`.length)}`;
    }
    return `${scope} ${selector}`;
  });
};

// Each component's structure: geometry and layout that no role names. It reads only the component's own tokens and
// the motion, state and scrim roles.
const STRUCTURE: Record<string, string> = {
  button: `.bc-button { display: inline-flex; align-items: center; justify-content: center; border: 1px solid transparent; cursor: pointer; text-decoration: none; }`,
  "icon-button": `.bc-icon-button { display: inline-grid; place-items: center; padding: 0; border: 0; cursor: pointer; }
.bc-icon-button__icon { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }`,
  "text-field": `.bc-text-field { display: grid; }
.bc-text-field__input { box-sizing: border-box; inline-size: 100%; }
.bc-text-field__error:empty { display: none; }`,
  select: `.bc-select { display: grid; position: relative; }
.bc-select__button { box-sizing: border-box; inline-size: 100%; }
@supports (appearance: base-select) { .bc-select__button, .bc-select__button::picker(select) { appearance: base-select; } }
.bc-select__picker-icon { display: none; }`,
  checkbox: `.bc-checkbox { display: flex; align-items: center; cursor: pointer; }
.bc-checkbox__indicator { appearance: none; display: inline-grid; place-content: center; margin: 0; flex: none; cursor: pointer; }
.bc-checkbox__indicator:checked::after { content: ""; inline-size: calc(var(--comp-checkbox-indicator-size) * 0.3); block-size: calc(var(--comp-checkbox-indicator-size) * 0.55); border: solid currentColor; border-width: 0 2px 2px 0; transform: translateY(-10%) rotate(45deg); }`,
  radio: `.bc-radio { display: flex; align-items: center; cursor: pointer; }
.bc-radio__indicator { appearance: none; display: inline-grid; place-content: center; margin: 0; flex: none; cursor: pointer; }
.bc-radio__indicator::before { content: ""; inline-size: calc(var(--comp-radio-indicator-size) / 2); aspect-ratio: 1; transform: scale(0); transition: transform var(--motion-duration-short) var(--motion-easing-standard); }
.bc-radio__indicator:checked::before { transform: scale(1); }`,
  switch: `.bc-switch { display: flex; align-items: center; cursor: pointer; }
.bc-switch__track { appearance: none; position: relative; margin: 0; flex: none; inline-size: 52px; block-size: 32px; cursor: pointer; }
.bc-switch__track::before { content: ""; position: absolute; inset-block-start: 50%; inset-inline-start: 6px; inline-size: 16px; block-size: 16px; translate: 0 -50%; transition: inset-inline-start var(--motion-duration-short) var(--motion-easing-standard), inline-size var(--motion-duration-short) var(--motion-easing-standard), block-size var(--motion-duration-short) var(--motion-easing-standard); }
.bc-switch__track:checked::before { inset-inline-start: 24px; inline-size: 22px; block-size: 22px; }`,
  slider: `.bc-slider { display: grid; grid-template-columns: 1fr auto; align-items: center; }
.bc-slider__input { grid-column: 1 / -1; appearance: none; inline-size: 100%; margin: 0; block-size: 44px; background: none; cursor: pointer; }
.bc-slider__input::-webkit-slider-runnable-track { block-size: 6px; background: linear-gradient(to right, var(--comp-slider-fill-background) var(--value, 50%), var(--comp-slider-track-background) 0); }
.bc-slider__input::-moz-range-track { block-size: 6px; }
.bc-slider__input::-moz-range-progress { block-size: 6px; border-radius: 9999px; }
.bc-slider__input::-webkit-slider-thumb { appearance: none; border: 0; margin-block-start: -5px; }
.bc-slider__input::-moz-range-thumb { border: 0; }`,
  chip: `.bc-chip { display: inline-flex; align-items: center; cursor: pointer; }`,
  tabs: `.bc-tabs__tablist { display: flex; border-width: 0 0 1px; }
.bc-tabs__tab { position: relative; border: 0; cursor: pointer; }
.bc-tabs__tab[aria-selected="true"]::after { content: ""; position: absolute; inset: auto var(--comp-tabs-tab-padding-inline) 0; block-size: 3px; border-radius: 3px 3px 0 0; }`,
  card: `.bc-card { display: flex; flex-direction: column; box-sizing: border-box; min-inline-size: 0; }
.bc-card__title, .bc-card__body { margin: 0; }`,
  "list-item": `.bc-list { list-style: none; margin: 0; padding: 0; }
.bc-list-item { display: flex; align-items: center; box-sizing: border-box; inline-size: 100%; border: 0; text-align: start; text-decoration: none; cursor: pointer; }
.bc-list-item__leading { display: inline-grid; place-items: center; flex: none; }
.bc-list-item__text { display: grid; flex: 1; min-inline-size: 0; }
.bc-list-item[aria-current="true"] { background-image: linear-gradient(color-mix(in srgb, currentColor calc(var(--state-pressed) * 100%), transparent) 0 0); }`,
  dialog: `.bc-dialog { display: flex; flex-direction: column; position: relative; inset: auto; max-inline-size: 28rem; margin: 0; border: 0; }
.bc-dialog:not([open]) { display: none; }
.bc-dialog__title, .bc-dialog__body { margin: 0; }
.bc-dialog__actions { display: flex; justify-content: flex-end; }
.bc-dialog__backdrop { display: grid; place-items: center; padding: 32px; border-radius: 12px; }`,
  alert: `.bc-alert { display: grid; }
.bc-alert__title, .bc-alert__body { margin: 0; }`,
  progress: `.bc-progress { display: grid; }
.bc-progress__track { appearance: none; inline-size: 100%; border: 0; overflow: hidden; }
.bc-progress__track::-webkit-progress-bar { border-radius: inherit; }
.bc-progress__track::-webkit-progress-value { border-radius: inherit; }`,
};

// The interaction states: a state layer of the content colour for hover and pressed, the focus ring, and the
// disabled opacity. `.is-hover`, `.is-pressed` and `.is-focus` show a state on a static page.
// A component whose root holds one control dims whole, label and all, when the control is disabled.
const HOLDS_ONE = new Set(["text-field", "select", "checkbox", "radio", "switch", "slider"]);
const layer = (role: string) => `background-image: linear-gradient(color-mix(in srgb, currentColor calc(${ref(role)} * 100%), transparent) 0 0)`;
const interaction = (component: string, focusable: string) => {
  const layered = component === "slider" ? "" : `${focusable}:hover:not(:disabled), ${focusable}.is-hover { ${layer("state.hover")}; }
${focusable}:active:not(:disabled), ${focusable}.is-pressed { ${layer("state.pressed")}; }
`;
  return `${focusable} { transition: background-color var(--motion-duration-short) var(--motion-easing-standard); }
${layered}${focusable}:focus-visible, ${focusable}.is-focus { outline: 2px solid var(--color-focus); outline-offset: 2px; }
${HOLDS_ONE.has(component) ? `.bc-${component}:has(:disabled), ` : ""}${focusable}:is(:disabled, [aria-disabled="true"]) { opacity: var(--state-disabled); cursor: not-allowed; }`;
};

/** The renderer's stylesheet for a spec: the component tokens, their parts, each component's structure and the states. */
export const componentCss = (spec: Spec = SPEC): string => {
  const tokens = componentTokens(spec);
  const value = ({ role }: ComponentToken) => (role === TRANSPARENT ? "transparent" : ref(role));
  const variables = `:root {\n${tokens.map((token) => `  ${kebab(token.path)}: ${value(token)};`).join("\n")}\n}`;
  const rules = tokens.flatMap((token) => selectors(token).map((selector) => `${selector} { ${DECLARE[token.property]!(`var(${kebab(token.path)})`)}; }`));
  const structure = Object.keys(spec.components).map((name) => STRUCTURE[name]).filter(Boolean);
  const states = Object.entries(spec.components).filter(([, each]) => each.interactive).map(([name]) => interaction(name, FOCUSABLE[name]!));
  return `${[variables, rules.join("\n"), structure.join("\n"), states.join("\n")].join("\n\n")}\n`;
};

// The HTML: each component drawn with real elements and labels. A render takes the node's content and the state
// the gallery shows: one of the interaction states, or the component's own.
type Content = Record<string, any> & { variant?: string; show?: string };
let serial = 0;
const id = (stem: string) => `bc-${stem}-${++serial}`;
const showing = (content: Content) => (content.show && content.show !== "disabled" ? ` is-${content.show}` : "");
const disabled = (content: Content) => (content.show === "disabled" || content.disabled ? " disabled" : "");
const root = (name: string, content: Content, extra = "") => `bc-${name}${content.variant ? ` bc-${name}--${content.variant}` : ""}${extra}`;

const ICONS: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
  delete: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};
const icon = (name: string, className: string) =>
  `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] ?? ICONS.close}</svg>`;

const RENDER: Record<string, (content: Content) => string> = {
  button: (content) => `<button type="button" class="${root("button", content, showing(content))}"${disabled(content)}>${esc(content.label)}</button>`,
  "icon-button": (content) => `<button type="button" class="${root("icon-button", content, showing(content))}" aria-label="${esc(content.label)}"${disabled(content)}>${icon(content.icon, "bc-icon-button__icon")}</button>`,
  "text-field": (content) => {
    const at = id("field");
    const invalid = content.invalid || content.show === "invalid";
    const error = invalid ? (content.error ?? "Enter a full address.") : "";
    const described = [content.description && `${at}-description`, error && `${at}-error`].filter(Boolean).join(" ");
    return `<div class="${root("text-field", content)}"><label class="bc-text-field__label" for="${at}">${esc(content.label)}</label>`
      + `<input class="bc-text-field__input${showing(content)}" id="${at}" type="${esc(content.type ?? "text")}"${content.value ? ` value="${esc(content.value)}"` : ""}${content.placeholder ? ` placeholder="${esc(content.placeholder)}"` : ""}${invalid ? ' aria-invalid="true"' : ""}${described ? ` aria-describedby="${described}"` : ""}${disabled(content)}>`
      + `${content.description ? `<span class="bc-text-field__description" id="${at}-description">${esc(content.description)}</span>` : ""}`
      + `${error ? `<span class="bc-text-field__error" id="${at}-error">${esc(error)}</span>` : ""}</div>`;
  },
  select: (content) => {
    const at = id("select");
    return `<div class="${root("select", content)}"><label class="bc-select__label" for="${at}">${esc(content.label)}</label>`
      + `<select class="bc-select__button${showing(content)}" id="${at}"${disabled(content)}>${(content.options as string[]).map((option) => `<option>${esc(option)}</option>`).join("")}</select>`
      + `<span class="bc-select__picker-icon" aria-hidden="true">▾</span></div>`;
  },
  checkbox: (content) => `<label class="${root("checkbox", content)}"><input type="checkbox" class="bc-checkbox__indicator${showing(content)}"${content.checked || content.show === "checked" ? " checked" : ""}${disabled(content)}><span class="bc-checkbox__label">${esc(content.label)}</span></label>`,
  radio: (content) => `<label class="${root("radio", content)}"><input type="radio" class="bc-radio__indicator${showing(content)}" name="${esc(content.name ?? id("radio"))}"${content.checked || content.show === "checked" ? " checked" : ""}${disabled(content)}><span class="bc-radio__label">${esc(content.label)}</span></label>`,
  switch: (content) => `<label class="${root("switch", content)}"><input type="checkbox" role="switch" class="bc-switch__track${showing(content)}"${content.checked || content.show === "checked" ? " checked" : ""}${disabled(content)}><span class="bc-switch__label">${esc(content.label)}</span></label>`,
  slider: (content) => {
    const at = id("slider");
    return `<div class="${root("slider", content)}"><label class="bc-slider__label" for="${at}">${esc(content.label)}</label><output class="bc-slider__value" for="${at}">${esc(content.value)}</output>`
      + `<input type="range" class="bc-slider__input${showing(content)}" id="${at}" min="0" max="100" value="${esc(content.value)}" style="--value: ${Number(content.value)}%"${disabled(content)}></div>`;
  },
  chip: (content) => `<button type="button" class="${root("chip", content, showing(content))}" aria-pressed="${content.selected || content.show === "selected" ? "true" : "false"}"${disabled(content)}>${esc(content.label)}</button>`,
  tabs: (content) => {
    const at = id("tabs");
    const tabs = content.tabs as string[];
    // The gallery shows a state on the second tab, and `selected` moves the selection to it.
    const current = content.show === "selected" ? 1 : 0;
    return `<div class="${root("tabs", content)}"><div class="bc-tabs__tablist" role="tablist">${tabs.map((tab, index) =>
      `<button type="button" role="tab" class="bc-tabs__tab${index === 1 && !current ? showing(content) : ""}" id="${at}-${index}" aria-controls="${at}-panel" aria-selected="${index === current}" tabindex="${index === current ? 0 : -1}"${index === 1 && !current ? disabled(content) : ""}>${esc(tab)}</button>`).join("")}</div>`
      + `<div class="bc-tabs__tabpanel" role="tabpanel" id="${at}-panel" aria-labelledby="${at}-${current}" tabindex="0">${esc(content.panel)}</div></div>`;
  },
  card: (content) => `<article class="${root("card", content)}"><h3 class="bc-card__title">${esc(content.title)}</h3><p class="bc-card__body">${esc(content.body)}</p>`
    + `${(content.children ?? []).map(node).join("")}</article>`,
  "list-item": (content) => `<a${disabled(content) ? ' aria-disabled="true"' : ' href="#"'} class="${root("list-item", content, showing(content))}"${content.current ? ' aria-current="true"' : ""}>`
    + `<span class="bc-list-item__leading" aria-hidden="true">${esc(content.leading)}</span><span class="bc-list-item__text"><span class="bc-list-item__headline">${esc(content.headline)}</span>`
    + `<span class="bc-list-item__supporting">${esc(content.supporting)}</span></span><span class="bc-list-item__trailing">${esc(content.trailing)}</span></a>`,
  dialog: (content) => {
    const at = id("dialog");
    const [cancel, confirm] = content.actions as string[];
    return `<div class="bc-dialog__backdrop"><dialog open class="${root("dialog", content)}" aria-labelledby="${at}-title" aria-describedby="${at}-body"><h2 class="bc-dialog__title" id="${at}-title">${esc(content.title)}</h2>`
      + `<p class="bc-dialog__body" id="${at}-body">${esc(content.body)}</p><div class="bc-dialog__actions">${RENDER.button!({ variant: "text", label: cancel })}${RENDER.button!({ label: confirm })}</div></dialog></div>`;
  },
  alert: (content) => `<div class="${root("alert", content)}" role="${content.variant === "danger" ? "alert" : "status"}"><p class="bc-alert__title">${esc(content.title)}</p><p class="bc-alert__body">${esc(content.body)}</p></div>`,
  progress: (content) => {
    const at = id("progress");
    return `<div class="${root("progress", content)}"><label class="bc-progress__label" for="${at}">${esc(content.label)}</label><progress class="bc-progress__track" id="${at}" max="100" value="${esc(content.value)}">${esc(content.value)}%</progress></div>`;
  },
};

const LAYOUT: Record<string, string> = { stack: "bc-stack", row: "bc-row", grid: "bc-grid", split: "bc-split", center: "bc-center" };
const node = (each: ScreenNode): string => {
  if ("component" in each) {
    const render = RENDER[each.component];
    if (!render) throw new Error(`web: no renderer for the component ${each.component}`);
    return render(each as Content);
  }
  if ("group" in each) return `<fieldset class="bc-group"><legend>${esc(each.group)}</legend>${each.children.map(node).join("")}</fieldset>`;
  if ("list" in each) return `<ul class="bc-list">${each.list.map((item) => `<li>${node(item)}</li>`).join("")}</ul>`;
  const [kind] = Object.keys(each);
  return `<div class="${LAYOUT[kind!]}">${children(each).map(node).join("")}</div>`;
};

/** One component as HTML, from its content, a variant and the state to show. */
export const renderComponent = (name: string, content: Record<string, unknown>, show?: string): string =>
  node({ component: name, ...content, ...(show && { show }) } as ScreenNode);
/** One screen's layout as HTML. */
export const renderScreen = (layout: ScreenNode): string => node(layout);

// The gallery: each component by default, in each variant, in each of its own states and each interaction state.
const gallery = (spec: Spec) => Object.entries(spec.components).map(([name, component]) => {
  const cases: [string, string][] = [["default", renderComponent(name, component.example)]];
  for (const variant of Object.keys(component.variants ?? {})) cases.push([variant, renderComponent(name, { ...component.example, variant })]);
  for (const state of Object.keys(component.when ?? {})) cases.push([state, renderComponent(name, component.example, state)]);
  if (component.interactive) for (const state of INTERACTION) cases.push([state, renderComponent(name, component.example, state)]);
  return `<section class="bc-specimen" id="component-${name}" data-component="${name}"><h2>${esc(name)}</h2><p>${esc(component.job)}</p>`
    + `<div class="bc-cases">${cases.map(([label, html]) => `<figure class="bc-case" data-case="${esc(label)}">${html}<figcaption>${esc(label)}</figcaption></figure>`).join("")}</div></section>`;
}).join("\n");

// The page's own frame, outside the spec: a column, the gallery's cases and the screens' layouts.
const FRAME = `body { margin: 0; background: var(--color-surface-default); color: var(--color-text-default); font: var(--type-body); }
main { display: grid; gap: var(--space-2xl); max-inline-size: 72rem; margin: 0 auto; padding: var(--space-xl) var(--space-md); }
h1 { font: var(--type-display); margin: 0; } h2 { font: var(--type-title); margin: 0; }
.bc-specimen, .bc-screen { display: grid; gap: var(--space-md); }
.bc-specimen > p, .bc-screen > p { margin: 0; color: var(--color-text-muted); }
.bc-cases { display: grid; grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr)); gap: var(--space-md); }
.bc-case { display: grid; gap: var(--space-xs); align-content: start; justify-items: start; margin: 0; }
.bc-case > div, .bc-case > article { justify-self: stretch; }
.bc-case figcaption { font: var(--type-caption); color: var(--color-text-muted); }
.bc-stage { padding: var(--space-lg); border: 1px solid var(--color-border-default); border-radius: var(--corner-container); background: var(--color-surface-sunken); }
.bc-stack { display: grid; gap: var(--space-md); }
.bc-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-xs); }
.bc-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr)); gap: var(--space-md); }
.bc-split { display: grid; grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr)); gap: var(--space-lg); align-items: start; }
.bc-center { display: grid; justify-items: center; } .bc-center > * { inline-size: min(100%, 26rem); }
.bc-group { display: grid; border: 0; margin: 0; padding: 0; } .bc-group legend { font: var(--type-label); padding: 0; }`;

/** The static page: the gallery and the screens, on the theme's variables and the renderer's stylesheet. */
export const page = ({ name, variables, spec = SPEC }: { name: string; variables: string; spec?: Spec }): string => {
  serial = 0;
  const screens = Object.entries(spec.screens).map(([screen, { job, layout }]) =>
    `<section class="bc-screen" id="screen-${screen}" data-screen="${screen}"><h2>${esc(screen)}</h2><p>${esc(job)}</p><div class="bc-stage">${renderScreen(layout)}</div></section>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} components</title>
<style>
${variables}
${componentCss(spec)}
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
};

const options = {
  path: { type: "string", description: "The folder the web renderer's files go in, from the project root.", default: "ports/web" },
} as const;

// The page inlines the css output's stylesheet, so it opens from disk with nothing beside it.
const write = async ({ theme: { name }, options, output }: OutputContext<{ path: string }>): Promise<OutputFile[]> => {
  const variables = (await output("css")).map((file) => file.content).join("\n");
  return [
    { path: join(options.path, "components.css"), content: componentCss() },
    { path: join(options.path, "index.html"), content: page({ name, variables }) },
  ];
};

/** The web addon: `addons: [web]` in breacan.config.ts. */
export default defineAddon({ name: "web", parts: [defineOutput({ name: "web", options, write })] });
