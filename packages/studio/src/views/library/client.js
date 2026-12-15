// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Preview: a panel that lists the components, the screens and each column's own previews, filtered by source, and a
// compare bar over the columns. A column is a platform that is on (Web, iOS, Android), drawn in its device: a browser
// for Web, a phone for iOS and Android. A project's own screen is a column too, drawn whole at the size it names (a
// phone, a tablet, a browser, or a 16:9 television) beside the platforms or other screens. Above each sit the system it follows and its blend, folded while the blend
// is at theme: four stops, Fine-tune for its seven parts, and See the values for the side-by-side table. A change
// writes breacan.config.ts and rebuilds (POST /api/blend), and every frame draws again.
//
// The bar picks the columns (each platform and Project live), whether every mode shows (the header picks the one mode
// otherwise), the size the browser draws at (phone, tablet or desktop; a phone is always a phone's), and, for a
// component, the states and variants to show. The address holds every choice (route.js), so a reload or a copied link
// opens the same view. Below 48rem the panel is a select and the chips fold away.
//
// Each column holds a frame per mode shown. The frames share studio's origin, so studio pins each to its mode
// (data-theme on its root) and hides the rest of its page, and they scroll together. A frame draws at its size's width,
// scaled to fit its column down to half; past that the columns stack. A screen's frame draws its mode itself
// (?mode=<name>) and shows its whole page; it runs no script (`sandbox` with `allow-same-origin` alone), so studio can
// read it for the inspector but the page can do nothing of its own. A screen with a size of its own keeps its shape,
// scaled to fit both ways. Project live is the project's own pages from its dev server (--dev), another origin, so it
// shows its page as it is.
import { $, layerName, make, region, sourceBadge, status } from "/client/dom.js";
import { go, href, moved } from "/client/route.js";

export const order = 0;
const HIDDEN = "data-studio-hidden";
/** The sizes the bar offers the browser, by the core's names for them (`state.viewports`). */
const SIZE_NAMES = { phone: "Phone", tablet: "Tablet", desktop: "Desktop" };
/** What a screen's size is called in its column's caption. */
const VIEWPORT_NAMES = { ...SIZE_NAMES, tv: "TV" };
// The smallest scale a frame draws at before the columns stack.
const FLOOR = 0.5;
const NARROW = "(max-width: 48rem)";
const VIEWS = ["component", "screen", "preview"];
let route;
let state;

// Each platform's column, in the bar's order.
const platformsOf = (current) => current.columns.map((each) => each.platform);
// A project's own screen's column, `screen:<name>` with the name escaped, so a list of columns splits at its commas.
const SCREEN_COLUMN = "screen:";
/** A project's own screen's frame, as the inspector names it, and as views/inspector/server.ts reads it. */
export const SCREEN_FRAME = "screen.";
const screensOf = (current) => (current.projectScreens ?? []).filter((each) => each.own);
const screenColumn = (screen) => `${SCREEN_COLUMN}${encodeURIComponent(screen.name)}`;
const screenOf = (column) => (column.startsWith(SCREEN_COLUMN) ? screensOf(state).find((each) => screenColumn(each) === column) : undefined);
// The columns a project offers, in the bar's order: each platform's, each of its own screens, then Project live's.
const columnsOf = (current) => [...platformsOf(current), ...screensOf(current).map(screenColumn), ...(current.dev ? ["project"] : [])];
// The columns shown when the route names none: each platform's, or, with no platform on, each screen's.
const defaultColumns = (current) => (platformsOf(current).length ? platformsOf(current) : screensOf(current).map(screenColumn));
const columnOf = (column) => state.columns.find((each) => each.platform === column);
// What a column is called: its platform, its screen's title, or Project live.
const labelOf = (column) => (column === "project" ? "Project live" : screenOf(column)?.title ?? columnOf(column)?.title ?? column);
const previewOf = (name) => state.previews.find((each) => each.name === name);
/** The columns the route shows: a column's own preview in that column alone, else those the route names, else every platform's. */
export const columnsShown = (shown = route) => {
  if (shown?.view === "preview") return [previewOf(shown.name)?.column].filter(Boolean);
  return shown?.cols ? shown.cols.split(",") : defaultColumns(state);
};
/**
 * The frame the inspector reads a column's parts by: the output whose renderer draws it, or a screen's own
 * (`screen.<name>`); none for Project live or a column nothing draws.
 */
