// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The navigator: a link to each screen, each component, the Theme page and the Panels page. Each link keeps the
// tab and the mode, so a component opens where the last one was shown.
import { $, make } from "./dom.js";
import { href, moved } from "./route.js";

const link = (view, name, text) => make("a", { "data-view": view, "data-name": name, text });
const group = (heading, links) => make("section", {}, make("h2", { text: heading }), make("ul", {}, ...links.map((each) => make("li", {}, each))));

export const draw = (state) => {
  $("navigator").replaceChildren(
    group("Screens", state.screens.map((name) => link("screen", name, name))),
    group("Components", state.components.map((name) => link("component", name, name))),
    group("Pages", [link("theme", undefined, "Theme"), link("panels", undefined, "Panels")]),
  );
};

export const update = (route) => {
  for (const each of $("navigator").querySelectorAll("a")) {
    const target = { view: each.dataset.view, name: each.dataset.name };
    each.href = href(moved(route, { ...target, tab: target.name ? route.tab ?? "compare" : undefined }));
    const here = route.view === target.view && route.name === target.name;
    if (here) each.setAttribute("aria-current", "page"); else each.removeAttribute("aria-current");
  }
};
