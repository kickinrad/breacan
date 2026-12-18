// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What the page shows, held in the address's hash, so a copied link opens the same view:
// - view and name: one of the pages the views declare (a screen or a component by name, the Theme page, a panel);
// - mode: the mode every frame is pinned to;
// - part: the part of the component the inspector shows;
// - cols, modes, size and show: Components/Screens' own choices, which their pages' `settle` reads;
// - review: "open" while the review panel shows, on any page.
//
// A view declares its pages as `{ view, place, names?, label?, heading?, noun?, listed?, settle? }`: `place`, the
// navigator's place it sits in (navigator.js), `names` when the page takes a name (and `noun`, what one is, such as
// "component"), `label` or `heading` for the navigator, `listed: false` when the navigator lists only its place, and
// `settle(asked)` when it keeps choices of its own: it returns `{ route, missed }`, the choices it can show and what
// it could not, each as `[noun, value]`.
const KEYS = ["view", "name", "cols", "mode", "modes", "size", "show", "part", "review"];

export const read = () => {
  const params = new URLSearchParams(location.hash.slice(1));
  return Object.fromEntries(KEYS.map((key) => [key, params.get(key) ?? undefined]));
};

export const href = (route) => {
  const params = new URLSearchParams();
  for (const key of KEYS) if (route[key]) params.set(key, route[key]);
  return `#${params}`;
};

const colsGroup = (view) => (view === "app" ? "app" : view === "preview" ? "preview" : "spec");

/** The route with `changes`; a new view or name drops the part, and crossing column models drops `cols`. */
export const moved = (route, changes) => {
  const next = { ...route, ...changes };
  if (next.view !== route.view || next.name !== route.name) next.part = changes.part;
  if (next.view !== route.view && colsGroup(next.view) !== colsGroup(route.view) && !Object.hasOwn(changes, "cols")) {
    next.cols = undefined;
  }
  return next;
};

/** Opens the route with `changes` at once, as a step the browser's back button undoes. */
export const go = (route, changes) => {
  history.pushState(null, "", href(moved(route, changes)));
  window.dispatchEvent(new HashChangeEvent("hashchange"));
};

/**
 * The route the page can show, from `pages` (the first is the one a link opens with no view), and what it could not
 * show, each as `[noun, value]`: an unknown view opens the first page, an unknown name the page's first, and an
 * unknown mode `fallbackMode`. A page's own choices are its `settle`'s to keep; another page drops them.
 */
export const settle = (asked, pages, modes, fallbackMode) => {
  const usable = (page) => !page.names || page.names.length > 0;
  const page = pages.find((each) => each.view === asked.view && usable(each)) ?? pages.find(usable);
  const name = page.names ? (page.names.includes(asked.name) ? asked.name : page.names[0]) : undefined;
  const mode = modes.includes(asked.mode) ? asked.mode : fallbackMode;
  const base = { view: page.view, name, mode, part: page.view === asked.view && name === asked.name ? asked.part : undefined, review: asked.review === "open" ? "open" : undefined };
  const own = page.settle?.({ ...asked, ...base }) ?? { route: {}, missed: [] };
  const route = { ...base, ...own.route };
  // What it could not show, each as what the thing is and the value asked: a name by the asked page's noun.
  const nouns = { view: "view", name: ((asked) => asked.noun ?? asked.label ?? "page")(pages.find((each) => each.view === asked.view) ?? page), mode: "mode", part: "part", review: "panel" };
  const known = (key) => key === "view" && pages.some((each) => each.view === asked.view);
  const missed = Object.keys(nouns).filter((key) => asked[key] !== undefined && asked[key] !== route[key] && !known(key))
    .map((key) => [nouns[key], asked[key]]);
  return { route, page, missed: [...missed, ...own.missed] };
};
