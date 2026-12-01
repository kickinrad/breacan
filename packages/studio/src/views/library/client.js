// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Library: a panel that lists the components, the screens and each output's own previews, filtered by source, and
// a compare bar over the frames. The bar picks the columns (Yours and each adaptation), the mode (one of the theme's,
// or all of them), the size each frame draws at (phone, tablet or desktop), and, for a component, the states and
// variants to show. The address holds every choice (route.js), so a reload or a copied link opens the same view.
//
// Each column holds a frame per mode shown. The frames share studio's origin, so studio pins each to its mode
// (data-theme on its root) and hides the rest of its page, and they scroll together. A frame draws at its size's width
// and is scaled down to fit its column. The dev frame (--dev) is another origin, so it shows its page as it is.
// shortcut: no Project live column; it joins `columnsOf` when the Project place lands with the project's own screens.
import { $, layerName, make, region, sourceBadge } from "/client/dom.js";
import { go, href, moved } from "/client/route.js";

export const order = 0;
const HIDDEN = "data-studio-hidden";
/** The widths a frame draws at, in CSS px: a phone's, a tablet's and a desktop's. */
const SIZES = { phone: 390, tablet: 820, desktop: 1280 };
const SIZE_NAMES = { phone: "Phone", tablet: "Tablet", desktop: "Desktop" };
const VIEWS = ["component", "screen", "preview"];
let route;
let state;

// The columns a project offers, in the bar's order: each renderer's, then the dev server's.
const columnsOf = (current) => [...current.renderers, ...(current.dev ? ["dev"] : [])];
// What a column is called: its design language, or Yours for the one that draws the theme with no platform applied.
const labelOf = (column) => (column === "dev" ? "Dev server" : state.platformOf[column] ? layerName(state.platformOf[column], state.languages) : "Yours");
/** The columns the route shows: those it names, else every renderer's. */
export const columnsShown = (shown = route) => (shown?.cols ? shown.cols.split(",") : state.renderers);
const modesShown = () => (route.modes === "all" ? state.modes.map((each) => each.name) : [route.mode]);
const casesOf = (name) => state.cases[name] ?? { variants: [], states: [] };
// The sources the panel filters by: Shared (the spec's own), then each output that adds previews.
const sourcesOf = (current) => ["shared", ...new Set(current.previews.map((each) => each.output))];

// The Library's own choices from an asked route: those it can show, with defaults left out, and what it could not.
const settleOwn = (current) => (asked) => {
  const missed = [];
  const columns = columnsOf(current);
  const own = {};
  if (asked.cols !== undefined) {
    const named = asked.cols.split(",").filter(Boolean);
    for (const each of named) if (!columns.includes(each)) missed.push(["column", each]);
    const kept = columns.filter((each) => named.includes(each));
    if (kept.length && kept.join() !== current.renderers.join()) own.cols = kept.join(",");
  }
  if (asked.modes !== undefined) {
    if (asked.modes !== "all") missed.push(["mode choice", asked.modes]);
    else if (current.modes.length > 1) own.modes = "all";
  }
  if (asked.size !== undefined) {
    if (!Object.hasOwn(SIZES, asked.size)) missed.push(["size", asked.size]);
    else if (asked.size !== "phone") own.size = asked.size;
  }
  // A case another component has, such as one kept from the last, is no choice here, and the frames show every case.
  if (asked.show !== undefined && asked.view === "component") {
    const { variants, states } = current.cases[asked.name] ?? { variants: [], states: [] };
    const named = asked.show.split(",");
    const kept = [...variants, ...states].filter((each) => named.includes(each));
    if (kept.length && kept.length < variants.length + states.length) own.show = kept.join(",");
  }
  if (asked.from !== undefined) {
    if (sourcesOf(current).includes(asked.from)) own.from = asked.from;
    else missed.push(["source", asked.from]);
  }
  return { route: own, missed };
};

