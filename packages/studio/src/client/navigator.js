// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The navigator: studio's six places, in order, each a link to its first page. Under a place sit its other pages: a
// page that takes a name gets a group of links under its heading, and a page with a label one link. Each link keeps
// the tab and the mode, so a component opens where the last one was shown.
import { $, make } from "./dom.js";
import { href, moved } from "./route.js";

/** Studio's places, in the navigator's order. Every page a view declares names one as its `place`. */
export const PLACES = [
  { id: "theme", label: "Theme" },
  { id: "library", label: "Library" },
  { id: "adaptations", label: "Adaptations" },
  { id: "outputs", label: "Outputs" },
  { id: "project", label: "Project" },
  { id: "tokens", label: "Tokens" },
];

/** The pages in the places' order, each place's in the order its views declare them: the first is where studio opens. */
export const ordered = (pages) => PLACES.flatMap((place) => pages.filter((page) => page.place === place.id));

const link = (view, name, text, attributes = {}) => make("a", { "data-view": view, "data-name": name, ...attributes }, ...(Array.isArray(text) ? text : [text]));

export const draw = (pages) => {
  const usable = (page) => !page.names || page.names.length > 0;
  $("navigator").replaceChildren(make("ul", { class: "places" }, ...PLACES.map((place) => {
    const own = pages.filter((page) => page.place === place.id && usable(page));
    const [first, ...rest] = own;
    if (!first) return undefined;
    const subs = [first.names ? first : undefined, ...rest].filter(Boolean);
    return make("li", { "data-place": place.id },
      link(first.view, first.names?.[0], make("span", { text: place.label }), { class: "place", "data-place": place.id, ...(first.names && { "data-first": "" }) }),
      ...subs.map((page) => (page.names
        ? make("section", { class: "group" }, make("h2", { text: page.heading }),
          make("ul", {}, ...page.names.map((name) => make("li", {}, link(page.view, name, page.titles?.[name] ?? name)))))
        : make("ul", { class: "pages" }, make("li", {}, link(page.view, undefined, page.label))))));
  })));
};

export const update = (route, pages) => {
  const placeOf = (view) => pages.find((page) => page.view === view)?.place;
  for (const each of $("navigator").querySelectorAll("a")) {
    const target = { view: each.dataset.view, name: each.dataset.name };
    const tabbed = pages.find((page) => page.view === target.view)?.tabs;
    each.href = href(moved(route, { ...target, tab: tabbed ? route.tab : undefined }));
    // A place's own link marks the place the route is in; any other link marks the page it opens.
    const current = each.classList.contains("place")
      ? placeOf(route.view) === each.dataset.place
      : route.view === target.view && route.name === target.name;
    if (current) each.setAttribute("aria-current", each.classList.contains("place") ? "true" : "page");
    else each.removeAttribute("aria-current");
  }
  for (const place of $("navigator").querySelectorAll("li[data-place]")) place.toggleAttribute("data-open", placeOf(route.view) === place.dataset.place);
};
