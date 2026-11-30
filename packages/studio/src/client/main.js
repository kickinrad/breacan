// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The studio page's client. It reads the state from /api/state and hands it to each view to draw, then shows the
// route in the address's hash. It redraws when the server says the theme changed, and reloads the frames.
import * as compare from "./compare.js";
import { $, status } from "./dom.js";
import * as editor from "./editor.js";
import * as header from "./header.js";
import * as navigator from "./navigator.js";
import * as panels from "./panels.js";
import { href, read, settle } from "./route.js";
import * as theme from "./theme.js";

const VIEWS = [header, navigator, compare, theme, panels, editor];

let state;
// The mode a link without one opens in: the one last chosen in this browser.
const remember = (value) => { try { localStorage.setItem("studio-mode", value); } catch {} };
const recalled = () => { try { return localStorage.getItem("studio-mode"); } catch { return null; } };

// Shows the route in the hash, settled to one the page can show; the address then holds all of it, for a copied link.
const show = () => {
  const names = state.modes.map((each) => each.name);
  const asked = read();
  const route = settle(asked, state, names.includes(recalled()) ? recalled() : names[0]);
  // A link that names what studio does not have says so, rather than quietly showing something else.
  const unknown = Object.entries(asked).filter(([key, value]) => value !== undefined && value !== route[key]);
  if (unknown.length) status(`This link asks for ${unknown.map(([key, value]) => `${key} "${value}"`).join(", ")}, which studio does not have, so it shows what it can.`, true);
  if (href(route) !== location.hash) history.replaceState(null, "", href(route));
  remember(route.mode);
  for (const view of VIEWS) view.update(route);
};

// Reads the theme's state and redraws every view; false, with the reason in the status line, when it cannot.
const refresh = async () => {
  try {
    const response = await fetch("/api/state");
    if (!response.ok) throw new Error(`studio answered ${response.status}`);
    state = await response.json();
  } catch (error) {
    status(`Cannot read the theme from studio (${error.message}). Is breacan studio still running?`, true);
    return false;
  }
  for (const view of VIEWS) view.draw(state, refresh);
  show();
  if (state.problem) status(state.problem, true);
  return true;
};

window.addEventListener("hashchange", () => { if (state) show(); });
await refresh();
const events = new EventSource("/api/events");
events.addEventListener("reload", async () => { if (await refresh()) compare.reload(); });
events.addEventListener("problem", (event) => {
  try { status(JSON.parse(event.data).message, true); } catch { status("studio reported a problem it could not describe", true); }
});
// The browser reconnects by itself; until it does, say the page is not live.
events.addEventListener("error", () => status("Lost the connection to studio; edits wait until it is back.", true));
events.addEventListener("open", () => { if ($("status").textContent.startsWith("Lost the connection")) status("Connected to studio again."); });
document.body.dataset.ready = "";