export const pages = (current) => {
  const settle = settleOwn(current);
  return [
    { view: "component", place: "library", noun: "component", names: current.components, listed: false, settle },
    { view: "screen", place: "library", noun: "screen", names: current.screens, listed: false, settle },
    { view: "preview", place: "library", noun: "preview", names: current.previews.map((each) => each.name), listed: false, settle },
  ];
};

const listeners = new Set();
/**
 * Calls `listener(iframe, document, renderer)` each time a renderer's frame loads (after a build too), and once now
 * for each frame already loaded, so a view can read or mark the frames' pages. The iframe's `data-mode` names the mode
 * it shows. It returns a function that stops it.
 */
export const onFrameLoad = (listener) => {
  listeners.add(listener);
  for (const iframe of renderFrames()) { const doc = documentOf(iframe); if (doc) listener(iframe, doc, iframe.dataset.renderer); }
  return () => listeners.delete(listener);
};

const renderFrames = () => [...document.querySelectorAll("#frames iframe[data-renderer]")];
const visibleFrames = () => renderFrames().filter((each) => !each.closest("[hidden]"));
const documentOf = (iframe) => { try { return iframe.contentDocument?.readyState === "complete" && iframe.contentDocument.body ? iframe.contentDocument : undefined; } catch { return undefined; } };

// The section a renderer drew for the choice: a screen's, a component's own section (an instance carries
// data-variant; a section does not), or an output's preview, which only that output's frame has.
const sectionIn = (doc, renderer) => {
  if (route.view === "screen") return doc.querySelector(`[data-screen="${CSS.escape(route.name)}"]`);
  if (route.view === "component") return doc.querySelector(`[data-component="${CSS.escape(route.name)}"]:not([data-variant])`);
  const preview = state.previews.find((each) => each.name === route.name);
  return preview && preview.output === renderer ? doc.getElementById(preview.id) : null;
};
const titleOf = () => (route.view === "preview" ? state.previews.find((each) => each.name === route.name)?.title : route.name);

// Shows the choice alone in one frame, pinned to the frame's mode, with only the chosen cases. A page that lacks it
// says so in its column's caption; a renderer that failed says why in the frame itself.
const show = (iframe) => {
  const doc = documentOf(iframe);
  if (!doc || !route || !VIEWS.includes(route.view)) return;
  if (state.modes.length > 1) doc.documentElement.dataset.theme = iframe.dataset.mode;
  if (!doc.getElementById("studio-view")) doc.head.append(Object.assign(doc.createElement("style"), { id: "studio-view", textContent: `[${HIDDEN}] { display: none !important; }` }));
  for (const each of doc.querySelectorAll(`[${HIDDEN}]`)) each.removeAttribute(HIDDEN);
  const renderer = iframe.dataset.renderer;
  const section = sectionIn(doc, renderer);
  const figure = iframe.closest("figure");
  // The first frame of a column speaks for it: a component's source shows as a badge from the section's own data.
  if (iframe === figure.querySelector("iframe")) {
    const badge = route.view === "component" && section ? sourceBadge(section, layerName(state.platformOf[renderer], state.languages)) : undefined;
    figure.querySelector(".source").replaceChildren(...(badge ? [badge] : []));
    const note = figure.querySelector(".missing");
    note.hidden = Boolean(section) || doc.body.hasAttribute("data-error");
    note.textContent = note.hidden ? "" : `No ${titleOf()} here`;
  }
  // A page without the choice shows nothing of its own, under its caption's note; one that failed keeps its reason.
  if (!section) {
    if (!doc.body.hasAttribute("data-error")) for (const each of doc.body.children) each.setAttribute(HIDDEN, "");
    return;
  }
  for (let at = section; at !== doc.body && at.parentElement; at = at.parentElement) {
    for (const sibling of at.parentElement.children) if (sibling !== at) sibling.setAttribute(HIDDEN, "");
  }
  if (route.show) {
    const chosen = route.show.split(",");
    for (const each of section.querySelectorAll("[data-case]")) if (!chosen.includes(each.dataset.case)) each.setAttribute(HIDDEN, "");
  }
  iframe.contentWindow.scrollTo(0, 0);
};

