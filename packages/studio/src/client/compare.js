// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The compare row: a frame per renderer side by side, each showing only the chosen screen or component, and the
// frames scroll together. A tab shows one platform's whole page instead, scrolled to the choice. The frames share
// studio's origin, so studio pins each to the mode (data-theme on its root) and hides the rest of its page. The dev
// frame is another origin, so it shows only on its own tab, as it is.
import { $, make } from "./dom.js";
import { href } from "./route.js";

let route;
let state;
const HIDDEN = "data-studio-hidden";

const renderFrames = () => [...document.querySelectorAll("iframe[data-renderer]")];
const documentOf = (iframe) => { try { return iframe.contentDocument?.body ? iframe.contentDocument : undefined; } catch { return undefined; } };

// The section a renderer drew for the choice: a screen's, or a component's own section (an instance carries
// data-variant; a section does not).
const sectionIn = (doc) => route.view === "screen"
  ? doc.querySelector(`[data-screen="${CSS.escape(route.name)}"]`)
  : doc.querySelector(`[data-component="${CSS.escape(route.name)}"]:not([data-variant])`);

// Shows the choice in one frame: alone in the compare row, or in its whole page on the frame's own tab. A frame
// without it says so in its caption.
const show = (iframe) => {
  const doc = documentOf(iframe);
  if (!doc) return;
  if (state.modes.length > 1) doc.documentElement.dataset.theme = route.mode;
  if (!doc.getElementById("studio-view")) doc.head.append(Object.assign(doc.createElement("style"), { id: "studio-view", textContent: `[${HIDDEN}] { display: none !important; }` }));
  for (const each of doc.querySelectorAll(`[${HIDDEN}]`)) each.removeAttribute(HIDDEN);
  const section = route.name && sectionIn(doc);
  const note = iframe.closest("figure").querySelector(".missing");
  note.hidden = Boolean(section) || !route.name;
  note.textContent = route.name ? `No ${route.name} ${route.view} here` : "";
  if (!section) return;
  if (route.tab !== "compare") { section.scrollIntoView({ block: "start" }); return; }
  for (let at = section; at !== doc.body && at.parentElement; at = at.parentElement) {
    for (const sibling of at.parentElement.children) if (sibling !== at) sibling.setAttribute(HIDDEN, "");
  }
  iframe.contentWindow.scrollTo(0, 0);
};

// The frames scroll together, each to the same share of its own height. A frame's scroll that studio set is not
// passed on again.
const set = new WeakMap();
const follow = (source) => {
  if (route.tab !== "compare") return;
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
  show(iframe);
  iframe.contentWindow.addEventListener("scroll", () => follow(iframe), { passive: true });
};

export const draw = (next) => {
  state = next;
  if ($("frames").childElementCount) return;
  const frames = state.renderers.map((name) => make("figure", { class: "frame", "data-frame": name },
    make("figcaption", {}, make("strong", { text: name }), make("span", { class: "missing", hidden: true })),
    make("iframe", { src: `/frame/${encodeURIComponent(name)}/`, title: `The ${name} rendering`, "data-renderer": name, onload: (event) => loaded(event.target) })));
  if (!frames.length) frames.push(make("p", { class: "none", text: "This project has no output with a renderer. Add one, such as breacan/web, to see the theme here." }));
  if (state.dev) frames.push(make("figure", { class: "frame frame--dev", "data-frame": "dev" },
    make("figcaption", {}, make("strong", { text: "Project" }), make("span", { text: state.dev })),
    make("iframe", { src: state.dev, title: "The project's own pages" })));
  $("frames").replaceChildren(...frames);
};

export const update = (next) => {
  route = next;
  const shown = route.view === "screen" || route.view === "component";
  $("compare").hidden = !shown;
  if (!shown) return;
  const tabs = [["compare", "Compare"], ...state.renderers.map((name) => [name, name]), ...(state.dev ? [["dev", "Project"]] : [])];
  $("tabs").replaceChildren(make("ul", {}, ...tabs.map(([tab, text]) => make("li", {},
    make("a", { href: href({ ...route, tab }), "data-tab": tab, "aria-current": tab === route.tab ? "page" : undefined, text })))));
  $("frames").dataset.tab = route.tab;
  for (const figure of $("frames").querySelectorAll("figure")) figure.hidden = route.tab === "compare" ? figure.dataset.frame === "dev" : figure.dataset.frame !== route.tab;
  for (const iframe of renderFrames()) show(iframe);
};

/** Reloads every renderer's frame, after a build; each shows the route again once it loads. */
export const reload = () => { for (const iframe of renderFrames()) iframe.contentWindow.location.reload(); };
