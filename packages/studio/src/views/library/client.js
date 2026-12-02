// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Library: a panel that lists the components, the screens and each output's own previews, filtered by source, and
// a compare bar over the frames. The bar picks the columns (the theme, each adaptation and Project live), whether every mode
// shows (the header picks the one mode otherwise), the size each frame draws at (phone, tablet or desktop), and, for a
// component, the states and variants to show. The address holds every choice (route.js), so a reload or a copied link
// opens the same view. Below 48rem the panel is a select and the chips fold away.
//
// Each column holds a frame per mode shown. The frames share studio's origin, so studio pins each to its mode
// (data-theme on its root) and hides the rest of its page, and they scroll together. A frame draws at its size's width,
// scaled to fit its column down to half; past that the columns stack. Project live is the project's own pages from its
// dev server (--dev), another origin, so it shows its page as it is.
import { $, layerName, make, region, sourceBadge } from "/client/dom.js";
import { go, href, moved } from "/client/route.js";

export const order = 0;
const HIDDEN = "data-studio-hidden";
/** The widths a frame draws at, in CSS px: a phone's, a tablet's and a desktop's. */
const SIZES = { phone: 390, tablet: 820, desktop: 1280 };
const SIZE_NAMES = { phone: "Phone", tablet: "Tablet", desktop: "Desktop" };
// The smallest scale a frame draws at before the columns stack.
const FLOOR = 0.5;
const NARROW = "(max-width: 48rem)";
const VIEWS = ["component", "screen", "preview"];
let route;
let state;

// The columns a project offers, in the bar's order: each renderer's, then Project live's.
const columnsOf = (current) => [...current.renderers, ...(current.dev ? ["project"] : [])];
// What a column is called: its design language, the theme's name for one that draws the theme with no platform applied (with its
// output's name when there are several), or Project live.
const labelOf = (column) => {
  if (column === "project") return "Project live";
  if (state.platformOf[column]) return layerName(state.platformOf[column], state.languages);
  return state.renderers.filter((each) => !state.platformOf[each]).length > 1 ? `${state.theme} (${column})` : state.theme;
};
const previewOf = (name) => state.previews.find((each) => each.name === name);
/** The columns the route shows: an output's own preview in that output's alone, else those the route names, else every renderer's. */
export const columnsShown = (shown = route) => {
  if (shown?.view === "preview") return [previewOf(shown.name)?.output].filter(Boolean);
  return shown?.cols ? shown.cols.split(",") : state.renderers;
};
const modesShown = () => (route.modes === "all" ? state.modes.map((each) => each.name) : [route.mode]);
const casesOf = (name) => state.cases[name] ?? { axes: [], states: [], cases: [] };
// Each chip a component offers: its axes' values, then its states.
const chipsOf = (cases) => [...cases.axes.flatMap((axis) => axis.values), ...cases.states];
// The project's own screens and previews, which the Project place adds (`state.projectItems`); until it does, the
// Project source lists none.
const projectItems = (current) => current.projectItems ?? [];
// The sources the panel filters by: Shared (the spec's own), each output that adds previews or failed to draw, then
// Project.
const sourcesOf = (current) => ["shared", ...current.renderers.filter((output) => current.undrawn.includes(output) || current.previews.some((each) => each.output === output)), "project"];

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
    const named = asked.show.split(",");
    const kept = chipsOf(current.cases[asked.name] ?? { axes: [], states: [] }).filter((each) => named.includes(each));
    if (kept.length) own.show = kept.join(",");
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
  const preview = previewOf(route.name);
  return preview && preview.output === renderer ? doc.getElementById(preview.id) : null;
};