// The frames scroll together, each to the same share of its own height. A frame's scroll that studio set is not
// passed on again.
const set = new WeakMap();
const follow = (source) => {
  const win = source.contentWindow;
  if (set.get(source) === Math.round(win.scrollY)) return void set.delete(source);
  const room = (each) => each.contentDocument.documentElement.scrollHeight - each.contentWindow.innerHeight;
  const share = win.scrollY / Math.max(1, room(source));
  for (const other of visibleFrames()) {
    if (other === source || !documentOf(other)) continue;
    const top = Math.round(share * Math.max(0, room(other)));
    if (Math.round(other.contentWindow.scrollY) === top) continue;
    set.set(other, top);
    other.contentWindow.scrollTo(0, top);
  }
};

const loaded = (iframe) => {
  const doc = documentOf(iframe);
  if (!doc) return;
  show(iframe);
  iframe.contentWindow.addEventListener("scroll", () => follow(iframe), { passive: true });
  for (const listener of listeners) listener(iframe, doc, iframe.dataset.renderer);
};

// A frame draws at its size's width, scaled down to fit its pane, and fills the pane's height. A transform scales it, as
// CSS zoom would, and keeps a click's point where the page's own hit testing finds it.
const fit = (iframe) => {
  const pane = iframe.parentElement;
  // A hidden pane has no room to fit; it fits when it shows.
  if (!pane.clientWidth || !pane.clientHeight) return;
  const width = SIZES[route?.size ?? "phone"];
  const scale = Math.min(1, pane.clientWidth / width);
  iframe.style.inlineSize = `${width}px`;
  iframe.style.blockSize = `${pane.clientHeight / scale}px`;
  iframe.style.transform = scale < 1 ? `scale(${scale})` : "";
};
const fitting = new ResizeObserver((entries) => { for (const entry of entries) { const iframe = entry.target.querySelector("iframe[data-renderer]"); if (iframe) fit(iframe); } });

// A column's figure, made the first time the bar shows it and kept after, so its frames never load again.
const columnFigure = (column) => {
  const found = $("frames").querySelector(`figure[data-frame="${CSS.escape(column)}"]`);
  if (found) return found;
  const caption = make("figcaption", {}, make("strong", { text: labelOf(column) }),
    ...(column === "dev" ? [make("span", { class: "address", text: state.dev })] : [make("span", { class: "source" }), make("span", { class: "missing", hidden: true })]));
  const figure = make("figure", { class: `frame${column === "dev" ? " frame--dev" : ""}`, "data-frame": column }, caption);
  if (column === "dev") figure.append(make("div", { class: "pane" }, make("iframe", { src: state.dev, title: "The project's own pages" })));
  $("frames").append(figure);
  return figure;
};
// A column's pane for its `index`th mode, made when first shown.
const paneOf = (figure, index) => {
  const panes = figure.querySelectorAll(".pane");
  if (panes[index]) return panes[index];
  const column = figure.dataset.frame;
  const iframe = make("iframe", { src: `/frame/${encodeURIComponent(column)}/`, "data-renderer": column, onload: (event) => loaded(event.target) });
  const pane = make("div", { class: "pane" }, make("p", { class: "mode" }), make("div", { class: "viewport" }, iframe));
  figure.append(pane);
  fitting.observe(pane.querySelector(".viewport"));
  return pane;
};

// The panel's lists: Components and Screens, from the spec, and each output's previews under its column's name.
const panelLink = (view, name, text) => make("li", {}, make("a", { "data-view": view, "data-name": name, text }));
const group = (source, heading, items) => items.length && make("section", { class: "group", "data-source": source },
  make("h2", { text: heading }), make("ul", {}, ...items));
