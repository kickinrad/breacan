// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The compare row: a frame per renderer side by side, each showing only the chosen screen or component, and the
// frames scroll together. A tab shows one platform's whole page instead, scrolled to the choice; on a narrow screen
// the row opens on the first platform's tab, since frames side by side do not fit. The frames share studio's origin,
// so studio pins each to the mode (data-theme on its root) and hides the rest of its page. The dev frame is another
// origin, so it shows only on its own tab, as it is.
import { $, layerName, make, region, sourceBadge } from "/client/dom.js";
import { href } from "/client/route.js";

export const order = 0;
const NARROW = "(max-width: 48rem)";
const HIDDEN = "data-studio-hidden";
let route;
let state;
// What a renderer's column and tab are called: its platform, or "Your theme" with the renderer's own name beside it for
// the one that draws the theme with no platform applied.
const labelOf = (name) => {
  const platform = state.platformOf[name];
  return platform ? [layerName(platform, state.languages)] : [layerName(), make("small", { class: "note", text: ` ${name}` })];
};

export const pages = (current) => {
  const knownTabs = ["compare", ...current.renderers, ...(current.dev ? ["dev"] : [])];
  // On a narrow screen the row is no tab: a link that asks for it opens the first platform instead.
  const narrow = matchMedia(NARROW).matches && current.renderers.length > 0;
  const tabs = narrow ? knownTabs.slice(1) : knownTabs;
  const defaultTab = tabs[0];
  return [
    { view: "screen", place: "library", noun: "screen", heading: "Screens", names: current.screens, tabs, knownTabs, defaultTab },
    { view: "component", place: "library", noun: "component", heading: "Components", names: current.components, tabs, knownTabs, defaultTab },
  ];
};

/** Calls `changed` when the window crosses the compare breakpoint, which changes the tabs `pages` offers. */
export const watchPages = (changed) => matchMedia(NARROW).addEventListener("change", changed);

const listeners = new Set();
/**
 * Calls `listener(iframe, document, renderer)` each time a renderer's frame loads (after a build too), and once now
 * for each frame already loaded, so a view can read or mark the frames' pages. It returns a function that stops it.
 */
export const onFrameLoad = (listener) => {
  listeners.add(listener);
  for (const iframe of renderFrames()) { const doc = documentOf(iframe); if (doc) listener(iframe, doc, iframe.dataset.renderer); }
  return () => listeners.delete(listener);
};

const renderFrames = () => [...document.querySelectorAll("iframe[data-renderer]")];
const documentOf = (iframe) => { try { return iframe.contentDocument?.readyState === "complete" && iframe.contentDocument.body ? iframe.contentDocument : undefined; } catch { return undefined; } };

// The section a renderer drew for the choice: a screen's, or a component's own section (an instance carries
// data-variant; a section does not).
const sectionIn = (doc) => route.view === "screen"
  ? doc.querySelector(`[data-screen="${CSS.escape(route.name)}"]`)
  : doc.querySelector(`[data-component="${CSS.escape(route.name)}"]:not([data-variant])`);

// Shows the choice in one frame: alone in the compare row, or in its whole page on the frame's own tab. A page that
// lacks it says so in its caption; a renderer that failed says why in the frame itself.
const show = (iframe) => {
  const doc = documentOf(iframe);
  if (!doc || !route) return;
  if (state.modes.length > 1) doc.documentElement.dataset.theme = route.mode;
  if (!doc.getElementById("studio-view")) doc.head.append(Object.assign(doc.createElement("style"), { id: "studio-view", textContent: `[${HIDDEN}] { display: none !important; }` }));
  for (const each of doc.querySelectorAll(`[${HIDDEN}]`)) each.removeAttribute(HIDDEN);
  const section = route.name && sectionIn(doc);
  // A component's source shows as a badge in the frame's caption, from the section's own data.
  const badge = route.view === "component" && section ? sourceBadge(section, layerName(state.platformOf[iframe.dataset.renderer], state.languages)) : undefined;
  iframe.closest("figure").querySelector(".source").replaceChildren(...(badge ? [badge] : []));
  const note = iframe.closest("figure").querySelector(".missing");
  note.hidden = Boolean(section) || !route.name || doc.body.hasAttribute("data-error");
  note.textContent = note.hidden ? "" : `No ${route.name} ${route.view} here`;
  if (!section) return;
  // Scrolled within the frame only: scrollIntoView would scroll studio's page too.
  if (route.tab !== "compare") { iframe.contentWindow.scrollTo(0, section.getBoundingClientRect().top + iframe.contentWindow.scrollY); return; }
  for (let at = section; at !== doc.body && at.parentElement; at = at.parentElement) {
    for (const sibling of at.parentElement.children) if (sibling !== at) sibling.setAttribute(HIDDEN, "");
  }
  iframe.contentWindow.scrollTo(0, 0);
};

