// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What the page shows, held in the address's hash, so a copied link opens the same view:
// - view and name: one of the pages the views declare (a screen or a component by name, the Theme page, a panel);
// - tab: on a page with platform tabs, "compare" or one renderer's whole page;
// - mode: the mode every frame is pinned to;
// - part: the part of the component the inspector shows.
//
// A view declares its pages as `{ view, place, names?, label?, heading?, noun?, tabs?, defaultTab? }`: `place`, the
// navigator's place it sits in (navigator.js), `names` when the page
// takes a name (and `noun`, what one is, such as "component"), `label` or `heading` for the navigator, and `tabs` when
// it shows the platform tabs (`knownTabs` when it also takes, without a note, tabs it shows as its default).
const KEYS = ["view", "name", "tab", "mode", "part"];

export const read = () => {
  const params = new URLSearchParams(location.hash.slice(1));
  return Object.fromEntries(KEYS.map((key) => [key, params.get(key) ?? undefined]));
};

export const href = (route) => {
  const params = new URLSearchParams();
  for (const key of KEYS) if (route[key]) params.set(key, route[key]);
  return `#${params}`;
};

/** The route with `changes`; a new view or name drops the part, which belonged to the old one. */
export const moved = (route, changes) => {
  const next = { ...route, ...changes };
  if (next.view !== route.view || next.name !== route.name) next.part = changes.part;
  return next;
};

/** Opens the route with `changes` at once, as a step the browser's back button undoes. */
export const go = (route, changes) => {
  history.pushState(null, "", href(moved(route, changes)));
  window.dispatchEvent(new HashChangeEvent("hashchange"));
};

/**
 * The route the page can show, from `pages` (the first is the one a link opens with no view), and what it could not
 * show, each as `[noun, value]`: an unknown view opens the first page, an unknown name the page's first, an unknown
 * tab the page's default, and an unknown mode `fallbackMode`.
 */
export const settle = (asked, pages, modes, fallbackMode) => {
  const usable = (page) => !page.names || page.names.length > 0;
  const page = pages.find((each) => each.view === asked.view && usable(each)) ?? pages.find(usable);
  const name = page.names ? (page.names.includes(asked.name) ? asked.name : page.names[0]) : undefined;
  const tab = page.tabs ? (page.tabs.includes(asked.tab) ? asked.tab : page.defaultTab ?? page.tabs[0]) : undefined;
  const mode = modes.includes(asked.mode) ? asked.mode : fallbackMode;
  const route = { view: page.view, name, tab, mode, part: page.view === asked.view && name === asked.name ? asked.part : undefined };
  // What it could not show, each as what the thing is and the value asked: a name by the asked page's noun.
  const nouns = { view: "view", name: ((asked) => asked.noun ?? asked.label ?? "page")(pages.find((each) => each.view === asked.view) ?? page), tab: "platform", mode: "mode", part: "part" };
  const known = (key) => (key === "view" && pages.some((each) => each.view === asked.view)) || (key === "tab" && page.knownTabs?.includes(asked.tab));
  const missed = KEYS.filter((key) => asked[key] !== undefined && asked[key] !== route[key] && !known(key))
    .map((key) => [nouns[key], asked[key]]);
  return { route, page, missed };
};