export const drawerOf = (column) => { const screen = screenOf(column); return screen ? `${SCREEN_FRAME}${screen.name}` : columnOf(column)?.drawer; };
// The size a column's frame draws at, in CSS px: a screen's own, with its height, else the browser's size for Web or a
// screen that names none, or a phone's. Only a size with a height keeps its shape.
const sizeOf = (column) => {
  const viewport = screenOf(column)?.viewport;
  if (viewport !== undefined) return typeof viewport === "string" ? state.viewports[viewport] : viewport;
  return { width: state.viewports[column === "web" || screenOf(column) ? route?.size ?? "phone" : "phone"].width };
};
const widthOf = (column) => sizeOf(column).width;
// A screen's page in a mode, from the Project place's frames.
const screenAddress = (column, mode) => `/screen/${encodeURIComponent(screenOf(column).name)}/?mode=${encodeURIComponent(mode)}`;
// The device a screen's column draws: a phone, a tablet or a television by its size's name, else a browser.
const deviceOf = (column) => { const viewport = screenOf(column)?.viewport; return ["phone", "tablet", "tv"].includes(viewport) ? viewport : "browser"; };
const modesShown = () => (route.modes === "all" ? state.modes.map((each) => each.name) : [route.mode]);
const casesOf = (name) => state.cases[name] ?? { axes: [], states: [], cases: [] };
// Each chip a component offers: its axes' values, then its states.
const chipsOf = (cases) => [...cases.axes.flatMap((axis) => axis.values), ...cases.states];
// The project's own screens and previews, which the Project place adds (`state.projectItems`); until it does, the
// Project source lists none.
const projectItems = (current) => current.projectItems ?? [];
// The sources the panel filters by: Shared (the spec's own), each column that adds previews or failed to draw, then
// Project.
const sourcesOf = (current) => ["shared", ...platformsOf(current).filter((column) => current.undrawn.includes(column) || current.previews.some((each) => each.column === column)), "project"];