// The frames scroll together, each to the same share of its own height. A frame's scroll that studio set is not
// passed on again.
const set = new WeakMap();
const follow = (source) => {
  if (route?.tab !== "compare") return;
  const win = source.contentWindow;
  if (set.get(source) === Math.round(win.scrollY)) return void set.delete(source);
  const room = (each) => each.contentDocument.documentElement.scrollHeight - each.contentWindow.innerHeight;
  const share = win.scrollY / Math.max(1, room(source));
  for (const other of renderFrames()) {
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

export const draw = (next) => {
  state = next;
  const section = region("compare", "main", { "aria-label": "Compare" });
  // While theme.toml does not build, a frame that drew before keeps that page.
  const kept = state.kept.length ? make("p", { class: "kept", role: "note", text: "theme.toml does not build. The frames show the last build that worked." }) : undefined;
  if (section.childElementCount) {
    section.querySelector(".kept")?.remove();
    if (kept) section.querySelector("#tabs").after(kept);
    return;
  }
  const tabs = [["compare", ["Compare"]], ...state.renderers.map((name) => [name, labelOf(name)]), ...(state.dev ? [["dev", ["Project"]]] : [])];
  const frames = state.renderers.map((name) => make("figure", { class: "frame", "data-frame": name },
    make("figcaption", {}, make("strong", {}, ...labelOf(name)), make("span", { class: "source" }), make("span", { class: "missing", hidden: true })),
    make("iframe", { src: `/frame/${encodeURIComponent(name)}/`, title: `The ${name} rendering`, "data-renderer": name, onload: (event) => loaded(event.target) })));
  if (!frames.length) frames.push(make("p", { class: "none", text: "This project has no output with a renderer. Add one, such as breacan/web, to see the theme here." }));
  if (state.dev) frames.push(make("figure", { class: "frame frame--dev", "data-frame": "dev" },
    make("figcaption", {}, make("strong", { text: "Project" }), make("span", { text: state.dev })),
    make("iframe", { src: state.dev, title: "The project's own pages" })));
  section.replaceChildren(
    make("nav", { class: "tabs", id: "tabs", "aria-label": "Platforms" }, make("ul", {}, ...tabs.map(([tab, text]) => make("li", {}, make("a", { "data-tab": tab }, ...text))))),
    ...(kept ? [kept] : []),
    make("div", { class: "frames", id: "frames" }, ...frames));
};

export const update = (next, page) => {
  route = next;
  const shown = page.view === "screen" || page.view === "component";
  $("compare").hidden = !shown;
  if (!shown) return;
  // The tabs stay, so the focus stays on the one just chosen; only where each leads changes.
  for (const link of $("tabs").querySelectorAll("a")) {
    link.parentElement.hidden = !page.tabs.includes(link.dataset.tab);
    link.href = href({ ...route, tab: link.dataset.tab });
    if (link.dataset.tab === route.tab) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
  }
  $("frames").dataset.tab = route.tab;
  for (const figure of $("frames").querySelectorAll("figure")) figure.hidden = route.tab === "compare" ? figure.dataset.frame === "dev" : figure.dataset.frame !== route.tab;
  for (const iframe of renderFrames()) show(iframe);
};

/** Reloads every renderer's frame, after a build; each shows the route again once it loads. */
export const reload = () => { for (const iframe of renderFrames()) iframe.contentWindow.location.reload(); };