let drawnPanel;
const drawPanel = () => {
  const signature = JSON.stringify([state.components, state.screens, state.previews]);
  if (signature === drawnPanel) return;
  drawnPanel = signature;
  const sources = sourcesOf(state);
  const outputs = sources.slice(1);
  $("library-panel").replaceChildren(
    sources.length > 1 && make("fieldset", { class: "segmented sources" }, make("legend", { text: "Source" }),
      ...[["", "All"], ["shared", "Shared"], ...outputs.map((output) => [output, labelOf(output)])].map(([value, text]) => make("label", {},
        make("input", { type: "radio", name: "library-from", value, onchange: () => go(route, { from: value || undefined }) }), make("span", { text })))),
    group("shared", "Components", state.components.map((name) => panelLink("component", name, name))),
    group("shared", "Screens", state.screens.map((name) => panelLink("screen", name, name))),
    ...outputs.map((output) => group(output, labelOf(output), state.previews.filter((each) => each.output === output).map((each) => panelLink("preview", each.name, each.title)))));
};

// The compare bar: a fieldset for each choice. Its controls stay while the choices they offer do, so a redraw never
// takes the focus from one; only the cases change, with the component.
const choice = (type, name, value, text, onchange) => make("label", {}, make("input", { type, name, id: `${name}-${value}`, value, onchange }), make("span", { text }));
const drawBar = () => {
  const columns = columnsOf(state);
  const pick = () => {
    const ticked = [...$("bar-cols").querySelectorAll("input:checked")].map((each) => each.value);
    go(route, { cols: ticked.join(",") });
  };
  $("compare-bar").replaceChildren(...[
    columns.length > 1 && make("fieldset", { class: "segmented", id: "bar-cols" }, make("legend", { text: "Columns" }),
      ...columns.map((column) => choice("checkbox", "library-cols", column, labelOf(column), pick))),
    state.modes.length > 1 && make("fieldset", { class: "segmented", id: "bar-modes" }, make("legend", { text: "Mode" }),
      ...state.modes.map((each) => choice("radio", "library-mode", each.name, each.name, () => go(route, { mode: each.name, modes: undefined }))),
      choice("radio", "library-mode", "all", state.modes.length === 2 ? "Both" : "All", () => go(route, { modes: "all" }))),
    make("fieldset", { class: "segmented", id: "bar-size" }, make("legend", { text: "Size" }),
      ...Object.entries(SIZE_NAMES).map(([size, text]) => choice("radio", "library-size", size, text, () => go(route, { size: size === "phone" ? undefined : size })))),
    make("div", { class: "cases", id: "bar-cases" })].filter(Boolean));
};
let drawnCases;
// A component's states and variants as filter chips: none pressed shows every case, and each one pressed narrows to it.
const drawCases = () => {
  const key = route.view === "component" ? route.name : "";
  if (key === drawnCases) return;
  drawnCases = key;
  const { variants, states } = key ? casesOf(key) : { variants: [], states: [] };
  const toggle = (name) => () => {
    const chosen = route.show ? route.show.split(",") : [];
    const next = chosen.includes(name) ? chosen.filter((each) => each !== name) : [...chosen, name];
    go(route, { show: next.join(",") || undefined });
  };
  const chip = (name, text, onclick) => make("button", { type: "button", class: "chip", "data-case": name, "aria-pressed": "false", text, onclick });
  // A group of chips, under its heading when the component has both variants and states.
  const chips = (id, heading, names) => names.length && make("div", { class: "chips", role: "group", "aria-label": heading },
    variants.length > 0 && make("span", { class: "legend", "aria-hidden": "true", text: heading }),
    ...names.map((name) => chip(name, name, toggle(name))));
  $("bar-cases").replaceChildren(...(key ? [
    make("span", { class: "legend", text: "Show" }),
    chip("", "All", () => go(route, { show: undefined })),
    chips("bar-variants", "Variants", variants),
    chips("bar-states", "States", states),
  ] : []).filter(Boolean));
};

