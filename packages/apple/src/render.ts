// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The apple renderer: it draws the component spec (breacan/components) as iOS controls, in HTML and CSS that imitate
// SwiftUI's, for studio and the static page. It copies the shape of the web renderer (breacan/web): read the spec, map
// each part to the platform's own control, draw with real elements. The component x platform table in the spec says
// what Apple has. A `published` row draws Apple's control, a `derived` one Apple's nearest control, and a `kept` or
// `none` one draws the spec's own design. Each component's section carries its coverage row as data (`source`).
//
// The stylesheet reads the core roles as CSS variables (`--color-surface-default`, `--type-body`, `--corner-control`),
// so it follows the theme, the mode and the dial. It reads no component tokens: Apple's controls take their look from
// the roles, and `[platform.apple.components]` is not wired yet (docs/build.md, Limits).
import type { AnatomyTable } from "breacan";
import { axes, children, combos, instanceMarks, INTERACTION, propProblems, SPEC, tabStates, type ComponentSpec, type ScreenNode } from "breacan/components";
import { anatomySelector, cssFont } from "breacan/css";

type Content = Record<string, any> & { show?: string; group?: { name: string; value?: string } };

const esc = (value: unknown) => String(value).replace(/[&<>"]/g, (char) => `&${({ "&": "amp", "<": "lt", ">": "gt", '"': "quot" })[char]};`);
let serial = 0;
const id = (stem: string) => `ios-${stem}-${++serial}`;
const showing = (content: Content) => (["hover", "pressed", "focus"].includes(content.show ?? "") ? ` is-${content.show}` : "");
const disabled = (content: Content) => (content.disabled ? " disabled" : "");
const checked = (content: Content) => (content.selected ? " checked" : "");

/** The coverage of a component on Apple, from the spec's table: how the renderer draws it. */
export const coverage = (name: string) => SPEC.components[name]!.platforms.apple;
// An instance's root marks: its coverage row, and the contract's component, variant and state.
const root = (name: string, content: Content, states?: string[]) => `data-apple="${coverage(name).status}"${instanceMarks(name, content, states)}`;
const classes = (name: string, content: Content, extra = "") => {
  const component = SPEC.components[name]!;
  const combo = Object.fromEntries(axes(component).map((axis) => [axis.name, (content[axis.name] as string | undefined) ?? axis.values[0]!]));
  return `ios-${name}${axes(component).map((axis) => ` ios-${name}--${combo[axis.name]}`).join("")}${extra}`;
};

// Plain strokes in the shape of the symbols a control uses. SF Symbols is Apple's licensed set and cannot ship in a page.
const GLYPHS: Record<string, string> = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>',
  archive: '<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10h14V9M10 13h4"/>',
  delete: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  updown: '<path d="m8 9 4-4 4 4M8 15l4 4 4-4"/>',
};
const glyph = (name: string) => `<svg class="ios-glyph" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${GLYPHS[name]}</svg>`;

// The anatomy of each component in the markup below. The controls are iOS's, not the spec's anatomy, so a part is its
// nearest element: the segmented control's raised segment is the tabs' active indicator, and the radio row's
// checkmark is its indicator. A pseudo-element's host is the element before its `::`.
const ANATOMY: Record<string, Record<string, string[]>> = {
  button: { root: [".ios-button"] },
  "icon-button": { root: [".ios-icon-button"] },
  "text-field": {
    root: [".ios-text-field"], label: [".ios-text-field > label"], input: [".ios-text-field__input"],
    placeholder: [".ios-text-field__input::placeholder"], supporting: [".ios-text-field__supporting"], error: [".ios-text-field__error"],
  },
  select: {
    root: [".ios-select"], label: [".ios-select > label"], field: [".ios-select__field"], "picker-icon": [".ios-select__control > .ios-glyph"],
    picker: [".ios-select__field::picker(select)"], option: [".ios-select__field option"],
  },
  checkbox: { root: [".ios-checkbox"], control: [".ios-checkbox input"], indicator: [".ios-checkbox input::after"] },
  radio: { root: [".ios-radio"], control: [".ios-radio input"], indicator: [".ios-radio::after"] },
  switch: { root: [".ios-switch"], track: [".ios-switch input"], thumb: [".ios-switch input::after"] },
  slider: {
    root: [".ios-slider"], label: [".ios-slider > label"], value: [".ios-slider > output"],
    track: [".ios-slider__input::-webkit-slider-runnable-track", ".ios-slider__input::-moz-range-track"],
    // Chromium paints the fill in the track's gradient, with no pseudo-element of its own, so it is found on the input.
    fill: [".ios-slider__input::-moz-range-progress", ".ios-slider__input"],
    thumb: [".ios-slider__input::-webkit-slider-thumb", ".ios-slider__input::-moz-range-thumb"],
  },
  chip: { root: [".ios-chip"] },
  tabs: { tablist: [".ios-tabs__list"], tab: [".ios-tabs__tab"], "active-indicator": [".ios-tabs__tab[data-selected]"], tabpanel: [".ios-tabs__panel"] },
  card: { root: [".ios-card"], headline: [".ios-card > h3"], supporting: [".ios-card > p"] },
  "list-item": {
    root: [".ios-list-item"], leading: [".ios-list-item__leading"], headline: [".ios-list-item__headline"],
    supporting: [".ios-list-item__supporting"], trailing: [".ios-list-item__trailing"],
  },
  dialog: {
    root: [".ios-dialog"], backdrop: [".ios-scrim"], headline: [".ios-dialog__body > h2"],
    supporting: [".ios-dialog__body > p"], actions: [".ios-dialog__actions"],
  },
  banner: { root: [".ios-banner"], headline: [".ios-banner__headline"], supporting: [".ios-banner__supporting"] },
  progress: {
    root: [".ios-progress"], label: [".ios-progress > label"], track: [".ios-progress progress", ".ios-progress progress::-webkit-progress-bar"],
    fill: [".ios-progress progress::-webkit-progress-value", ".ios-progress progress::-moz-progress-bar"],
  },
};

/** The page's anatomy table. A component or part of the spec that the table lacks fails, naming it. */
export const anatomyTable = (): AnatomyTable => Object.fromEntries(Object.entries(SPEC.components).map(([name, component]) => [name, Object.fromEntries(Object.keys(component.parts).map((part) => {
  const selectors = ANATOMY[name]?.[part];
  if (!selectors) throw new Error(`apple: the anatomy table has no selector for ${name}'s ${part}`);
  return [part, selectors.map(anatomySelector)];
}))]));

const RENDER: Record<string, (content: Content) => string> = {
  button: (content) => `<button type="button" ${root("button", content)} class="${classes("button", content, showing(content))}"${disabled(content)}>${esc(content.label)}</button>`,
  "icon-button": (content) => `<button type="button" ${root("icon-button", content)} class="${classes("icon-button", content, showing(content))}" aria-label="${esc(content.label)}"${disabled(content)}>${glyph(content.icon)}</button>`,
  "text-field": (content) => {
    const at = id("field");
    const error = content.invalid && content.error ? content.error : "";
    const described = [content.supporting && `${at}-supporting`, error && `${at}-error`].filter(Boolean).join(" ");
    return `<div ${root("text-field", content)} class="${classes("text-field", content)}"><label for="${at}">${esc(content.label)}</label>`
      + `<input class="ios-text-field__input${showing(content)}" id="${at}" type="${esc(content.kind ?? "text")}"${content.value ? ` value="${esc(content.value)}"` : ""}${content.placeholder ? ` placeholder="${esc(content.placeholder)}"` : ""}${content.invalid ? ' aria-invalid="true"' : ""}${described ? ` aria-describedby="${described}"` : ""}${disabled(content)}>`
      + `${content.supporting ? `<span class="ios-text-field__supporting" id="${at}-supporting">${esc(content.supporting)}</span>` : ""}`
      + `${error ? `<span class="ios-text-field__error" id="${at}-error">${esc(error)}</span>` : ""}</div>`;
  },
  select: (content) => {
    const at = id("select");
    return `<div ${root("select", content)} class="${classes("select", content)}"><label for="${at}">${esc(content.label)}</label><span class="ios-select__control">`
      + `<select class="ios-select__field${showing(content)}" id="${at}"${disabled(content)}>${(content.options as string[]).map((option) => `<option${option === content.value ? " selected" : ""}>${esc(option)}</option>`).join("")}</select>${glyph("updown")}</span></div>`;
  },
  checkbox: (content) => `<label ${root("checkbox", content)} class="${classes("checkbox", content)}"><input type="checkbox" class="${showing(content).trim()}"${checked(content)}${disabled(content)}><span>${esc(content.label)}</span></label>`,
  radio: (content) => {
    const selected = content.group ? content.group.value === content.value : content.selected;
    return `<label ${root("radio", { ...content, selected })} class="${classes("radio", content)}"><span>${esc(content.label)}</span><input type="radio" class="${showing(content).trim()}" name="${esc(content.group?.name ?? id("radio"))}"${content.value ? ` value="${esc(content.value)}"` : ""}${selected ? " checked" : ""}${disabled(content)}></label>`;
  },
  switch: (content) => `<label ${root("switch", content)} class="${classes("switch", content)}"><span>${esc(content.label)}</span><input type="checkbox" role="switch" class="${showing(content).trim()}"${checked(content)}${disabled(content)}></label>`,
  slider: (content) => {
    const at = id("slider");
    return `<div ${root("slider", content)} class="${classes("slider", content)}"><label for="${at}">${esc(content.label)}</label><output for="${at}">${esc(content.value)}</output>`
      + `<input type="range" class="ios-slider__input${showing(content)}" id="${at}" min="0" max="100" value="${esc(content.value)}" style="--value: ${Number(content.value)}%"${disabled(content)}></div>`;
  },
  chip: (content) => `<button type="button" ${root("chip", content)} class="${classes("chip", content, showing(content))}" ${content.selected ? "data-selected " : ""}${disabled(content).trim()}>${esc(content.label)}</button>`,
  tabs: (content) => {
    const tabs = content.tabs as string[];
    // The gallery shows a state on the second tab, and `selected` moves the selection to it.
    const current = content.show === "selected" ? 1 : Math.max(0, tabs.indexOf(content.value));
    const marked = (index: number) => index === 1 && current !== 1;
    // A static specimen of a segmented control: no tab roles and no tabindex, since the full WAI-ARIA tabs keyboard pattern is not built.
    return `<div ${root("tabs", content, [])} class="${classes("tabs", content)}"><div class="ios-tabs__list">${tabs.map((tab, index) =>
      `<span class="ios-tabs__tab${marked(index) ? showing(content) : ""}"${index === current ? " data-selected" : ""} data-state="${tabStates(index === current, marked(index), content)}"${marked(index) && content.disabled ? " data-disabled" : ""}>${esc(tab)}</span>`).join("")}</div>`
      + `<div class="ios-tabs__panel">${esc(content.panel)}</div></div>`;
  },
  card: (content) => `<article ${root("card", content)} class="${classes("card", content)}"><h3>${esc(content.headline)}</h3>${content.supporting ? `<p>${esc(content.supporting)}</p>` : ""}${((content.children ?? []) as ScreenNode[]).map(node).join("")}</article>`,
  "list-item": (content) => `<div ${root("list-item", content)}${content.disabled ? ' aria-disabled="true"' : ""} class="${classes("list-item", content, showing(content))}"${content.selected ? " data-selected" : ""}>`
    + `${content.leading ? `<span class="ios-list-item__leading" aria-hidden="true">${esc(content.leading)}</span>` : ""}<span class="ios-list-item__text"><span class="ios-list-item__headline">${esc(content.headline)}</span>`
    + `${content.supporting ? `<span class="ios-list-item__supporting">${esc(content.supporting)}</span>` : ""}</span>${content.trailing ? `<span class="ios-list-item__trailing">${esc(content.trailing)}</span>` : ""}</div>`,
  dialog: (content) => {
    const at = id("dialog");
    const actions = (content.actions as { label: string; role: string }[]).map(({ label, role }) => `<button type="button" class="ios-dialog__action ios-dialog__action--${role}">${esc(label)}</button>`).join("");
    return `<dialog open ${root("dialog", content)} class="${classes("dialog", content)}" aria-labelledby="${at}-headline"${content.supporting ? ` aria-describedby="${at}-supporting"` : ""}><div class="ios-dialog__body"><h2 id="${at}-headline">${esc(content.headline)}</h2>`
      + `${content.supporting ? `<p id="${at}-supporting">${esc(content.supporting)}</p>` : ""}</div><div class="ios-dialog__actions">${actions}</div></dialog>`;
  },
  banner: (content) => `<div ${root("banner", content)} class="${classes("banner", content)}" role="${content.tone === "danger" ? "alert" : "status"}"><p class="ios-banner__headline">${esc(content.headline)}</p>${content.supporting ? `<p class="ios-banner__supporting">${esc(content.supporting)}</p>` : ""}</div>`,
  progress: (content) => {
    const at = id("progress");
    return `<div ${root("progress", content)} class="${classes("progress", content)}"><label for="${at}">${esc(content.label)}</label><progress id="${at}" max="100" value="${esc(content.value)}">${esc(content.value)}%</progress></div>`;
  },
};

const LAYOUT: Record<string, string> = { stack: "ios-l-stack", row: "ios-l-row", grid: "ios-l-grid", split: "ios-l-split", center: "ios-l-center" };
const node = (each: ScreenNode): string => {
  if ("component" in each) {
    const render = RENDER[each.component];
    if (!render) throw new Error(`apple: no renderer for the component ${each.component}`);
    return render(each as Content);
  }
  if ("radio-group" in each) {
    const group = { name: id("group"), value: each.value };
    return `<fieldset class="ios-radio-group"><legend>${esc(each["radio-group"])}</legend>${each.children.map((child) => node({ ...child, group } as ScreenNode)).join("")}</fieldset>`;
  }
  if ("list" in each) return `<ul class="ios-list">${each.list.map((item) => `<li>${node(item)}</li>`).join("")}</ul>`;
  const [kind] = Object.keys(each);
  return `<div class="${LAYOUT[kind!]}">${children(each).map(node).join("")}</div>`;
};
const scrim = (html: string) => `<div class="ios-scrim">${html}</div>`;

/** One component as HTML, from its props and the state to show. */
export const renderComponent = (name: string, content: Record<string, unknown>, show?: string): string => {
  const component = SPEC.components[name];
  const wrong = propProblems(name, content);
  if (!component || wrong.length) throw new Error(`apple: ${wrong.join("; ")}`);
  const prop = Object.entries(component.props).find(([, each]) => each.state !== undefined && each.state === show)?.[0];
  return node({ component: name, ...content, ...(show && { show }), ...(prop && { [prop]: true }) } as ScreenNode);
};
/** One screen as HTML: its layout, and its overlay over a scrim. */
export const renderScreen = ({ layout, overlay }: { layout: ScreenNode; overlay?: ScreenNode }): string =>
  `<div class="ios-stage${overlay ? " ios-stage--overlaid" : ""}">${node(layout)}${overlay ? `<div class="ios-overlay">${scrim(node(overlay))}</div>` : ""}</div>`;

/** A component's source as data on its section, for studio's source badge: `data-source` (published, derived, kept or
 * none, from the spec's Apple row) and `data-source-name`, Apple's control when it has one. */
export const source = (name: string) => {
  const { status, name: native } = coverage(name) as { status: string; name?: string };
  return ` data-source="${status}"${native ? ` data-source-name="${esc(native)}"` : ""}`;
};

// The gallery: each component by default, in each other combination of its axes, in each of its own states and in
// each interaction state.
const gallery = () => Object.entries(SPEC.components).map(([name, component]: [string, ComponentSpec]) => {
  const draw = (html: string) => (name === "dialog" ? scrim(html) : html);
  const cases: [string, string][] = [["default", draw(renderComponent(name, component.example))]];
  for (const combo of combos(component).slice(1)) {
    const label = axes(component).filter((axis) => combo[axis.name] !== axis.values[0]).map((axis) => combo[axis.name]).join(" ");
    cases.push([label, draw(renderComponent(name, { ...component.example, ...combo }))]);
  }
  for (const state of Object.keys(component.states ?? {})) cases.push([state, draw(renderComponent(name, component.example, state))]);
  if (component.interactive) for (const state of INTERACTION) cases.push([state, draw(renderComponent(name, component.example, state))]);
  return `<section class="ios-specimen" id="component-${name}" data-component="${name}"${source(name)}><h2>${esc(name)}</h2>`
    + `<div class="ios-cases">${cases.map(([label, html]) => `<figure class="ios-case" data-case="${esc(label)}">${html}<figcaption>${esc(label)}</figcaption></figure>`).join("")}</div></section>`;
}).join("\n");

// Each rule below is a part of an iOS control: sizes follow the platform's own (a 44 pt row, a 51 by 31 switch) and are
// our imitation, since Apple publishes the 44 pt default control size and no other control geometry. Colours, type, corners and
// spacing are the core roles, so a theme and the dial reach every control.
export const CSS = `.ios-l-stack { display: grid; gap: var(--space-md); }
.ios-l-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-xs); }
.ios-l-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(16rem, 1fr)); gap: var(--space-md); }
.ios-l-split { display: grid; grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr)); gap: var(--space-lg); align-items: start; }
.ios-l-center { display: grid; justify-items: center; } .ios-l-center > * { inline-size: min(100%, 26rem); }
.ios-glyph { inline-size: 22px; block-size: 22px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }

/* Buttons: a bordered or plain SwiftUI Button. */
.ios-button, .ios-icon-button, .ios-chip, .ios-dialog__action { font: inherit; cursor: pointer; border: 0; }
.ios-button { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-xs); min-block-size: var(--size-touch); padding-inline: var(--space-md); border-radius: var(--corner-control); ${cssFont("type.label")}; background-color: var(--color-accent-default); color: var(--color-on-accent-default); }
.ios-button--tonal { background-color: var(--color-accent-muted); color: var(--color-on-accent-muted); }
.ios-button--outlined { background-color: transparent; color: var(--color-text-accent); box-shadow: inset 0 0 0 1px var(--color-border-strong); }
.ios-button--text { background-color: transparent; color: var(--color-text-accent); padding-inline: var(--space-xs); }
.ios-button--danger.ios-button--filled { background-color: var(--color-status-danger-default); color: var(--color-on-status-danger-default); }
.ios-button--danger.ios-button--tonal { background-color: var(--color-status-danger-muted); color: var(--color-on-status-danger-muted); }
.ios-button--danger.ios-button--outlined { color: var(--color-text-danger); box-shadow: inset 0 0 0 1px var(--color-status-danger-default); }
.ios-button--danger.ios-button--text { color: var(--color-text-danger); }
.ios-icon-button { display: inline-grid; place-items: center; inline-size: var(--size-touch); block-size: var(--size-touch); border-radius: var(--corner-full); background-color: transparent; color: var(--color-text-accent); }
.ios-icon-button--filled { background-color: var(--color-accent-default); color: var(--color-on-accent-default); }

/* Text field: a rounded field in a form row. */
.ios-text-field, .ios-select, .ios-slider, .ios-progress { display: grid; gap: var(--space-2xs); color: var(--color-text-default); ${cssFont("type.body")}; }
.ios-text-field > label, .ios-slider > label, .ios-progress > label { ${cssFont("type.label")}; }
.ios-text-field__input { box-sizing: border-box; min-block-size: var(--size-touch); padding-inline: var(--space-sm); border: 0; border-radius: var(--corner-control); background: var(--color-fill-default); color: var(--color-text-default); ${cssFont("type.body")}; }
.ios-text-field__input::placeholder { color: var(--color-text-subtle); }
.ios-text-field__input[aria-invalid="true"] { box-shadow: inset 0 0 0 1px var(--color-status-danger-default); }
.ios-text-field__supporting { color: var(--color-text-muted); ${cssFont("type.caption")}; }
.ios-text-field__error { color: var(--color-text-danger); ${cssFont("type.caption")}; }

/* Select: a Picker in menu style, a form row with the choice in the tint and the up-down chevrons. */
.ios-select { grid-template-columns: 1fr auto; align-items: center; min-block-size: var(--size-touch); padding-inline: var(--space-md); border-radius: var(--corner-control); background: var(--color-surface-raised); }
.ios-select__control { display: inline-flex; align-items: center; gap: var(--space-2xs); color: var(--color-text-accent); }
.ios-select__field { appearance: none; border: 0; background: transparent; color: var(--color-text-accent); ${cssFont("type.body")}; text-align: end; cursor: pointer; }

/* Checkbox and radio: iOS has neither, so the checkbox is a selection circle and the radio a list row with a checkmark. */
.ios-checkbox, .ios-radio, .ios-switch { display: flex; align-items: center; min-block-size: var(--size-touch); color: var(--color-text-default); ${cssFont("type.body")}; }
.ios-checkbox { gap: var(--space-xs); }
.ios-checkbox input { appearance: none; display: grid; place-content: center; box-sizing: border-box; inline-size: 22px; block-size: 22px; margin: 0; border: 1.5px solid var(--color-border-strong); border-radius: var(--corner-full); background: transparent; }
.ios-checkbox input:checked { background: var(--color-accent-default); border-color: var(--color-accent-default); }
.ios-checkbox input:checked::after { content: ""; inline-size: 5px; block-size: 10px; border: solid var(--color-on-accent-default); border-width: 0 2px 2px 0; transform: rotate(45deg) translate(-1px, -1px); }
.ios-radio-group { display: grid; gap: 1px; margin: 0; padding: 0; border: 0; }
.ios-radio-group legend { padding: 0 0 var(--space-2xs); color: var(--color-text-muted); ${cssFont("type.caption")}; }
.ios-radio { position: relative; justify-content: space-between; padding-inline: var(--space-md); border-radius: var(--corner-control); background: var(--color-surface-raised); }
.ios-radio input { position: absolute; inset: 0; margin: 0; opacity: 0; cursor: pointer; }
.ios-radio::after { content: ""; inline-size: 6px; block-size: 12px; border: solid var(--color-text-accent); border-width: 0 2px 2px 0; transform: rotate(45deg) translate(-2px, -2px); opacity: 0; }
.ios-radio:has(input:checked)::after { opacity: 1; }

/* Switch: a Toggle in switch style, 51 by 31, the thumb white on every iOS switch. */
.ios-switch { justify-content: space-between; gap: var(--space-sm); }
.ios-switch input { appearance: none; position: relative; flex: none; inline-size: 51px; block-size: 31px; margin: 0; border-radius: var(--corner-full); background: var(--color-fill-default); cursor: pointer; transition: background var(--motion-duration-medium); }
.ios-switch input::after { content: ""; position: absolute; inset-block-start: 2px; inset-inline-start: 2px; inline-size: 27px; block-size: 27px; border-radius: var(--corner-full); background: #fff; /* lint: own iOS's switch thumb is white in both schemes */ box-shadow: 0 var(--elevation-raised) calc(var(--elevation-raised) * 3) color-mix(in srgb, var(--color-text-default) 30%, transparent); transition: transform var(--motion-duration-medium); }
.ios-switch input:checked { background: var(--color-accent-default); }
.ios-switch input:checked::after { transform: translateX(20px); }

/* Slider: a 4 pt track, the fill in the tint and a white 28 pt thumb. */
.ios-slider { grid-template-columns: 1fr auto; align-items: center; }
.ios-slider output { color: var(--color-text-muted); ${cssFont("type.label")}; }
.ios-slider__input { grid-column: 1 / -1; appearance: none; margin: 0; inline-size: 100%; block-size: var(--size-touch); background: transparent; }
.ios-slider__input::-webkit-slider-runnable-track { block-size: 4px; border-radius: var(--corner-full); background: linear-gradient(var(--color-accent-default) 0 0) 0 / var(--value) 100% no-repeat, var(--color-fill-default); }
.ios-slider__input::-moz-range-track { block-size: 4px; border-radius: var(--corner-full); background: var(--color-fill-default); }
.ios-slider__input::-moz-range-progress { block-size: 4px; border-radius: var(--corner-full); background: var(--color-accent-default); }
.ios-slider__input::-webkit-slider-thumb { appearance: none; inline-size: 28px; block-size: 28px; margin-block-start: -12px; border: 0; border-radius: var(--corner-full); background: #fff; /* lint: own */ box-shadow: 0 var(--elevation-raised) calc(var(--elevation-raised) * 3) color-mix(in srgb, var(--color-text-default) 30%, transparent); }
.ios-slider__input::-moz-range-thumb { inline-size: 28px; block-size: 28px; border: 0; border-radius: var(--corner-full); background: #fff; /* lint: own */ box-shadow: 0 var(--elevation-raised) calc(var(--elevation-raised) * 3) color-mix(in srgb, var(--color-text-default) 30%, transparent); }

/* Chip: Apple has none, so this is a capsule button at iOS's 44 pt default control size (HIG Accessibility). */
.ios-chip { display: inline-flex; align-items: center; justify-content: center; min-block-size: var(--size-touch); padding-inline: var(--space-sm); border-radius: var(--corner-full); background-color: var(--color-fill-default); color: var(--color-text-default); ${cssFont("type.label")}; }
.ios-chip[data-selected] { background-color: var(--color-accent-muted); color: var(--color-on-accent-muted); }

/* Tabs: a segmented control. Each segment draws shorter than the control size, by eye, as iOS's does; Apple publishes no
   segment height. A transparent ::before stretches its hit area to the 44 pt default control size (HIG Accessibility). */
.ios-tabs { display: grid; gap: var(--space-sm); }
.ios-tabs__list { display: flex; gap: 2px; padding: 2px; border-radius: var(--corner-control); background: var(--color-fill-default); }
.ios-tabs__tab { position: relative; display: grid; place-items: center; flex: 1; min-block-size: 32px; padding-inline: var(--space-sm); border-radius: calc(var(--corner-control) - 2px); background-color: transparent; color: var(--color-text-default); ${cssFont("type.caption")}; }
.ios-tabs__tab::before { content: ""; position: absolute; inset-inline: 0; inset-block: min(0px, calc((100% - var(--size-touch)) / 2)); }
.ios-tabs__tab[data-selected] { background-color: var(--color-surface-default); ${cssFont("type.label")}; box-shadow: 0 var(--elevation-raised) calc(var(--elevation-raised) * 2) color-mix(in srgb, var(--color-text-default) 25%, transparent); }
.ios-tabs__panel { color: var(--color-text-default); ${cssFont("type.body")}; }

/* Card: a GroupBox, a grouped surface with no border. */
.ios-card { display: grid; gap: var(--space-sm); padding: var(--space-md); border-radius: var(--corner-container); background: var(--color-surface-raised); color: var(--color-text-default); }
.ios-card > h3 { margin: 0; ${cssFont("type.heading")}; }
.ios-card > p { margin: 0; color: var(--color-text-muted); ${cssFont("type.body")}; }

/* List row: 56 pt, the headline over its supporting line, the trailing text in the secondary label colour. */
.ios-list { margin: 0; padding: 0; list-style: none; overflow: hidden; border-radius: var(--corner-container); background: var(--color-surface-raised); }
.ios-list li + li { border-block-start: 1px solid var(--color-border-default); }
.ios-list-item { display: flex; align-items: center; gap: var(--space-md); box-sizing: border-box; min-block-size: 56px; padding: var(--space-xs) var(--space-md); border-radius: var(--corner-container); background-color: var(--color-surface-raised); color: var(--color-text-default); }
.ios-list .ios-list-item { border-radius: 0; }
.ios-list-item[data-selected] { background-color: var(--color-fill-default); }
.ios-list-item__leading { display: grid; place-items: center; flex: none; inline-size: 40px; block-size: 40px; border-radius: var(--corner-full); background: var(--color-accent-muted); color: var(--color-on-accent-muted); ${cssFont("type.label")}; }
.ios-list-item__text { display: grid; flex: 1; }
.ios-list-item__headline { ${cssFont("type.body")}; }
.ios-list-item__supporting { color: var(--color-text-muted); ${cssFont("type.caption")}; }
.ios-list-item__trailing { color: var(--color-text-muted); ${cssFont("type.label")}; }

/* Alert: a centred overlay card, the actions in a row under a hairline. */
.ios-scrim { display: grid; place-items: center; padding: var(--space-lg); background: var(--color-scrim); }
.ios-dialog { position: static; display: grid; inline-size: min(100%, 17rem); margin: 0; padding: 0; overflow: hidden; border: 0; border-radius: var(--corner-overlay); background: var(--color-surface-overlay); color: var(--color-text-default); box-shadow: 0 var(--elevation-overlay) calc(var(--elevation-overlay) * 4) color-mix(in srgb, var(--color-text-default) 30%, transparent); }
.ios-dialog__body { display: grid; gap: var(--space-2xs); padding: var(--space-lg) var(--space-md) var(--space-md); text-align: center; }
.ios-dialog__body h2 { margin: 0; ${cssFont("type.label")}; }
.ios-dialog__body p { margin: 0; color: var(--color-text-muted); ${cssFont("type.caption")}; }
.ios-dialog__actions { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; border-block-start: 1px solid var(--color-border-default); }
.ios-dialog__action { min-block-size: var(--size-touch); background-color: transparent; color: var(--color-text-accent); ${cssFont("type.body")}; }
.ios-dialog__action + .ios-dialog__action { border-inline-start: 1px solid var(--color-border-default); }
.ios-dialog__action--confirm { ${cssFont("type.label")}; }
.ios-dialog__action--destructive { color: var(--color-text-danger); }

/* Banner: Apple has none, so this is a tinted box. */
.ios-banner { display: grid; gap: var(--space-2xs); padding: var(--space-sm) var(--space-md); border-radius: var(--corner-container); background: var(--color-status-info-muted); color: var(--color-on-status-info-muted); ${cssFont("type.body")}; }
.ios-banner p { margin: 0; }
.ios-banner__headline { ${cssFont("type.label")}; }
.ios-banner--success { background: var(--color-status-success-muted); color: var(--color-on-status-success-muted); }
.ios-banner--warning { background: var(--color-status-warning-muted); color: var(--color-on-status-warning-muted); }
.ios-banner--danger { background: var(--color-status-danger-muted); color: var(--color-on-status-danger-muted); }

/* Progress: a ProgressView, a 4 pt linear bar. */
.ios-progress progress { appearance: none; inline-size: 100%; block-size: 4px; overflow: hidden; border: 0; border-radius: var(--corner-full); background: var(--color-fill-default); }
.ios-progress progress::-webkit-progress-bar { background: var(--color-fill-default); }
.ios-progress progress::-webkit-progress-value { border-radius: var(--corner-full); background: var(--color-accent-default); }
.ios-progress progress::-moz-progress-bar { border-radius: var(--corner-full); background: var(--color-accent-default); }

/* Interaction: hover and pressed lay the content colour over the control at the state opacities, focus draws a ring in the focus colour, and disabled fades. */
.ios-button:hover, .ios-button.is-hover, .ios-icon-button:hover, .ios-icon-button.is-hover, .ios-chip:hover, .ios-chip.is-hover, .ios-list-item:hover, .ios-list-item.is-hover, .ios-tabs__tab:hover, .ios-tabs__tab.is-hover { background-image: linear-gradient(color-mix(in srgb, currentColor calc(var(--state-hover) * 100%), transparent) 0 0); }
.ios-button:active, .ios-button.is-pressed, .ios-icon-button:active, .ios-icon-button.is-pressed, .ios-chip:active, .ios-chip.is-pressed, .ios-list-item:active, .ios-list-item.is-pressed, .ios-tabs__tab:active, .ios-tabs__tab.is-pressed { background-image: linear-gradient(color-mix(in srgb, currentColor calc(var(--state-pressed) * 100%), transparent) 0 0); }
.ios-button:focus-visible, .ios-button.is-focus, .ios-icon-button:focus-visible, .ios-icon-button.is-focus, .ios-chip:focus-visible, .ios-chip.is-focus, .ios-list-item:focus-visible, .ios-list-item.is-focus, .ios-tabs__tab:focus-visible, .ios-tabs__tab.is-focus,
.ios-text-field__input:focus-visible, .ios-text-field__input.is-focus, .ios-select__field:focus-visible, .ios-select__field.is-focus, .ios-checkbox input:focus-visible, .ios-checkbox input.is-focus, .ios-switch input:focus-visible, .ios-switch input.is-focus, .ios-slider__input:focus-visible, .ios-slider__input.is-focus, .ios-dialog__action:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }
.ios-radio:has(input:focus-visible), .ios-radio:has(input.is-focus) { outline: 2px solid var(--color-focus); outline-offset: 2px; }
.ios-button:disabled, .ios-icon-button:disabled, .ios-chip:disabled, .ios-tabs__tab[data-disabled], .ios-list-item[aria-disabled="true"], .ios-text-field:has(:disabled), .ios-select:has(:disabled), .ios-checkbox:has(:disabled), .ios-radio:has(:disabled), .ios-switch:has(:disabled), .ios-slider:has(:disabled) { opacity: var(--state-disabled); cursor: not-allowed; }

/* Liquid Glass on the bars and sheets: the segmented control's bar and the alert sit on a translucent surface that
   blurs what is behind it (HIG Materials, https://developer.apple.com/design/human-interface-guidelines/materials). The
   surface keeps 90% of its colour: the text on it reads at its role's ratio over the scrim on the page's surface, which
   is what the alert sits on here. The opaque surface above stays
   where the browser cannot blur, and under Reduce Transparency and Increase Contrast, the settings HIG Materials says
   glass adapts to. */
@supports (backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px)) {
  .ios-tabs__list, .ios-dialog { -webkit-backdrop-filter: blur(20px) saturate(1.8); backdrop-filter: blur(20px) saturate(1.8); }
  .ios-tabs__list { background: color-mix(in srgb, var(--color-fill-default) 90%, transparent); }
  .ios-dialog { background: color-mix(in srgb, var(--color-surface-overlay) 90%, transparent); }
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .ios-tabs__list, .ios-dialog { -webkit-backdrop-filter: none; backdrop-filter: none; }
  .ios-tabs__list { background: var(--color-fill-default); }
  .ios-dialog { background: var(--color-surface-overlay); }
}

/* Continuous corners: SwiftUI rounds a rectangle's corners continuously (RoundedCornerStyle.continuous,
   https://developer.apple.com/documentation/swiftui/roundedcornerstyle/continuous). CSS's squircle is the nearest
   curve, where the browser draws it; elsewhere the corner is the plain radius. A capsule's ends stay circular. */
@supports (corner-shape: squircle) {
  .ios-button, .ios-text-field__input, .ios-select, .ios-radio, .ios-tabs__list, .ios-tabs__tab, .ios-card, .ios-list, .ios-list-item, .ios-dialog, .ios-banner { corner-shape: squircle; }
}

/* Reduce Motion: the switch moves at once, with no slide (HIG Accessibility, "Motion"). */
@media (prefers-reduced-motion: reduce) { .ios-switch input, .ios-switch input::after { transition: none; } }`;

// The page's own frame, outside the spec: a column, the gallery's cases and the screens' layouts.
const FRAME = `body { margin: 0; background: var(--color-surface-default); color: var(--color-text-default); ${cssFont("type.body")}; }
main { display: grid; gap: var(--space-2xl); max-inline-size: 72rem; margin: 0 auto; padding: var(--space-xl) var(--space-md); }
h1 { ${cssFont("type.display")}; margin: 0; } h2 { ${cssFont("type.title")}; margin: 0; }
.ios-dial { margin: 0; color: var(--color-text-muted); }
.ios-changes { color: var(--color-text-muted); ${cssFont("type.caption")}; } .ios-changes code { color: var(--color-text-default); }
.ios-specimen, .ios-screen { display: grid; gap: var(--space-md); }
.ios-cases { display: grid; grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr)); gap: var(--space-md); }
.ios-case { display: grid; gap: var(--space-xs); align-content: start; justify-items: start; margin: 0; }
.ios-case > div, .ios-case > article, .ios-case > label, .ios-case > ul { justify-self: stretch; }
.ios-case figcaption { ${cssFont("type.caption")}; color: var(--color-text-muted); }
.ios-stage { position: relative; padding: var(--space-lg); border-radius: var(--corner-overlay); background: var(--color-surface-default); box-shadow: inset 0 0 0 1px var(--color-border-default); overflow: hidden; }
.ios-stage--overlaid { min-block-size: 28rem; }
.ios-overlay { position: absolute; inset: 0; display: grid; } .ios-overlay > .ios-scrim { align-content: center; }`;

/** The static page: the gallery and the screens, on the theme's variables and the renderer's stylesheet. */
export interface Change { mode: string; path: string; from: string; to: string; symbol?: string }
const changed = (changes: Change[]) => `<details class="ios-changes" data-dial-changes="${changes.length}"><summary>Dial changed ${changes.length} value${changes.length === 1 ? "" : "s"}</summary><ul>${changes.map((each) =>
  `<li data-changed="${esc(each.path)}" data-mode="${esc(each.mode)}"><code>${esc(each.path)}</code> (${esc(each.mode)}): ${esc(each.from)} to ${esc(each.to)}${each.symbol ? ` <code>${esc(each.symbol)}</code>` : ""}</li>`).join("")}</ul></details>`;

export const page = ({ name, variables, note, changes = [] }: { name: string; variables: string; note?: string; changes?: Change[] }): string => {
  serial = 0;
  const screens = Object.entries(SPEC.screens).map(([screen, each]) =>
    `<section class="ios-screen" id="screen-${screen}" data-screen="${screen}"><h2>${esc(screen)}</h2>${renderScreen(each)}</section>`).join("\n");
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} on Apple</title>
<style>
${variables}
${CSS}
${FRAME}
</style>
</head>
<body>
<main>
<h1>${esc(name)}</h1>
${note ? `<p class="ios-dial">${esc(note)}</p>` : ""}
${changed(changes)}
${gallery()}
${screens}
</main>
</body>
</html>
`;
};
