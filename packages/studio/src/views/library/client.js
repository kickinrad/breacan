// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Components and Screens: two dedicated far-left places sharing Studio's frame canvas and toolbar.
// - `Components` (`place: "components"`): the spec's 15 components plus deduplicated platform previews (such as
//   Material's elevation across Web and Android), compared across platform columns with blend controls and state chips.
// - `Screens` (`place: "screens"`): the project's own app screens grouped by addon (Porchlight, Skylight, ...) plus the
//   kit's template screens, with a context-aware toolbar (Size or fixed dimensions, Both modes, `+ Compare`, `Inspect`).
import { $, layerName, make, region, sourceBadge, status } from "/client/dom.js";
import { go, href, moved } from "/client/route.js";

export const order = 0;
const HIDDEN = "data-studio-hidden";
/** The sizes the bar offers the browser, by the core's names for them (`state.viewports`). */
const SIZE_NAMES = { phone: "Phone", tablet: "Tablet", desktop: "Desktop" };
/** What a screen's size is called in its column's caption. */
const VIEWPORT_NAMES = { ...SIZE_NAMES, tv: "TV" };
// The smallest scale a platform frame draws at before platform columns stack.
const FLOOR = 0.5;
const NARROW = "(max-width: 48rem)";
const COMPONENT_VIEWS = ["component", "preview"];
const SCREEN_VIEWS = ["app", "screen"];
const VIEWS = [...COMPONENT_VIEWS, ...SCREEN_VIEWS];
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
const screenOf = (column) => (column?.startsWith(SCREEN_COLUMN) ? screensOf(state).find((each) => screenColumn(each) === column) : undefined);
// The platform columns offered in the horizontal platform bar (app screens live in Screens and Compare popover).
const platformColumnsOf = (current) => [...platformsOf(current), ...(current.dev ? ["project"] : [])];
// Every valid column value accepted in `cols` (platforms, app screens for side-by-side compare, and Project live).
const columnsOf = (current) => [...platformsOf(current), ...screensOf(current).map(screenColumn), ...(current.dev ? ["project"] : [])];
// The columns shown when `view` is component/screen and the route names none: each platform's, or each screen's.
const defaultColumns = (current) => (platformsOf(current).length ? platformsOf(current) : screensOf(current).map(screenColumn));
const columnOf = (column) => state.columns.find((each) => each.platform === column);
// Human-readable group name from an addon id: "porchlight-screens" -> "Porchlight", "skylight-screens" -> "Skylight".
const addonLabel = (addon) => {
  if (!addon) return "Project";
  const base = addon.replace(/-(?:screens|addon|studio)$/i, "").replace(/^@[^/]+\//, "");
  return base.split(/[-_]+/).filter(Boolean).map((part) => `${part[0].toUpperCase()}${part.slice(1)}`).join(" ") || "Project";
};
// Shorten a screen's title inside its addon group when it already begins with that group's name ("Porchlight — Home" -> "Home").
const shortTitle = (title, group) => {
  const escaped = group.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const stripped = title.replace(new RegExp(`^${escaped}\\s*(?:—|–|-|:)\\s*`, "i"), "");
  return stripped || title;
};
// Group project screens by addon, preserving declaration order.
const screenGroupsOf = (current) => {
  const screens = screensOf(current);
  if (!screens.length) return [];
  const byAddon = new Map();
  for (const screen of screens) {
    const key = screen.addon ?? "";
    if (!byAddon.has(key)) byAddon.set(key, []);
    byAddon.get(key).push(screen);
  }
  return [...byAddon.entries()].map(([addon, list]) => {
    const heading = addonLabel(addon);
    return {
      addon,
      heading,
      items: list.map((screen) => ({
        view: "app",
        name: screen.name,
        text: shortTitle(screen.title, heading),
        title: screen.title,
        column: screenColumn(screen),
      })),
    };
  });
};
// Group platform previews by section id (e.g. Web's and Android's `#elevation` merge into one `elevation` entry).
const previewGroupsOf = (current) => {
  const byId = new Map();
  for (const each of current.previews) {
    if (!byId.has(each.id)) byId.set(each.id, { id: each.id, title: each.title, columns: [], items: [] });
    const group = byId.get(each.id);
    if (!group.columns.includes(each.column)) group.columns.push(each.column);
    group.items.push(each);
  }
  return [...byId.values()];
};
const previewGroupOf = (name, current = state) => previewGroupsOf(current).find((each) => each.id === name);
const previewOf = (name, current = state) => current.previews.find((each) => each.name === name);
// What a column is called: its platform, its screen's title, or Project live.
const labelOf = (column) => (column === "project" ? "Project live" : screenOf(column)?.title ?? columnOf(column)?.title ?? column);
/** The columns the route shows: an app screen with any compared extras, a preview's platforms, else `cols` or platforms. */
export const columnsShown = (shown = route) => {
  if (shown?.view === "preview") {
    const single = previewOf(shown.name);
    if (single) return [single.column];
    const group = previewGroupOf(shown.name);
    if (!group) return [];
    if (shown.cols) {
      const kept = shown.cols.split(",").filter((each) => group.columns.includes(each));
      if (kept.length) return kept;
    }
    return group.columns;
  }
  if (shown?.view === "app") {
    const primary = `${SCREEN_COLUMN}${encodeURIComponent(shown.name)}`;
    const extras = shown.cols ? shown.cols.split(",").filter((each) => each && each !== primary) : [];
    return [primary, ...extras];
  }
  return shown?.cols ? shown.cols.split(",") : defaultColumns(state);
};
/**
 * The frame the inspector reads a column's parts by: the output whose renderer draws it, or a screen's own
 * (`screen.<name>`); none for Project live or a column nothing draws.
 */
export const drawerOf = (column) => { const screen = screenOf(column); return screen ? `${SCREEN_FRAME}${screen.name}` : columnOf(column)?.drawer; };
// The active Size choice: app screens default to desktop so full dashboards open cleanly; components default to phone.
const defaultSize = (view = route?.view) => (view === "app" ? "desktop" : "phone");
const activeSize = (shown = route) => shown?.size ?? defaultSize(shown?.view);
// The size a column's frame draws at, in CSS px: a screen's own, with its height, else the chosen Size for Web or a
// responsive screen, or a phone's for iOS/Android. Only a size with a height keeps its shape.
const sizeOf = (column) => {
  const viewport = screenOf(column)?.viewport;
  if (viewport !== undefined) return typeof viewport === "string" ? state.viewports[viewport] : viewport;
  const pick = column === "web" || screenOf(column) ? activeSize() : "phone";
  return { width: state.viewports[pick].width };
};
const widthOf = (column) => sizeOf(column).width;
const isResponsive = (column) => column === "web" || (Boolean(screenOf(column)) && screenOf(column).viewport === undefined);
// A screen's page in a mode, from the Project place's frames.
const screenAddress = (column, mode) => `/screen/${encodeURIComponent(screenOf(column).name)}/?mode=${encodeURIComponent(mode)}`;
// The device a column draws: fixed screen viewport, responsive screen matching Phone/Tablet/Desktop, browser for Web, phone for iOS/Android.
const deviceOf = (column) => {
  const screen = screenOf(column);
  if (screen) {
    if (screen.viewport !== undefined) return ["phone", "tablet", "tv"].includes(screen.viewport) ? screen.viewport : "browser";
    const sz = activeSize();
    return sz === "desktop" ? "browser" : sz;
  }
  return column === "web" ? "browser" : "phone";
};
const modesShown = () => (route.modes === "all" ? state.modes.map((each) => each.name) : [route.mode]);
const casesOf = (name) => state.cases[name] ?? { axes: [], states: [], cases: [] };
// Each chip a component offers: its axes' values, then its states.
const chipsOf = (cases) => [...cases.axes.flatMap((axis) => axis.values), ...cases.states];

// Own choices from an asked route: those it can show, with defaults left out, and what it could not.
const settleOwn = (current) => (asked) => {
  const missed = [];
  const columns = columnsOf(current);
  const own = {};
  if (asked.cols !== undefined) {
    const named = asked.cols.split(",").filter(Boolean);
    for (const each of named) if (!columns.includes(each)) missed.push(["column", each]);
    const primary = asked.view === "app" && asked.name ? `${SCREEN_COLUMN}${encodeURIComponent(asked.name)}` : undefined;
    const kept = columns.filter((each) => named.includes(each) && each !== primary);
    if (asked.view === "app") {
      if (kept.length) own.cols = kept.join(",");
    } else if (asked.view === "preview") {
      const group = previewGroupOf(asked.name, current);
      if (group) {
        const previewKept = kept.filter((each) => group.columns.includes(each));
        if (previewKept.length && previewKept.join() !== group.columns.join()) own.cols = previewKept.join(",");
      }
    } else if (kept.length && kept.join() !== defaultColumns(current).join()) {
      own.cols = kept.join(",");
    }
  }
  if (asked.modes !== undefined) {
    if (asked.modes !== "all") missed.push(["mode choice", asked.modes]);
    else if (current.modes.length > 1) own.modes = "all";
  }
  if (asked.size !== undefined) {
    if (!Object.hasOwn(SIZE_NAMES, asked.size)) missed.push(["size", asked.size]);
    else if (asked.size !== defaultSize(asked.view)) own.size = asked.size;
  }
  if (asked.show !== undefined && asked.view === "component") {
    const named = asked.show.split(",");
    const kept = chipsOf(current.cases[asked.name] ?? { axes: [], states: [] }).filter((each) => named.includes(each));
    if (kept.length) own.show = kept.join(",");
  }
  return { route: own, missed };
};

export const pages = (current) => {
  const settle = settleOwn(current);
  const previewNames = [...new Set([...previewGroupsOf(current).map((each) => each.id), ...current.previews.map((each) => each.name)])];
  return [
    { view: "component", place: "components", noun: "component", names: current.components, listed: false, settle },
    { view: "preview", place: "components", noun: "preview", names: previewNames, listed: false, settle },
    { view: "app", place: "screens", noun: "screen", names: screensOf(current).map((each) => each.name), listed: false, settle },
    { view: "screen", place: "screens", noun: "screen", names: current.screens, listed: false, settle },
  ];
};

const listeners = new Set();
export const onFrameLoad = (listener) => {
  listeners.add(listener);
  for (const iframe of renderFrames()) { const doc = documentOf(iframe); if (doc) listener(iframe, doc, iframe.dataset.renderer); }
  return () => listeners.delete(listener);
};

// Re-fit every visible frame (e.g. when the inspector collapses or expands and changes canvas width).
export const refit = () => {
  stack();
  for (const iframe of renderFrames()) fit(iframe);
};

const renderFrames = () => [...document.querySelectorAll("#frames iframe[data-platform]")];
const visibleFrames = () => renderFrames().filter((each) => !each.closest("[hidden]"));
const documentOf = (iframe) => { try { return iframe.contentDocument?.readyState === "complete" && iframe.contentDocument.body && iframe.contentDocument.location?.href !== "about:blank" ? iframe.contentDocument : undefined; } catch { return undefined; } };

// The section a frame drew for the choice: a screen's, a component's own section, or a platform preview's section.
const sectionIn = (doc, column) => {
  if (route.view === "screen") return doc.querySelector(`[data-screen="${CSS.escape(route.name)}"]`);
  if (route.view === "component") return doc.querySelector(`[data-component="${CSS.escape(route.name)}"]:not([data-variant])`);
  const single = previewOf(route.name);
  if (single) return single.column === column ? doc.getElementById(single.id) : null;
  const group = previewGroupOf(route.name);
  const match = group?.items.find((each) => each.column === column);
  return match ? doc.getElementById(match.id) : null;
};

const passes = (each, chosen, cases) => cases.axes.every((axis) => {
  const picked = axis.values.filter((value) => chosen.includes(value));
  return !picked.length || picked.includes(each.values[axis.name]);
}) && (((picked) => !picked.length || picked.includes(each.state))(cases.states.filter((value) => chosen.includes(value))));

const show = (iframe) => {
  const doc = documentOf(iframe);
  if (!doc || !route || !VIEWS.includes(route.view) || screenOf(iframe.dataset.platform)) return;
  if (state.modes.length > 1) doc.documentElement.dataset.theme = iframe.dataset.mode;
  if (!doc.getElementById("studio-view")) doc.head.append(Object.assign(doc.createElement("style"), { id: "studio-view", textContent: `[${HIDDEN}] { display: none !important; }` }));
  for (const each of doc.querySelectorAll(`[${HIDDEN}]`)) each.removeAttribute(HIDDEN);
  const section = sectionIn(doc, iframe.dataset.platform);
  const figure = iframe.closest("figure");
  if (iframe === figure.querySelector("iframe")) {
    const badge = route.view === "component" && section ? sourceBadge(section, layerName(state.systemOf[iframe.dataset.renderer], state.languages)) : undefined;
    figure.querySelector(".source").replaceChildren(...(badge ? [badge] : []));
    const note = figure.querySelector(".missing");
    note.hidden = Boolean(section) || doc.body.hasAttribute("data-error");
    note.textContent = note.hidden ? "" : `No ${route.name} here`;
  }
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
  if (!screenOf(iframe.dataset.platform) && doc.body.hasAttribute("data-error") !== state.undrawn.includes(iframe.dataset.platform)) refreshState?.();
  show(iframe);
  iframe.contentWindow.addEventListener("scroll", () => follow(iframe), { passive: true });
  for (const listener of listeners) listener(iframe, doc, iframe.dataset.renderer);
};

const fit = (iframe) => {
  const viewport = iframe.parentElement;
  const device = viewport.parentElement;
  const pane = viewport.closest(".pane");
  if (!pane || !pane.clientWidth || !pane.clientHeight) return;
  const column = iframe.dataset.platform;
  const screen = screenOf(column);
  const size = sizeOf(column);
  const px = (value) => parseFloat(value) || 0;
  const paneStyle = getComputedStyle(pane);
  const deviceStyle = getComputedStyle(device);
  const chrome = device.querySelector(".chrome");
  const chromeH = chrome && getComputedStyle(chrome).display !== "none" && getComputedStyle(chrome).position !== "absolute" ? chrome.offsetHeight : 0;
  const availW = pane.clientWidth - px(paneStyle.paddingInlineStart) - px(paneStyle.paddingInlineEnd) - px(deviceStyle.borderInlineStartWidth) - px(deviceStyle.borderInlineEndWidth);
  const availH = pane.clientHeight - pane.querySelector(".mode").offsetHeight - px(paneStyle.paddingBlockEnd) - px(deviceStyle.borderBlockStartWidth) - px(deviceStyle.borderBlockEndWidth) - chromeH - px(deviceStyle.marginBlockEnd);
  if (!(availW > 0) || !(availH > 0)) return;
  const draw = (width, height, scale) => {
    iframe.style.inlineSize = `${width}px`;
    iframe.style.blockSize = `${height}px`;
    iframe.style.transform = scale < 1 ? `scale(${scale})` : "";
  };
  if (!size.height) {
    if (screen) {
      const scale = Math.min(1, availW / size.width);
      viewport.style.inlineSize = `${Math.floor(size.width * scale)}px`;
      viewport.style.blockSize = "";
      return draw(size.width, Math.ceil(availH / scale), scale);
    }
    viewport.style.inlineSize = viewport.style.blockSize = "";
    const scale = Math.max(FLOOR, Math.min(1, viewport.clientWidth / size.width));
    return draw(size.width, viewport.clientHeight / scale, scale);
  }
  const scale = Math.min(1, availW / size.width, availH / size.height);
  if (!(scale > 0)) return;
  viewport.style.inlineSize = `${size.width * scale}px`;
  viewport.style.blockSize = `${size.height * scale}px`;
  draw(size.width, size.height, scale);
};
const fitting = new ResizeObserver((entries) => { for (const entry of entries) { const iframe = entry.target.querySelector("iframe[data-platform]"); if (iframe) fit(iframe); } });
const stack = () => {
  const frames = $("frames");
  if (!frames) return;
  const columns = Number(frames.style.getPropertyValue("--columns")) || 1;
  const unfixed = columnsShown().filter((column) => !sizeOf(column).height && !screenOf(column));
  const width = unfixed.length ? Math.max(state.viewports.phone.width, ...unfixed.map(widthOf)) : 0;
  frames.toggleAttribute("data-stacked", Boolean(width) && columns > 1 && frames.clientWidth / columns < width * FLOOR);
};
const stacking = new ResizeObserver(() => stack());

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
const sizeText = (viewport) => {
  if (viewport === undefined) {
    const sz = activeSize();
    return `${SIZE_NAMES[sz]}, ${state.viewports[sz].width}px`;
  }
  const { width, height } = typeof viewport === "string" ? state.viewports[viewport] : viewport;
  return `${typeof viewport === "string" ? `${VIEWPORT_NAMES[viewport]}, ` : ""}${width} × ${height}`;
};
const paneOf = (figure, index, mode) => {
  const panes = figure.querySelectorAll(".pane");
  if (panes[index]) return panes[index];
  const column = figure.dataset.frame;
  const screen = screenOf(column);
  const iframe = make("iframe", { src: screen ? screenAddress(column, mode) : `/platform/${encodeURIComponent(column)}/`, ...(screen && { sandbox: "allow-same-origin" }),
    "data-platform": column, "data-renderer": drawerOf(column), onload: (event) => loaded(event.target) });
  const kind = deviceOf(column);
  const device = make("div", { class: "device", "data-device": kind, "data-platform": column, "data-fixed": Boolean(screen && sizeOf(column).height), "data-responsive-screen": Boolean(screen && !sizeOf(column).height) },
    make("div", { class: "chrome", "aria-hidden": "true" }, make("span", { class: "dots" }), make("span", { class: "url" })),
    make("div", { class: "viewport" }, iframe));
  const pane = make("div", { class: "pane" }, make("p", { class: "mode" }), device);
  figure.append(pane);
  fitting.observe(pane);
  return pane;
};

// The panel lists ONLY the current place's groups:
// - Components place: Components (15) + deduplicated Platform previews (e.g. `elevation` across Web & Android).
// - Screens place: App screen groups by addon (open) + Kit templates (collapsed when app screens exist).
const groupsForPlace = (place) => {
  if (place === "screens") {
    const appGroups = screenGroupsOf(state).map(({ heading, items }) => ({
      kind: "app",
      heading,
      count: items.length,
      open: true,
      items: items.map(({ view, name, text }) => ({ view, name, text })),
    }));
    return [
      ...appGroups,
      {
        kind: "templates",
        heading: "Kit templates",
        count: state.screens.length,
        open: appGroups.length === 0,
        items: state.screens.map((name) => ({ view: "screen", name, text: name })),
      },
    ];
  }
  const previews = previewGroupsOf(state);
  const undrawnNames = state.undrawn.map(labelOf);
  return [
    {
      kind: "components",
      heading: "Components",
      count: state.components.length,
      open: true,
      items: state.components.map((name) => ({ view: "component", name, text: name })),
    },
    ...(previews.length || undrawnNames.length ? [{
      kind: "platform",
      heading: "Platform",
      count: previews.length || undefined,
      open: true,
      note: undrawnNames.length ? `${undrawnNames.join(", ")} not drawn. Its column says why.` : undefined,
      items: previews.map((group) => ({
        view: "preview",
        name: group.id,
        text: group.title,
        meta: group.columns.map(labelOf).join(" · "),
      })),
    }] : []),
  ];
};

let drawnPanel;
const drawPanel = (place) => {
  const groups = groupsForPlace(place);
  const signature = `${place}|${JSON.stringify(groups)}`;
  if (signature === drawnPanel) return;
  drawnPanel = signature;
  $("library-panel").replaceChildren(
    ...groups.map(({ kind, heading, count, open, items, note }) => make("details", { class: "group", "data-group": kind, ...(open && { open: true }) },
      make("summary", {}, make("h2", { text: heading }), count !== undefined && make("span", { class: "count", text: String(count) })),
      note && make("p", { class: "group-note", text: note }),
      items.length > 0 && make("ul", {}, ...items.map(({ view, name, text, meta }) => make("li", {},
        make("a", { "data-view": view, "data-name": name }, make("span", { text }), meta && make("span", { class: "meta", text: meta }))))))),
    make("label", { class: "pick" }, make("span", { text: place === "screens" ? "Screen" : "Component" }),
      make("select", { id: "library-pick", onchange: (event) => { const [view, name] = event.target.value.split(" "); go(route, { view, name }); } },
        ...groups.filter(({ items }) => items.length).map(({ heading, items }) => make("optgroup", { label: heading },
          ...items.map(({ view, name, text }) => make("option", { value: `${view} ${name}`, text })))))));
};

const choice = (type, name, value, text, onchange) => make("label", {}, make("input", { type, name, id: `${name}-${value}`, value, onchange }), make("span", { text }));
const drawComparePopover = () => {
  const groups = screenGroupsOf(state);
  const platforms = platformColumnsOf(state);
  if (!groups.length) return undefined;
  const toggleCol = (col) => () => {
    const shown = columnsShown();
    const primary = route.view === "app" ? `${SCREEN_COLUMN}${encodeURIComponent(route.name)}` : undefined;
    const next = shown.includes(col) ? shown.filter((each) => each !== col) : [...shown, col];
    const filtered = primary ? next.filter((each) => each !== primary) : next;
    go(route, { cols: filtered.length ? filtered.join(",") : undefined });
  };
  return make("details", { class: "compare-picker", id: "bar-compare" },
    make("summary", { id: "bar-compare-summary", text: "+ Compare" }),
    make("div", { class: "compare-menu", role: "group", "aria-label": "Compare side by side" },
      make("div", { class: "compare-menu__head" },
        make("span", { text: "Compare side by side" }),
        make("button", { type: "button", class: "link", id: "bar-compare-clear", text: "Clear", onclick: () => go(route, { cols: undefined }) })),
      ...groups.map(({ heading, items }) => make("div", { class: "compare-group" },
        make("h3", { text: heading }),
        make("ul", {}, ...items.map((item) => make("li", {},
          make("label", {},
            make("input", { type: "checkbox", name: "compare-col", value: item.column, onchange: toggleCol(item.column) }),
            make("span", { text: item.text }))))))),
      platforms.length > 0 && make("div", { class: "compare-group", "data-compare-platforms": "" },
        make("h3", { text: "Platforms" }),
        make("ul", {}, ...platforms.map((platform) => make("li", {},
          make("label", {},
            make("input", { type: "checkbox", name: "compare-col", value: platform, onchange: toggleCol(platform) }),
            make("span", { text: labelOf(platform) }))))))));
};
const drawBar = () => {
  const platforms = platformColumnsOf(state);
  const pick = () => {
    const ticked = [...$("bar-cols").querySelectorAll("input:checked")].map((each) => each.value);
    const extraScreens = (route.cols ? route.cols.split(",") : []).filter((each) => each.startsWith(SCREEN_COLUMN));
    const combined = [...ticked, ...extraScreens];
    if (combined.length) go(route, { cols: combined.join(",") });
  };
  const compare = drawComparePopover();
  $("compare-bar").replaceChildren(...[
    platforms.length > 1 && make("fieldset", { class: "segmented", id: "bar-cols" }, make("legend", { text: "Columns" }),
      ...platforms.map((column) => choice("checkbox", "library-cols", column, labelOf(column), pick))),
    make("p", { class: "only", id: "bar-only", hidden: true }),
    state.modes.length > 1 && make("fieldset", { class: "segmented", id: "bar-modes" }, make("legend", { text: "Modes" }),
      choice("checkbox", "library-modes", "all", state.modes.length === 2 ? "Both modes" : "All modes", (event) => go(route, { modes: event.target.checked ? "all" : undefined }))),
    make("fieldset", { class: "segmented", id: "bar-size" }, make("legend", { text: "Size" }),
      ...Object.entries(SIZE_NAMES).map(([size, text]) => choice("radio", "library-size", size, text, () => go(route, { size: size === defaultSize() ? undefined : size })))),
    make("span", { class: "size-note", id: "bar-size-fixed", hidden: true }),
    compare,
    make("button", { type: "button", class: "inspect-toggle", id: "bar-inspect", "aria-pressed": "false", text: "Inspect", onclick: () => window.dispatchEvent(new CustomEvent("studio-toggle-inspector")) }),
    make("details", { class: "cases", id: "bar-fold", open: true }, make("summary", { text: "States and variants" }), make("div", { class: "chip-groups", id: "bar-cases" }))].filter(Boolean));
  if (!drawBar.bound) {
    drawBar.bound = true;
    document.addEventListener("click", (event) => {
      const picker = $("bar-compare");
      if (picker?.open && !picker.contains(event.target)) picker.open = false;
    });
  }
  drawnCases = undefined;
  fold();
};
const fold = () => { if ($("bar-fold")) $("bar-fold").open = !matchMedia(NARROW).matches; };
matchMedia(NARROW).addEventListener("change", fold);
let drawnCases;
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
  const chips = (heading, names, axis) => make("div", { class: "chips", role: "group", "aria-label": heading, "data-axis": axis },
    make("span", { class: "legend", "aria-hidden": "true", text: heading }), ...names.map((name) => chip(name, name, toggle(name))));
  $("bar-cases").replaceChildren(...(key ? [
    chip("", "All", () => go(route, { show: undefined })),
    ...axes.map((axis) => chips(`${axis.name[0].toUpperCase()}${axis.name.slice(1)}`, axis.values, axis.name)),
    chips("State", states),
  ] : []));
};

