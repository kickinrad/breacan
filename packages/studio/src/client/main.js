// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The studio page's client. It loads each view's module (`/views/<view>/client.js`, listed in /api/state), reads
// the state, hands it to the header, the navigator and each view to draw, and shows the route in the address's hash.
// It redraws when the server says the theme changed, and reloads the frames after a build.
//
// A view's module exports `order` (its place in the navigator), `pages(state)` (the pages it shows, as route.js
// describes them), `draw(state, refresh)` and `update(route, page)`. It makes its own element with `region`.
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
// The status line's word on a link studio could not follow in full, cleared on the next view.
let linkNote;

const noteFor = (missed, page, route) => `${missed.map(([noun, value]) => `No ${noun} "${value}".`).join(" ")} Showing ${route.name ?? page.label}.`;

// Shows the route in the hash, settled to one the page can show; the address then holds all of it, for a copied link.
const show = () => {
  const modes = state.modes.map((each) => each.name);
  const { route, page, missed } = settle(read(), pages, modes, modes.includes(recalled()) ? recalled() : modes[0]);
  if (href(route) !== location.hash) history.replaceState(null, "", href(route));
  remember(route.mode);
  if (missed.length) { linkNote = noteFor(missed, page, route); status(linkNote, true); }
  else if (linkNote && $("status").textContent === linkNote) { linkNote = undefined; status(""); }
  header.update(route);
  navigator.update(route, pages);
  for (const view of views) view.update(route, page);
};

// Reads the theme's state and redraws every view; false, with the reason in the status line, when it cannot.
const refresh = async () => {
  try {
    const response = await fetch("/api/state");
    if (!response.ok) throw new Error(`studio answered ${response.status}`);
    state = await response.json();
    if (!views.length) views = (await Promise.all(state.views.map((name) => import(`/views/${name}/client.js`)))).sort((a, b) => a.order - b.order);
  } catch (error) {
    status(`Cannot read the theme from studio (${error.message}). Is breacan studio still running?`, true);
    return false;
  }
  pages = views.flatMap((view) => view.pages?.(state) ?? []);
  header.draw(state);
  // The navigator stays while its pages do, so a redraw never takes the focus from a link.
  const signature = JSON.stringify(pages.map(({ view, names, label, heading }) => [view, names, label, heading]));
  if (signature !== drawnPages) { drawnPages = signature; navigator.draw(pages); }
  for (const view of views) view.draw(state, refresh);
  show();
  // In short: the Theme page shows the whole message, and the compare row's note says what the frames show.
  if (state.problem) status(`${state.problem.split(/[,:(]/)[0].trim()}. The Theme page says why.`, true);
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
