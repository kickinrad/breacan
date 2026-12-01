// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The studio page's client. It loads each view's module (`/views/<view>/client.js`, listed in /api/state), reads
// the state, hands it to the header, the navigator and each view to draw, and shows the route in the address's hash.
// It redraws when the server says the theme changed, and reloads the frames after a build.
//
// A view's module exports `order` (the order of its pages within their place), `pages(state)` (the pages it shows, as
// route.js describes them, each in one of the navigator's places), `draw(state, refresh)` and `update(route, page)`, and optionally `watchPages(changed)`, which calls
// `changed` when something outside the state, such as the window's width, changes its pages. It makes its own element with `region`.
import { $, status } from "./dom.js";
import * as header from "./header.js";
import * as navigator from "./navigator.js";
import { href, read, settle } from "./route.js";

let state;
let views = [];
let pages = [];
let drawnPages;
// The mode a link without one opens in: the one last chosen in this browser.
const remember = (value) => { try { localStorage.setItem("studio-mode", value); } catch {} };
const recalled = () => { try { return localStorage.getItem("studio-mode"); } catch { return null; } };
// The status line's word on a link studio could not follow in full, cleared on the next view, and on a build
// problem, cleared when a build succeeds.
let linkNote;
let problemNote;

const noteFor = (missed, page, route) => `${missed.map(([noun, value]) => `No ${noun} "${value}".`).join(" ")} Showing ${route.name ?? page.label}.`;

// Settles the route in the hash to one the page can show, so the address holds all of it, for a copied link. A mode
// the theme no longer has gives way to the one last chosen, or the first.
const settled = () => {
  const modes = state.modes.map((each) => each.name);
  const result = settle(read(), pages, modes, modes.includes(recalled()) ? recalled() : modes[0]);
  if (href(result.route) !== location.hash) history.replaceState(null, "", href(result.route));
  remember(result.route.mode);
  return result;
};

// Shows the settled route in every view, with a note on what the asked one held that studio lacks.
const show = ({ route, page, missed } = settled()) => {
  if (missed.length) { linkNote = noteFor(missed, page, route); status(linkNote, true); }
  else if (linkNote && $("status").textContent === linkNote) { linkNote = undefined; status(""); }
  header.update(route);
  navigator.update(route, pages);
  for (const view of views) view.update(route, page);
};

// Asks each view for its pages again and settles the route on them, so no view draws for a page or a mode the state
// lacks. The navigator stays while its pages do, so a redraw never takes the focus from a link.
const repage = () => {
  pages = navigator.ordered(views.flatMap((view) => view.pages?.(state) ?? []));
  const route = settled();
  const signature = JSON.stringify(pages.map(({ view, names, label, heading, place }) => [view, names, label, heading, place]));
  if (signature !== drawnPages) { drawnPages = signature; navigator.draw(pages); }
  return route;
};

// Reads the theme's state and redraws every view; false, with the reason in the status line, when it cannot.
const refresh = async () => {
  try {
    const response = await fetch("/api/state");
    if (!response.ok) throw new Error(`studio answered ${response.status}`);
    state = await response.json();
    if (!views.length) {
      views = (await Promise.all(state.views.map((name) => import(`/views/${name}/client.js`)))).sort((a, b) => a.order - b.order);
      // A view whose pages depend on the window tells main when they change, and the tabs and route follow.
      for (const view of views) view.watchPages?.(() => show(repage()));
    }
  } catch (error) {
    status(`Cannot read the theme from studio (${error.message}). Is breacan studio still running?`, true);
    return false;
  }
  const route = repage();
  header.draw(state);
  for (const view of views) view.draw(state, refresh);
  show(route);
  // In short: the Theme page shows the whole message, and the compare row's note says what the frames show. The line
  // goes once the problem does.
  if (state.problem) { problemNote = `${state.problem.split(/[,:(]/)[0].trim()}. The Theme page says why.`; status(problemNote, true); }
  else if (problemNote && $("status").textContent === problemNote) { problemNote = undefined; status(""); }
  return true;
};

window.addEventListener("hashchange", () => { if (state) show(); });
await refresh();
const events = new EventSource("/api/events");
events.addEventListener("reload", async () => { if (await refresh()) for (const view of views) view.reload?.(); });
// theme.toml stopped building: the state says so, and the frames keep the last good build.
events.addEventListener("problem", () => refresh());
// The browser reconnects by itself; until it does, say the page is not live.
events.addEventListener("error", () => status("Lost the connection to studio; edits wait until it is back.", true));
events.addEventListener("open", () => { if ($("status").textContent.startsWith("Lost the connection")) status("Connected to studio again."); });
document.body.dataset.ready = "";