const STOP_NAMES = { theme: "Theme", branded: "Branded", tinted: "Tinted" };
const PART_NAMES = { colour: "Colour", type: "Type", shape: "Shape", spacing: "Spacing", motion: "Motion", elevation: "Elevation", icons: "Icons" };
let saving;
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
const drawBlend = (figure, column) => {
  const slot = figure.querySelector(".blend-slot");
  const found = columnOf(column);
  if (!slot || !found) return;
  const signature = JSON.stringify([found.system, found.blend]);
  if (slot.dataset.signature === signature) return;
  slot.dataset.signature = signature;
  slot.replaceChildren(blendOf(found));
};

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
  const kept = state.kept.length ? make("p", { class: "kept", role: "note", text: "theme.toml does not build. The frames show the last build that worked." }) : undefined;
  if (!section.childElementCount) {
    section.append(make("nav", { class: "library-panel", id: "library-panel", "aria-label": "Preview pages" }),
      make("div", { class: "work" }, make("form", { class: "compare-bar", id: "compare-bar", "aria-label": "Compare", onsubmit: (event) => event.preventDefault() }),
        make("div", { class: "frames", id: "frames" })));
    stacking.observe($("frames"));
  }
  const barSignature = `${columnsOf(state).join()}|${screensOf(state).map((s) => `${s.addon ?? ""}:${s.name}:${s.title}`).join()}`;
  if (barSignature !== drawnColumns) { drawnColumns = barSignature; drawBar(); }
  section.querySelector(".none")?.remove();
  if (state.columnsError) $("frames").append(make("p", { class: "none problem", role: "alert", text: `The platforms cannot be read: ${state.columnsError}` }));
  else if (!columnsOf(state).length) $("frames").append(make("p", { class: "none", text: "No platform is on yet. Add what you build with, such as breacan/web for a web page, to see the theme here." }));
  section.querySelector(".kept")?.remove();
  if (kept) $("compare-bar").after(kept);
  // Panel redraws in update() with the active place (`components` vs `screens`).
  drawnPanel = undefined;
};

