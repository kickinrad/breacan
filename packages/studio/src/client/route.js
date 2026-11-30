// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What the page shows, held in the address's hash, so a copied link opens the same view:
// - view: "screen" or "component" (in the compare row, with `name`), "theme" or "panels";
// - tab: "compare", or one renderer's full page by its output's name ("dev" for the project's own pages);
// - mode: the mode every frame is pinned to;
// - part: the part of the component the inspector shows.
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
 * The route the page can show: an unknown or missing view opens the first screen in the compare row, an unknown name
 * the view's first, an unknown tab the compare row, and an unknown mode `fallbackMode`.
 */
export const settle = (route, state, fallbackMode) => {
  const names = { screen: state.screens, component: state.components };
  const view = ["screen", "component", "theme", "panels"].includes(route.view) ? route.view : "screen";
  const name = names[view] ? (names[view].includes(route.name) ? route.name : names[view][0]) : undefined;
  const tabs = ["compare", ...state.renderers, ...(state.dev ? ["dev"] : [])];
  const modes = state.modes.map((each) => each.name);
  return {
    view,
    name,
    tab: names[view] && tabs.includes(route.tab) ? route.tab : names[view] ? "compare" : undefined,
    mode: modes.includes(route.mode) ? route.mode : fallbackMode,
    part: view === route.view && name === route.name ? route.part : undefined,
  };
};