export const draw = (next) => {
  state = next;
  const section = region("library", "main", { "aria-label": "Library" });
  // While theme.toml does not build, a frame that drew before keeps that page.
  const kept = state.kept.length ? make("p", { class: "kept", role: "note", text: "theme.toml does not build. The frames show the last build that worked." }) : undefined;
  if (!section.childElementCount) {
    section.append(make("nav", { class: "library-panel", id: "library-panel", "aria-label": "Library" }),
      make("div", { class: "work" }, make("form", { class: "compare-bar", id: "compare-bar", "aria-label": "Compare", onsubmit: (event) => event.preventDefault() }),
        make("div", { class: "frames", id: "frames" })));
    drawBar();
    if (!columnsOf(state).length) $("frames").append(make("p", { class: "none", text: "This project has no output with a renderer. Add one, such as breacan/web, to see the theme here." }));
  }
  section.querySelector(".kept")?.remove();
  if (kept) $("compare-bar").after(kept);
  drawPanel();
};

export const update = (next, page) => {
  route = next;
  const shown = VIEWS.includes(page.view);
  $("library").hidden = !shown;
  if (!shown) return;
  // The panel: the current page marked, each link keeping the bar's choices, and the source's lists alone.
  for (const link of $("library-panel").querySelectorAll("a")) {
    link.href = href(moved(route, { view: link.dataset.view, name: link.dataset.name }));
    if (link.dataset.view === route.view && link.dataset.name === route.name) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
  }
  for (const each of $("library-panel").querySelectorAll(".group")) each.hidden = Boolean(route.from) && each.dataset.source !== route.from;
  for (const input of $("library-panel").querySelectorAll('input[name="library-from"]')) input.checked = input.value === (route.from ?? "");
  // The bar.
  const columns = columnsShown();
  for (const input of document.querySelectorAll('input[name="library-cols"]')) {
    input.checked = columns.includes(input.value);
    // The last column ticked stays: the Library always shows one.
    input.disabled = input.checked && columns.length === 1;
  }
  for (const input of document.querySelectorAll('input[name="library-mode"]')) input.checked = route.modes === "all" ? input.value === "all" : input.value === route.mode;
  for (const input of document.querySelectorAll('input[name="library-size"]')) input.checked = input.value === (route.size ?? "phone");
  drawCases();
  const chosen = route.show ? route.show.split(",") : [];
  for (const chip of $("bar-cases").querySelectorAll(".chip")) chip.setAttribute("aria-pressed", String(chip.dataset.case ? chosen.includes(chip.dataset.case) : chosen.length === 0));
  // The frames: each column shown, in the bar's order, with a frame per mode shown.
  const modes = modesShown();
  const order = columnsOf(state);
  for (const figure of $("frames").querySelectorAll("figure")) figure.hidden = !columns.includes(figure.dataset.frame);
  for (const column of columns) {
    const figure = columnFigure(column);
    figure.hidden = false;
    figure.style.order = String(order.indexOf(column));
    if (column === "dev") continue;
    modes.forEach((mode, index) => {
      const pane = paneOf(figure, index);
      const iframe = pane.querySelector("iframe");
      pane.querySelector(".mode").textContent = modes.length > 1 ? mode : "";
      iframe.dataset.mode = mode;
      iframe.title = `${labelOf(column)}, ${mode}`;
    });
    figure.querySelectorAll(".pane").forEach((pane, index) => { pane.hidden = index >= modes.length; });
  }
  $("frames").style.setProperty("--columns", String(columns.length));
  $("frames").style.setProperty("--modes", String(modes.length));
  $("frames").dataset.size = route.size ?? "phone";
  for (const iframe of renderFrames()) { fit(iframe); show(iframe); }
};

/** Reloads every renderer's frame, after a build; each shows the route again once it loads. */
export const reload = () => { for (const iframe of renderFrames()) iframe.contentWindow.location.reload(); };
