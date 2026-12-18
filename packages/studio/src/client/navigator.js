// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The navigator: studio's places, in order, each a link to its first page; a place with no page to show is left out, so
// Project shows only when the project adds something of its own. Under a place sit its other pages: a
// page that takes a name gets a group of links under its heading, and a page with a label one link; a page that is
// not `listed` (the Library's, which its own panel lists) gets none. Each link keeps the route's choices, so a page
// opens as the last one was shown.
import { $, make } from "./dom.js";
import { href, moved } from "./route.js";

/** Studio's places, in the navigator's order. Every page a view declares names one as its `place`. */
export const PLACES = [
  { id: "theme", label: "Theme" },
  { id: "components", label: "Components" },
  { id: "screens", label: "Screens" },
  { id: "files", label: "Files" },
  { id: "project", label: "Project" },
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
    const subs = [first.names ? first : undefined, ...rest].filter((page) => page && page.listed !== false);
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
    each.href = href(moved(route, target));
    // A place's own link marks the place the route is in; any other link marks the page it opens.
    const current = each.classList.contains("place")
      ? placeOf(route.view) === each.dataset.place
      : route.view === target.view && route.name === target.name;
    if (current) each.setAttribute("aria-current", each.classList.contains("place") ? "true" : "page");
    else each.removeAttribute("aria-current");
  }
  for (const place of $("navigator").querySelectorAll("li[data-place]")) place.toggleAttribute("data-open", placeOf(route.view) === place.dataset.place);
};
