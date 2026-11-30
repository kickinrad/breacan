// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Panels page: the pages the project's addons add to studio, each at #view=panel&name=<name>. Not built yet: no
// addon can add one, so the page says so.
import { make, region } from "/client/dom.js";

export const order = 20;
export const pages = (state) => [
  { view: "panels", label: "Panels" },
  { view: "panel", noun: "panel", heading: "Panels", names: state.panels ?? [] },
];

export const draw = () => {
  // The navigator's current link names the page, so it has no heading of its own to repeat that name.
  region("panels", "main", { "aria-label": "Panels" }).replaceChildren(make("p", { text: "No addon in this project adds a panel." }));
};

export const update = (route) => { document.getElementById("panels").hidden = route.view !== "panels" && route.view !== "panel"; };