// Whether a case passes the chosen chips: for each axis with a value chosen, its value is one of them, and with a state
// chosen, its state is one of them.
const passes = (each, chosen, cases) => cases.axes.every((axis) => {
  const picked = axis.values.filter((value) => chosen.includes(value));
  return !picked.length || picked.includes(each.values[axis.name]);
}) && (((picked) => !picked.length || picked.includes(each.state))(cases.states.filter((value) => chosen.includes(value))));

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
    note.textContent = note.hidden ? "" : `No ${route.name} here`;
  }
  // A page without the choice shows nothing of its own, under its caption's note; one that failed keeps its reason.
  if (!section) {
    if (!doc.body.hasAttribute("data-error")) for (const each of doc.body.children) each.setAttribute(HIDDEN, "");
    return;
  }
  for (let at = section; at !== doc.body && at.parentElement; at = at.parentElement) {
    for (const sibling of at.parentElement.children) if (sibling !== at) sibling.setAttribute(HIDDEN, "");
  }
  if (route.show && route.view === "component") {
    const chosen = route.show.split(",");
    const cases = casesOf(route.name);
    for (const each of section.querySelectorAll("[data-case]")) {
      const known = cases.cases.find((one) => one.label === each.dataset.case);
      if (known && !passes(known, chosen, cases)) each.setAttribute(HIDDEN, "");
    }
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

let refreshState;
const loaded = (iframe) => {
  const doc = documentOf(iframe);
  if (!doc) return;
  // A frame that drew, or failed to, unlike the state last saw it: read the state again, so the panel says so.
  if (doc.body.hasAttribute("data-error") !== state.undrawn.includes(iframe.dataset.renderer)) refreshState?.();
  show(iframe);
  iframe.contentWindow.addEventListener("scroll", () => follow(iframe), { passive: true });
  for (const listener of listeners) listener(iframe, doc, iframe.dataset.renderer);
};

// A frame draws at its size's width, scaled down to fit its pane but not below FLOOR, past which its pane scrolls, and
// fills the pane's height. A transform scales it, as CSS zoom would, and keeps a click's point where the page's own hit
// testing finds it.
const fit = (iframe) => {
  const pane = iframe.parentElement;
  // A hidden pane has no room to fit; it fits when it shows.
  if (!pane.clientWidth || !pane.clientHeight) return;
  const width = SIZES[route?.size ?? "phone"];
  const scale = Math.max(FLOOR, Math.min(1, pane.clientWidth / width));
  iframe.style.inlineSize = `${width}px`;
  iframe.style.blockSize = `${pane.clientHeight / scale}px`;
  iframe.style.transform = scale < 1 ? `scale(${scale})` : "";
};
const fitting = new ResizeObserver((entries) => { for (const entry of entries) { const iframe = entry.target.querySelector("iframe[data-renderer]"); if (iframe) fit(iframe); } });
// The columns stack as rows when side by side they would scale a frame below FLOOR.
const stack = () => {
  const frames = $("frames");
  const columns = Number(frames.style.getPropertyValue("--columns")) || 1;
  const width = SIZES[route?.size ?? "phone"];
  frames.toggleAttribute("data-stacked", columns > 1 && frames.clientWidth / columns < width * FLOOR);
};
const stacking = new ResizeObserver(() => stack());

// A column's figure, made the first time the bar shows it and kept after, so its frames never load again.
const columnFigure = (column) => {
  const found = $("frames").querySelector(`figure[data-frame="${CSS.escape(column)}"]`);
  if (found) return found;
  const caption = make("figcaption", {}, make("strong", { text: labelOf(column) }),
    ...(column === "project" ? [make("span", { class: "address", text: state.dev })] : [make("span", { class: "source" }), make("span", { class: "missing", hidden: true })]));
  const figure = make("figure", { class: `frame${column === "project" ? " frame--project" : ""}`, "data-frame": column }, caption);
  if (column === "project") figure.append(make("div", { class: "pane" }, make("iframe", { src: state.dev, title: "Project live" })));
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

// The panel's lists: Components and Screens, from the spec, each output's previews under its column's name, and the
// project's own. Below 48rem a select stands in for them, listing the same pages.
const groupsOf = () => {
  const outputs = sourcesOf(state).slice(1, -1);
  return [
    { source: "shared", heading: "Components", items: state.components.map((name) => ({ view: "component", name, text: name })) },
    { source: "shared", heading: "Screens", items: state.screens.map((name) => ({ view: "screen", name, text: name })) },
    ...outputs.map((output) => ({ source: output, heading: labelOf(output), items: state.previews.filter((each) => each.output === output).map((each) => ({ view: "preview", name: each.name, text: each.title })),
      note: state.undrawn.includes(output) ? "Not drawn. Its column says why." : undefined, empty: "" })),
    { source: "project", heading: "Project", items: projectItems(state), empty: "Your project adds no screens yet." },
  ];
};
let drawnPanel;
const drawPanel = () => {
  const groups = groupsOf();
  const signature = JSON.stringify(groups);
  if (signature === drawnPanel) return;
  drawnPanel = signature;
  const sources = [["", "All"], ["shared", "Shared"], ...sourcesOf(state).slice(1, -1).map((output) => [output, labelOf(output)]), ["project", "Project"]];
  $("library-panel").replaceChildren(
    make("fieldset", { class: "segmented sources" }, make("legend", { text: "Source" }),
      ...sources.map(([value, text]) => make("label", {},
        make("input", { type: "radio", name: "library-from", value, onchange: () => go(route, { from: value || undefined }) }), make("span", { text })))),
    // An output whose last draw failed says so above its list, which keeps the previews it drew before.
    ...groups.map(({ source, heading, items, note, empty }) => make("section", { class: "group", "data-source": source, "data-empty": items.length ? undefined : "" }, make("h2", { text: heading }),
      note && make("p", { class: "group-note", text: note }),
      items.length
        ? make("ul", {}, ...items.map(({ view, name, text }) => make("li", {}, make("a", { "data-view": view, "data-name": name, text }))))
        : !note && make("p", { class: "empty-group", text: empty }))),
    make("label", { class: "pick" }, make("span", { text: "Source" }),
      make("select", { id: "library-source", onchange: (event) => go(route, { from: event.target.value || undefined }) },
        ...sources.map(([value, text]) => make("option", { value, text })))),
    make("label", { class: "pick" }, make("span", { text: "Show" }),
      make("select", { id: "library-pick", onchange: (event) => { const [view, name] = event.target.value.split(" "); go(route, { view, name }); } })));
  drawnPick = undefined;
};
// The page select's options: the pages of the chosen source, or of every source, by group.
let drawnPick;
const drawPick = () => {
  const signature = `${drawnPanel} ${route.from ?? ""}`;
  if (signature === drawnPick) return;
  drawnPick = signature;
  $("library-pick").replaceChildren(...groupsOf().filter(({ items, source }) => items.length && (!route.from || route.from === source)).map(({ heading, items }) => make("optgroup", { label: heading },
    ...items.map(({ view, name, text }) => make("option", { value: `${view} ${name}`, text })))));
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
    make("p", { class: "only", id: "bar-only", hidden: true }),
    // The header picks the mode; this shows every mode at once.
    state.modes.length > 1 && make("fieldset", { class: "segmented", id: "bar-modes" }, make("legend", { text: "Modes" }),
      choice("checkbox", "library-modes", "all", state.modes.length === 2 ? "Both modes" : "All modes", (event) => go(route, { modes: event.target.checked ? "all" : undefined }))),
    make("fieldset", { class: "segmented", id: "bar-size" }, make("legend", { text: "Size" }),
      ...Object.entries(SIZE_NAMES).map(([size, text]) => choice("radio", "library-size", size, text, () => go(route, { size: size === "phone" ? undefined : size })))),
    make("details", { class: "cases", id: "bar-fold", open: true }, make("summary", { text: "States and variants" }), make("div", { class: "chip-groups", id: "bar-cases" }))].filter(Boolean));
  // Below 48rem the chips fold away, and above it they always show.
  const fold = () => { $("bar-fold").open = !matchMedia(NARROW).matches; };
  matchMedia(NARROW).addEventListener("change", fold);
  fold();
};
let drawnCases;
// A component's variants, a group per axis, and its states, as filter chips: none pressed shows every case, and each
// one pressed narrows to the cases with that value.
const drawCases = () => {
  const key = route.view === "component" ? route.name : "";
  $("bar-fold").hidden = !key;
  if (key === drawnCases) return;
  drawnCases = key;
  const { axes, states } = key ? casesOf(key) : { axes: [], states: [] };
  const toggle = (name) => () => {
    const chosen = route.show ? route.show.split(",") : [];
    const next = chosen.includes(name) ? chosen.filter((each) => each !== name) : [...chosen, name];
    go(route, { show: next.join(",") || undefined });
  };
  const chip = (name, text, onclick) => make("button", { type: "button", class: "chip", "data-case": name, "aria-pressed": "false", text, onclick });
  // A group's heading in plain words: its axis's name, capitalised, or State.
  const chips = (heading, names, axis) => make("div", { class: "chips", role: "group", "aria-label": heading, "data-axis": axis },
    make("span", { class: "legend", "aria-hidden": "true", text: heading }), ...names.map((name) => chip(name, name, toggle(name))));
  $("bar-cases").replaceChildren(...(key ? [
    chip("", "All", () => go(route, { show: undefined })),
    ...axes.map((axis) => chips(`${axis.name[0].toUpperCase()}${axis.name.slice(1)}`, axis.values, axis.name)),
    chips("State", states),
  ] : []));
};