export const update = (next, page) => {
  route = next;
  const shown = VIEWS.includes(page.view);
  $("library").hidden = !shown;
  if (!shown) return;
  const place = SCREEN_VIEWS.includes(route.view) ? "screens" : "components";
  drawPanel(place);
  const isApp = route.view === "app";
  const singlePreview = route.view === "preview" ? previewOf(route.name) : undefined;
  const groupPreview = route.view === "preview" && !singlePreview ? previewGroupOf(route.name) : undefined;
  // Mark active item in the left panel (also highlight unified `elevation` link when viewing `android.elevation`).
  const activePreviewId = singlePreview?.id ?? route.name;
  for (const link of $("library-panel").querySelectorAll("a")) {
    const target = { view: link.dataset.view, name: link.dataset.name };
    link.href = href(moved(route, target));
    const current = link.dataset.view === route.view && (link.dataset.name === route.name || (route.view === "preview" && link.dataset.name === activePreviewId));
    if (current) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
  }
  const pickSelect = $("library-pick");
  if (pickSelect) pickSelect.value = `${route.view} ${route.view === "preview" ? activePreviewId : route.name}`;
  // The toolbar.
  const columns = columnsShown();
  const onlyScreens = columns.length > 0 && columns.every((column) => Boolean(screenOf(column)));
  const previewOnlyOne = Boolean(singlePreview) || (groupPreview && groupPreview.columns.length === 1);
  const previewOnlyCol = singlePreview?.column ?? (groupPreview?.columns.length === 1 ? groupPreview.columns[0] : undefined);
  const previewOnlyTitle = singlePreview?.title ?? groupPreview?.title;
  $("bar-cols")?.toggleAttribute("hidden", Boolean(previewOnlyOne) || isApp);
  $("bar-only").hidden = !previewOnlyOne;
  $("bar-only").textContent = previewOnlyOne ? `Only ${labelOf(previewOnlyCol)} has ${previewOnlyTitle}.` : "";
  for (const input of document.querySelectorAll('input[name="library-cols"]')) {
    const allowed = !groupPreview || groupPreview.columns.includes(input.value);
    input.closest("label").hidden = !allowed;
    input.checked = columns.includes(input.value);
    input.disabled = input.checked && columns.length === 1;
  }
  for (const input of document.querySelectorAll('input[name="library-modes"]')) input.checked = route.modes === "all";
  const anyResponsive = columns.some(isResponsive);
  $("bar-size").hidden = !anyResponsive;
  const fixedNote = $("bar-size-fixed");
  if (fixedNote) {
    const primaryScreen = isApp ? screenOf(`${SCREEN_COLUMN}${encodeURIComponent(route.name)}`) : undefined;
    fixedNote.hidden = anyResponsive || !primaryScreen;
    fixedNote.textContent = primaryScreen ? `Fixed size · ${sizeText(primaryScreen.viewport)}` : "";
  }
  const currentSize = activeSize();
  for (const input of document.querySelectorAll('input[name="library-size"]')) input.checked = input.value === currentSize;
  // Compare popover shows in Screens (and on component view when comparing with screens is useful, never on single-column preview).
  const comparePicker = $("bar-compare");
  if (comparePicker) {
    comparePicker.hidden = Boolean(previewOnlyOne) || route.view === "preview";
    const primary = isApp ? `${SCREEN_COLUMN}${encodeURIComponent(route.name)}` : undefined;
    const extras = primary ? columns.filter((each) => each !== primary) : columns.filter((each) => each.startsWith(SCREEN_COLUMN));
    $("bar-compare-summary").textContent = extras.length ? `Compare (+${extras.length})` : "+ Compare";
    $("bar-compare-clear").hidden = extras.length === 0;
    const platformGroup = comparePicker.querySelector("[data-compare-platforms]");
    if (platformGroup) platformGroup.hidden = !isApp;
    for (const input of comparePicker.querySelectorAll('input[name="compare-col"]')) {
      const isPrimary = input.value === primary;
      input.checked = isPrimary || columns.includes(input.value);
      input.disabled = isPrimary || (input.checked && columns.length === 1);
    }
  }
  drawCases();
  if (onlyScreens && $("bar-fold")) $("bar-fold").hidden = true;
  const chosen = route.show ? route.show.split(",") : [];
  for (const chip of $("bar-cases").querySelectorAll(".chip")) chip.setAttribute("aria-pressed", String(chip.dataset.case ? chosen.includes(chip.dataset.case) : chosen.length === 0));
  const modes = modesShown();
  const order = columnsOf(state);
  for (const figure of $("frames").querySelectorAll("figure")) figure.hidden = !columns.includes(figure.dataset.frame);
  columns.forEach((column, idx) => {
    const figure = columnFigure(column);
    drawBlend(figure, column);
    figure.hidden = false;
    figure.style.order = isApp ? String(idx) : String(order.indexOf(column));
    const screen = screenOf(column);
    if (screen) {
      const sizeEl = figure.querySelector(".size");
      if (sizeEl) sizeEl.textContent = sizeText(screen.viewport);
    }
    if (column === "project") return;
    modes.forEach((mode, index) => {
      const pane = paneOf(figure, index, mode);
      const device = pane.querySelector(".device");
      if (device) device.dataset.device = deviceOf(column);
      const iframe = pane.querySelector("iframe");
      if (screen && iframe.getAttribute("src") !== screenAddress(column, mode)) iframe.src = screenAddress(column, mode);
      if (drawerOf(column)) iframe.dataset.renderer = drawerOf(column); else delete iframe.dataset.renderer;
      pane.querySelector(".mode").textContent = modes.length > 1 ? mode : "";
      iframe.dataset.mode = mode;
      iframe.title = `${labelOf(column)}, ${mode}`;
    });
    figure.querySelectorAll(".pane").forEach((pane, index) => { pane.hidden = index >= modes.length; });
  });
  $("frames").style.setProperty("--columns", String(columns.length));
  $("frames").style.setProperty("--modes", String(modes.length));
  $("frames").dataset.size = currentSize;
  stack();
  for (const iframe of renderFrames()) { fit(iframe); show(iframe); }
};

export const reload = () => { for (const iframe of renderFrames()) iframe.contentWindow.location.reload(); };
