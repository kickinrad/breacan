// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Panels page: the pages the project's addons add to studio, each at #view=panel&name=<output>, and the navigator
// lists them by title. A panel draws in a frame that is sandboxed with no `allow-same-origin` and no `allow-scripts`,
// so it cannot reach studio's edit API, and it draws the mode the header shows.
import { make, region } from "/client/dom.js";

export const order = 20;
// The panel page is declared even with no panel, so a link to one that is gone is told so by name; the plain Panels
// page, which says there is none, is a page only then.
export const pages = (state) => [
  { view: "panel", noun: "panel", heading: "Panels", names: state.panels.map(({ name }) => name), titles: Object.fromEntries(state.panels.map(({ name, title }) => [name, title])) },
  ...(state.panels.length ? [] : [{ view: "panels", label: "Panels" }]),
];

let state;
let drawn = false;

export const draw = (next) => {
  state = next;
  const section = region("panels", "main", { "aria-label": "Panels" });
  if (drawn) return;
  drawn = true;
  section.replaceChildren(
    make("p", { id: "panels-none", text: "No addon in this project adds a panel." }),
    // `sandbox` with no tokens: an opaque origin, no script, no form, no top navigation.
    make("iframe", { id: "panel-frame", sandbox: "", title: "Panel", hidden: true }));
};

const address = (route) => `/panel/${encodeURIComponent(route.name)}/?mode=${encodeURIComponent(route.mode)}`;

export const update = (route) => {
  const section = document.getElementById("panels");
  const shown = route.view === "panels" || route.view === "panel";
  section.hidden = !shown;
  if (!shown) return;
  const frame = document.getElementById("panel-frame");
  frame.hidden = route.view !== "panel";
  document.getElementById("panels-none").hidden = route.view === "panel";
  if (route.view !== "panel") return;
  const title = state.panels.find(({ name }) => name === route.name)?.title;
  frame.title = `The ${title} panel`;
  // The frame is the panel's own page: another address means another panel or mode, and `reload` draws it afresh.
  if (frame.getAttribute("src") !== address(route)) frame.src = address(route);
};

/** Draws the panel again, after a build. */
export const reload = () => { const frame = document.getElementById("panel-frame"); if (frame.getAttribute("src")) frame.src = frame.getAttribute("src"); };