export const draw = (next, refresh) => {
  state = next;
  refreshState = refresh;
  const section = region("library", "main", { "aria-label": "Library" });
  // While theme.toml does not build, a frame that drew before keeps that page.
  const kept = state.kept.length ? make("p", { class: "kept", role: "note", text: "theme.toml does not build. The frames show the last build that worked." }) : undefined;
  if (!section.childElementCount) {
    section.append(make("nav", { class: "library-panel", id: "library-panel", "aria-label": "Library pages" }),
      make("div", { class: "work" }, make("form", { class: "compare-bar", id: "compare-bar", "aria-label": "Compare", onsubmit: (event) => event.preventDefault() }),
        make("div", { class: "frames", id: "frames" })));
    drawBar();
    stacking.observe($("frames"));
    if (!columnsOf(state).length) $("frames").append(make("p", { class: "none", text: "This project has no output that draws a preview. Add one, such as breacan/web, to see the theme here." }));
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
  // A source with nothing to list shows only when chosen, to say so, or when its output failed to draw.
  drawPick();
  for (const each of $("library-panel").querySelectorAll(".group")) each.hidden = route.from ? each.dataset.source !== route.from : each.dataset.source === "project" && !each.querySelector("li");
  $("library-source").value = route.from ?? "";
  for (const input of $("library-panel").querySelectorAll('input[name="library-from"]')) input.checked = input.value === (route.from ?? "");
  $("library-pick").value = `${route.view} ${route.name}`;
  // The bar.
  const columns = columnsShown();
  // An output's own preview shows in its column alone, and the bar says why in place of the columns.
  const preview = route.view === "preview" && previewOf(route.name);
  $("bar-cols")?.toggleAttribute("hidden", Boolean(preview));
  $("bar-only").hidden = !preview;
  $("bar-only").textContent = preview ? `Only ${labelOf(preview.output)} has ${preview.title}.` : "";
  for (const input of document.querySelectorAll('input[name="library-cols"]')) {
    input.checked = columns.includes(input.value);
    // The last column ticked stays: the Library always shows one.
    input.disabled = input.checked && columns.length === 1;
  }
  for (const input of document.querySelectorAll('input[name="library-modes"]')) input.checked = route.modes === "all";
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
    if (column === "project") continue;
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
  stack();
  for (const iframe of renderFrames()) { fit(iframe); show(iframe); }
};

/** Reloads every renderer's frame, after a build; each shows the route again once it loads. */
export const reload = () => { for (const iframe of renderFrames()) iframe.contentWindow.location.reload(); };