// Preview's own choices from an asked route: those it can show, with defaults left out, and what it could not.
const settleOwn = (current) => (asked) => {
  const missed = [];
  const columns = columnsOf(current);
  const own = {};
  if (asked.cols !== undefined) {
    const named = asked.cols.split(",").filter(Boolean);
    for (const each of named) if (!columns.includes(each)) missed.push(["column", each]);
    const kept = columns.filter((each) => named.includes(each));
    if (kept.length && kept.join() !== defaultColumns(current).join()) own.cols = kept.join(",");
  }
  if (asked.modes !== undefined) {
    if (asked.modes !== "all") missed.push(["mode choice", asked.modes]);
    else if (current.modes.length > 1) own.modes = "all";
  }
  if (asked.size !== undefined) {
    if (!Object.hasOwn(SIZE_NAMES, asked.size)) missed.push(["size", asked.size]);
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
 * Calls `listener(iframe, document, renderer)` each time a column's frame loads (after a build too), and once now
 * for each frame already loaded, so a view can read or mark the frames' pages. `renderer` names the output that drew it;
 * the iframe's `data-mode` names the mode it shows and `data-platform` its column. It returns a function that stops it.
 */
export const onFrameLoad = (listener) => {
  listeners.add(listener);
  for (const iframe of renderFrames()) { const doc = documentOf(iframe); if (doc) listener(iframe, doc, iframe.dataset.renderer); }
  return () => listeners.delete(listener);
};

const renderFrames = () => [...document.querySelectorAll("#frames iframe[data-platform]")];
const visibleFrames = () => renderFrames().filter((each) => !each.closest("[hidden]"));
const documentOf = (iframe) => { try { return iframe.contentDocument?.readyState === "complete" && iframe.contentDocument.body ? iframe.contentDocument : undefined; } catch { return undefined; } };

// The section a frame drew for the choice: a screen's, a component's own section (an instance carries
// data-variant; a section does not), or a column's preview, which only that column's frame has.
const sectionIn = (doc, column) => {
  if (route.view === "screen") return doc.querySelector(`[data-screen="${CSS.escape(route.name)}"]`);
  if (route.view === "component") return doc.querySelector(`[data-component="${CSS.escape(route.name)}"]:not([data-variant])`);
  const preview = previewOf(route.name);
  return preview && preview.column === column ? doc.getElementById(preview.id) : null;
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
  // A screen shows its whole page, in the mode its address names.
  if (!doc || !route || !VIEWS.includes(route.view) || screenOf(iframe.dataset.platform)) return;
  if (state.modes.length > 1) doc.documentElement.dataset.theme = iframe.dataset.mode;
  if (!doc.getElementById("studio-view")) doc.head.append(Object.assign(doc.createElement("style"), { id: "studio-view", textContent: `[${HIDDEN}] { display: none !important; }` }));
  for (const each of doc.querySelectorAll(`[${HIDDEN}]`)) each.removeAttribute(HIDDEN);
  const section = sectionIn(doc, iframe.dataset.platform);
  const figure = iframe.closest("figure");
  // The first frame of a column speaks for it: a component's source shows as a badge from the section's own data.
  if (iframe === figure.querySelector("iframe")) {
    const badge = route.view === "component" && section ? sourceBadge(section, layerName(state.systemOf[iframe.dataset.renderer], state.languages)) : undefined;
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
  // A platform's frame that drew, or failed to, unlike the state last saw it: read the state again, so the panel says so.
  if (!screenOf(iframe.dataset.platform) && doc.body.hasAttribute("data-error") !== state.undrawn.includes(iframe.dataset.platform)) refreshState?.();
  show(iframe);
  iframe.contentWindow.addEventListener("scroll", () => follow(iframe), { passive: true });
  for (const listener of listeners) listener(iframe, doc, iframe.dataset.renderer);
};

// A frame draws at its size's width, scaled down to fit its pane but not below FLOOR, past which its pane scrolls, and
// fills the pane's height. A transform scales it, as CSS zoom would, and keeps a click's point where the page's own hit
// testing finds it. A size with a height keeps its shape: the frame draws at both, scaled to fit the pane both ways,
// and its device hugs it. Seen whole, it may scale below FLOOR, so it never makes the columns stack.
const fit = (iframe) => {
  const viewport = iframe.parentElement;
  const pane = viewport.closest(".pane");
  // A hidden pane has no room to fit; it fits when it shows.
  if (!pane.clientWidth || !pane.clientHeight) return;
  const size = sizeOf(iframe.dataset.platform);
  const draw = (width, height, scale) => {
    iframe.style.inlineSize = `${width}px`;
    iframe.style.blockSize = `${height}px`;
    iframe.style.transform = scale < 1 ? `scale(${scale})` : "";
  };
  if (!size.height) {
    viewport.style.inlineSize = viewport.style.blockSize = "";
    const scale = Math.max(FLOOR, Math.min(1, viewport.clientWidth / size.width));
    return draw(size.width, viewport.clientHeight / scale, scale);
  }
  // The room the device leaves its screen: the pane less its padding and mode line, and the device's border and chrome.
  const device = viewport.parentElement;
  const px = (value) => parseFloat(value) || 0;
  const paneStyle = getComputedStyle(pane);
  const deviceStyle = getComputedStyle(device);
  const chrome = device.querySelector(".chrome");
  const width = pane.clientWidth - px(paneStyle.paddingInlineStart) - px(paneStyle.paddingInlineEnd) - px(deviceStyle.borderInlineStartWidth) - px(deviceStyle.borderInlineEndWidth);
  const height = pane.clientHeight - pane.querySelector(".mode").offsetHeight - px(paneStyle.paddingBlockEnd) - px(deviceStyle.borderBlockStartWidth) - px(deviceStyle.borderBlockEndWidth)
    - (getComputedStyle(chrome).position === "absolute" ? 0 : chrome.offsetHeight) - px(deviceStyle.marginBlockEnd);
  const scale = Math.min(1, width / size.width, height / size.height);
  if (!(scale > 0)) return;
  viewport.style.inlineSize = `${size.width * scale}px`;
  viewport.style.blockSize = `${size.height * scale}px`;
  draw(size.width, size.height, scale);
};
const fitting = new ResizeObserver((entries) => { for (const entry of entries) { const iframe = entry.target.querySelector("iframe[data-platform]"); if (iframe) fit(iframe); } });
// The columns stack as rows when side by side they would scale a frame below FLOOR.
const stack = () => {
  const frames = $("frames");
  const columns = Number(frames.style.getPropertyValue("--columns")) || 1;
  const width = Math.max(state.viewports.phone.width, ...columnsShown().filter((column) => !sizeOf(column).height).map(widthOf));
  frames.toggleAttribute("data-stacked", columns > 1 && frames.clientWidth / columns < width * FLOOR);
};
const stacking = new ResizeObserver(() => stack());

// A column's figure, made the first time the bar shows it and kept after, so its frames never load again.
const columnFigure = (column) => {
  const found = $("frames").querySelector(`figure[data-frame="${CSS.escape(column)}"]`);
  if (found) return found;
  const screen = screenOf(column);
  const caption = make("figcaption", {}, make("strong", { text: labelOf(column) }),
    ...(column === "project" ? [make("span", { class: "address", text: state.dev })]
      : screen ? [make("span", { class: "size", text: sizeText(screen.viewport) })]
        : [make("span", { class: "source" }), make("span", { class: "missing", hidden: true }), make("div", { class: "blend-slot" })]));
  const figure = make("figure", { class: `frame${column === "project" ? " frame--project" : screen ? " frame--screen" : ""}`, "data-frame": column }, caption);
  if (column === "project") figure.append(make("div", { class: "pane" }, make("iframe", { src: state.dev, title: "Project live" })));
  $("frames").append(figure);
  return figure;
};
// A screen's size in its column's caption: its name and its width and height, or that it takes the bar's Size.
const sizeText = (viewport) => {
  if (viewport === undefined) return "At the Size chosen";
  const { width, height } = typeof viewport === "string" ? state.viewports[viewport] : viewport;
  return `${typeof viewport === "string" ? `${VIEWPORT_NAMES[viewport]}, ` : ""}${width} × ${height}`;
};
// A column's pane for its `index`th mode, made when first shown with that mode.
const paneOf = (figure, index, mode) => {
  const panes = figure.querySelectorAll(".pane");
  if (panes[index]) return panes[index];
  const column = figure.dataset.frame;
  const screen = screenOf(column);
  // A screen's frame runs no script: `allow-same-origin` alone lets studio read its page, as it reads a platform's.
  const iframe = make("iframe", { src: screen ? screenAddress(column, mode) : `/platform/${encodeURIComponent(column)}/`, ...(screen && { sandbox: "allow-same-origin" }),
    "data-platform": column, "data-renderer": drawerOf(column), onload: (event) => loaded(event.target) });
  // The device the column runs on, drawn in CSS: a browser's bar for Web, a phone's body for iOS and Android, and for a
  // screen the device its size names.
  const kind = screen ? deviceOf(column) : column === "web" ? "browser" : "phone";
  const device = make("div", { class: "device", "data-device": kind, "data-platform": column, "data-fixed": Boolean(screen && sizeOf(column).height) },
    make("div", { class: "chrome", "aria-hidden": "true" }, ...(kind === "browser" ? [make("span", { class: "dots" }), make("span", { class: "url" })] : [])),
    make("div", { class: "viewport" }, iframe));
  const pane = make("div", { class: "pane" }, make("p", { class: "mode" }), device);
  figure.append(pane);
  fitting.observe(pane);
  return pane;
};

// The panel's lists: Components and Screens, from the spec, each column's previews under its name, and the
// project's own. Below 48rem a select stands in for them, listing the same pages.
const groupsOf = () => {
  const columns = sourcesOf(state).slice(1, -1);
  return [
    { source: "shared", heading: "Components", items: state.components.map((name) => ({ view: "component", name, text: name })) },
    { source: "shared", heading: "Screens", items: state.screens.map((name) => ({ view: "screen", name, text: name })) },
    ...columns.map((column) => ({ source: column, heading: labelOf(column), items: state.previews.filter((each) => each.column === column).map((each) => ({ view: "preview", name: each.name, text: each.title })),
      note: state.undrawn.includes(column) ? "Not drawn. Its column says why." : undefined, empty: "" })),
    { source: "project", heading: "Project", items: projectItems(state), empty: "Your project adds no screens yet." },
  ];
};
let drawnPanel;
const drawPanel = () => {
  const groups = groupsOf();
  const signature = JSON.stringify(groups);
  if (signature === drawnPanel) return;
  drawnPanel = signature;
  const sources = [["", "All"], ["shared", "Shared"], ...sourcesOf(state).slice(1, -1).map((column) => [column, labelOf(column)]), ["project", "Project"]];
  $("library-panel").replaceChildren(
    make("fieldset", { class: "segmented sources" }, make("legend", { text: "Source" }),
      ...sources.map(([value, text]) => make("label", {},
        make("input", { type: "radio", name: "library-from", value, onchange: () => go(route, { from: value || undefined }) }), make("span", { text })))),
    // A column whose last draw failed says so above its list, which keeps the previews it drew before.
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
  drawnCases = undefined;
  fold();
};
// Below 48rem the chips fold away, and above it they always show.
const fold = () => { if ($("bar-fold")) $("bar-fold").open = !matchMedia(NARROW).matches; };
matchMedia(NARROW).addEventListener("change", fold);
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

// A platform's blend, above its column: the system it follows, then, for a system, the four stops, Fine-tune and
// See the values, folded while the blend is at theme. A platform that follows Tartan shows Tartan and
// has no blend. A change writes breacan.config.ts and rebuilds; a refused one says why under the stops.
const STOP_NAMES = { theme: "Theme", branded: "Branded", tinted: "Tinted" };
const PART_NAMES = { colour: "Colour", type: "Type", shape: "Shape", spacing: "Spacing", motion: "Motion", elevation: "Elevation", icons: "Icons" };
let saving;
// A refused change puts back what the control showed with `undo`: a switch flips before its save is answered.
const change = async (column, changes, answer, undo) => {
  if (saving) return;
  saving = column.platform;
  for (const each of document.querySelectorAll(".blend button, .blend input")) each.disabled = true;
  answer.textContent = "";
  try {
    const response = await fetch("/api/blend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform: column.platform, changes }) });
    const said = await response.json();
    if (!response.ok) throw new Error(said.error);
    status(`Saved ${column.title}'s blend.`);
  } catch (error) {
    answer.textContent = error.message;
    undo?.();
  } finally {
    saving = undefined;
    for (const each of document.querySelectorAll(".blend button, .blend input")) each.disabled = false;
    await refreshState?.();
  }
};
// The platforms whose seven parts are open: a change redraws the blend, and the parts stay open for the next one.
const tuning = new Set();
const blendOf = (column) => {
  const follows = make("span", { class: "follows", text: `Follows ${column.name}` });
  if (!column.blend) return make("div", { class: "blend", "data-platform": column.platform }, follows);
  const { blend } = column;
  if (blend.error) return make("div", { class: "blend", "data-platform": column.platform }, follows, make("div", { class: "problem", role: "alert", text: blend.error }));
  const nameOf = (stop) => STOP_NAMES[stop] ?? column.system;
  const answer = make("div", { class: "answer", role: "alert" });
  const parts = make("ul", { class: "parts", id: `parts-${column.platform}`, hidden: !tuning.has(column.platform) }, ...Object.entries(blend.parts).map(([part, taken]) => make("li", {},
    make("label", {}, make("input", { type: "checkbox", role: "switch", checked: taken, "data-part": part, onchange: ({ currentTarget: box }) => change(column, [`${part}=${box.checked ? column.follows : "theme"}`], answer, () => { box.checked = !box.checked; }) }),
      make("span", { text: PART_NAMES[part] ?? part }), make("span", { class: "to", text: taken ? column.system : "Theme" })))));
  const tune = make("button", { type: "button", class: "link", "aria-expanded": String(!parts.hidden), "aria-controls": parts.id, text: "Fine-tune", onclick: () => {
    parts.hidden = !parts.hidden;
    tune.setAttribute("aria-expanded", String(!parts.hidden));
    if (parts.hidden) tuning.delete(column.platform); else tuning.add(column.platform);
  } });
  return make("details", { class: "blend", "data-platform": column.platform, open: blend.stop !== "theme" || blend.tuned },
    make("summary", {}, follows, make("span", { class: "stop", text: `${nameOf(blend.stop)}${blend.tuned ? ", fine-tuned" : ""}` })),
    make("div", { class: "stops", role: "group", "aria-label": `${column.title} blend` },
      ...blend.stops.map((stop) => make("button", { type: "button", "data-stop": stop, "aria-pressed": String(stop === blend.stop && !blend.tuned), text: nameOf(stop), onclick: () => change(column, [stop], answer) }))),
    answer,
    make("div", { class: "more" }, tune, make("button", { type: "button", class: "link", text: "See the values", onclick: () => openValues(column) })),
    parts);
};
// Redraws a column's blend only when it changed, so a redraw never takes the focus from a stop.
const drawBlend = (figure, column) => {
  const slot = figure.querySelector(".blend-slot");
  const found = columnOf(column);
  if (!slot || !found) return;
  const signature = JSON.stringify([found.system, found.blend]);
  if (slot.dataset.signature === signature) return;
  slot.dataset.signature = signature;
  slot.replaceChildren(blendOf(found));
};

// See the values: the side-by-side table of the system a column follows, in the header's mode. For each role the
// system sets, the theme's value, the system's value, where the system's value comes from, and which one the platform
// takes, by the part its blend moves.
const valueOf = (kind, text) => (text === undefined ? make("span", { class: "none", text: "None" })
  : make("span", { class: "value" }, kind === "color" ? make("span", { class: "swatch", style: `background: ${text}`, "aria-hidden": "true" }) : undefined, make("code", { text })));
const valuesDialog = () => $("blend-values") ?? document.body.appendChild(make("dialog", { id: "blend-values", class: "blend-values", "aria-labelledby": "blend-values-heading" }));
const openValues = async (column) => {
  const dialog = valuesDialog();
  const close = make("button", { type: "button", class: "close", text: "Close", onclick: () => dialog.close() });
  const heading = make("h2", { id: "blend-values-heading", text: `${column.title}: the theme beside ${column.system}` });
  dialog.replaceChildren(make("div", { class: "head" }, heading, close), make("p", { text: "Reading the values." }));
  if (!dialog.open) dialog.showModal();
  let table;
  try {
    const response = await fetch(`/api/blend?platform=${encodeURIComponent(column.platform)}`);
    table = await response.json();
    if (!response.ok) throw new Error(table.error);
  } catch (error) {
    dialog.replaceChildren(make("div", { class: "head" }, heading, close), make("p", { class: "problem", role: "alert", text: error.message }));
    return;
  }
  const mode = table.modes.includes(route.mode) ? route.mode : table.modes[0];
  const parts = columnOf(column.platform)?.blend?.parts ?? {};
  dialog.replaceChildren(make("div", { class: "head" }, heading, close),
    make("p", { class: "lede", text: `In the ${mode} mode.` }),
    ...(table.sourcesError ? [make("p", { class: "problem", role: "status", text: `Where the theme's values come from cannot be read: ${table.sourcesError}` })] : []),
    ...table.parts.map((group) => make("section", { class: "part", "aria-labelledby": `values-${group.part}` },
      make("h3", { id: `values-${group.part}`, text: PART_NAMES[group.part] ?? group.part }),
      make("table", {},
        make("thead", {}, make("tr", {}, make("th", { scope: "col", text: "Role" }), make("th", { scope: "col", text: "Theme" }), make("th", { scope: "col", text: column.system }), make("th", { scope: "col", text: `${column.title} takes` }))),
        make("tbody", {}, ...group.rows.map((row) => {
          const shown = row.values[mode] ?? {};
          return make("tr", { "data-role": row.path },
            make("th", { scope: "row" }, make("code", { text: row.path })),
            make("td", {}, valueOf(row.kind, shown.theme), shown.themeFrom && make("span", { class: "from", text: shown.themeFrom })),
            make("td", {}, valueOf(row.kind, shown.system), make("span", { class: "from", text: row.source })),
            make("td", { class: "takes", text: parts[row.part] ? column.system : "Theme" }));
        }))))));
};

let drawnColumns;
export const draw = (next, refresh) => {
  state = next;
  refreshState = refresh;
  const section = region("library", "main", { "aria-label": "Preview" });
  // While theme.toml does not build, a frame that drew before keeps that page.
  const kept = state.kept.length ? make("p", { class: "kept", role: "note", text: "theme.toml does not build. The frames show the last build that worked." }) : undefined;
  if (!section.childElementCount) {
    section.append(make("nav", { class: "library-panel", id: "library-panel", "aria-label": "Preview pages" }),
      make("div", { class: "work" }, make("form", { class: "compare-bar", id: "compare-bar", "aria-label": "Compare", onsubmit: (event) => event.preventDefault() }),
        make("div", { class: "frames", id: "frames" })));
    stacking.observe($("frames"));
  }
  // The bar's columns follow the platforms that are on, which the config can change while studio runs.
  if (columnsOf(state).join() !== drawnColumns) { drawnColumns = columnsOf(state).join(); drawBar(); }
  section.querySelector(".none")?.remove();
  if (state.columnsError) $("frames").append(make("p", { class: "none problem", role: "alert", text: `The platforms cannot be read: ${state.columnsError}` }));
  else if (!columnsOf(state).length) $("frames").append(make("p", { class: "none", text: "No platform is on yet. Add what you build with, such as breacan/web for a web page, to see the theme here." }));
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
  // A column's own preview shows in that column alone, and the bar says why in place of the columns.
  const preview = route.view === "preview" && previewOf(route.name);
  $("bar-cols")?.toggleAttribute("hidden", Boolean(preview));
  $("bar-only").hidden = !preview;
  $("bar-only").textContent = preview ? `Only ${labelOf(preview.column)} has ${preview.title}.` : "";
  for (const input of document.querySelectorAll('input[name="library-cols"]')) {
    input.checked = columns.includes(input.value);
    // The last column ticked stays: Preview always shows one.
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
    drawBlend(figure, column);
    figure.hidden = false;
    figure.style.order = String(order.indexOf(column));
    if (column === "project") continue;
    modes.forEach((mode, index) => {
      const pane = paneOf(figure, index, mode);
      const iframe = pane.querySelector("iframe");
      // A screen draws its mode itself, so its frame loads the page for the mode the pane shows.
      if (screenOf(column) && iframe.getAttribute("src") !== screenAddress(column, mode)) iframe.src = screenAddress(column, mode);
      // A blend can change which output draws the column; the next load draws with it.
      if (drawerOf(column)) iframe.dataset.renderer = drawerOf(column); else delete iframe.dataset.renderer;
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

/** Reloads every column's frame, after a build; each shows the route again once it loads. */
export const reload = () => { for (const iframe of renderFrames()) iframe.contentWindow.location.reload(); };
