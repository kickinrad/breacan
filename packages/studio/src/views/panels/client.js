// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The panels: the pages the project's outputs add to studio, each at #view=panel&name=<output>, which the navigator
// lists by title under Outputs. A panel draws in a frame that is sandboxed with no `allow-same-origin` and no
// `allow-scripts`, so it cannot reach studio's edit API, and it draws the mode the header shows.
import { make, region } from "/client/dom.js";

export const order = 20;
// A project's own panels sit under Project, so these are the outputs' alone.
const outputs = (state) => state.panels.filter((each) => !each.own);
// The panel page is declared even with no panel, so a link to one that is gone is told so by name.
export const pages = (state) => [
  { view: "panel", place: "outputs", noun: "panel", heading: "Panels", names: outputs(state).map(({ name }) => name), titles: Object.fromEntries(outputs(state).map(({ name, title }) => [name, title])) },
];

let state;
let drawn = false;

export const draw = (next) => {
  state = next;
  const section = region("panels", "main", { "aria-label": "Panels" });
  if (drawn) return;
  drawn = true;
  // `sandbox` with no tokens: an opaque origin, no script, no form, no top navigation.
  section.replaceChildren(make("iframe", { id: "panel-frame", sandbox: "", title: "Panel" }));
};

const address = (route) => `/panel/${encodeURIComponent(route.name)}/?mode=${encodeURIComponent(route.mode)}`;

export const update = (route) => {
  const section = document.getElementById("panels");
  section.hidden = route.view !== "panel";
  if (route.view !== "panel") return;
  const frame = document.getElementById("panel-frame");
  const title = state.panels.find(({ name }) => name === route.name)?.title;
  frame.title = `The ${title} panel`;
  // The frame is the panel's own page: another address means another panel or mode, and `reload` draws it afresh.
  if (frame.getAttribute("src") !== address(route)) frame.src = address(route);
};

/** Draws the panel again, after a build. */
export const reload = () => { const frame = document.getElementById("panel-frame"); if (frame.getAttribute("src")) frame.src = frame.getAttribute("src"); };
