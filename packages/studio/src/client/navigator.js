// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The navigator: a link to each page the views declare, in their order. A page that takes a name gets a group of
// links under its heading; the others share one list at the end. Each link keeps the tab and the mode, so a
// component opens where the last one was shown.
import { $, make } from "./dom.js";
import { href, moved } from "./route.js";

const link = (view, name, text) => make("a", { "data-view": view, "data-name": name, text });

export const draw = (pages) => {
  const groups = pages.filter((page) => page.names?.length).map((page) =>
    make("section", {}, make("h2", { text: page.heading }), make("ul", {}, ...page.names.map((name) => make("li", {}, link(page.view, name, page.titles?.[name] ?? name))))));
  // The pages without a name (the Theme page, Panels) sit apart, below a rule, so they do not read as one more item.
  const single = pages.filter((page) => page.label).map((page) => make("li", {}, link(page.view, undefined, page.label)));
  $("navigator").replaceChildren(...groups, ...(single.length ? [make("ul", { class: "pages" }, ...single)] : []));
};

export const update = (route, pages) => {
  for (const each of $("navigator").querySelectorAll("a")) {
    const target = { view: each.dataset.view, name: each.dataset.name };
    const tabbed = pages.find((page) => page.view === target.view)?.tabs;
    each.href = href(moved(route, { ...target, tab: tabbed ? route.tab : undefined }));
    if (route.view === target.view && route.name === target.name) each.setAttribute("aria-current", "page");
    else each.removeAttribute("aria-current");
  }
};
