// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The places studio has not built yet: each one's page says what it will hold.
// shortcut: each place is an empty state, upgrade by removing a place here when its own view lands.
import { make, region } from "/client/dom.js";

export const order = 5;

const PLACES = [
  { view: "adaptations", label: "Adaptations", says: "Your theme in each design language your outputs use, such as Material 3 or Apple, with how each colour, type style and corner carries over." },
  { view: "outputs", label: "Outputs", says: "Each output your projects install, grouped as apps, tools and agents, with its files, a snippet to copy and its Look." },
  { view: "project", label: "Project", says: "Your project's own screens, checks and panels, beside the theme they use." },
  { view: "tokens", label: "Tokens", says: "Every value the theme resolves to, by kind and by where it comes from." },
];

export const pages = () => PLACES.map(({ view, label }) => ({ view, place: view, label }));

export const draw = () => {
  for (const { view, label, says } of PLACES) {
    const section = region(`place-${view}`, "main", { "aria-labelledby": `place-${view}-heading` });
    if (!section.childElementCount) section.replaceChildren(make("div", { class: "empty" }, make("h2", { id: `place-${view}-heading`, text: label }), make("p", { text: says }), make("p", { class: "soon", text: "Coming in a later release." })));
  }
};

export const update = (route) => {
  for (const { view } of PLACES) region(`place-${view}`, "main").hidden = route.view !== view;
};
