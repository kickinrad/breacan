// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Project place: what the project's own addon adds, shown only when it adds a screen, a panel or an action. Its
// screens and panels draw in a sandboxed frame in the mode the header shows, and its actions run only after a person
// answers the question each asks, with its result shown after. A project's checks show in Review.
import { make, region } from "/client/dom.js";

export const order = 6;

const own = (list = []) => list.filter((each) => each.own);
// The screen and panel pages are declared even with none, so a link to one that is gone is told so by name.
export const pages = (state) => [
  { view: "project-screen", place: "project", noun: "screen", heading: "Screens", names: own(state.projectScreens).map(({ name }) => name), titles: Object.fromEntries(own(state.projectScreens).map(({ name, title }) => [name, title])) },
  { view: "project-panel", place: "project", noun: "panel", heading: "Panels", names: own(state.panels).map(({ name }) => name), titles: Object.fromEntries(own(state.panels).map(({ name, title }) => [name, title])) },
  ...(own(state.actions).length ? [{ view: "project-actions", place: "project", label: "Actions" }] : []),
];

let state;
let drawn = false;
// Each action's last answer, by name, kept over a redraw.
const results = new Map();

const addressOf = (route) => `/${route.view === "project-screen" ? "screen" : "panel"}/${encodeURIComponent(route.name)}/?mode=${encodeURIComponent(route.mode)}`;

const post = async (path, body) => {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.error);
  return answer;
};

// The question an action asks, put to the person in a modal dialog: Escape or Cancel runs nothing. Asking is a request, and
// its answer is the single-use token that running spends.
const confirm = async (action) => {
  const { token, summary } = await post("/api/ask", { name: action.name });
  const yes = await new Promise((resolve) => {
    const dialog = make("dialog", { class: "ask", "aria-labelledby": "ask-title" },
      make("form", { method: "dialog" },
        make("h2", { id: "ask-title", text: `Run ${action.name}?` }),
        make("p", { text: summary }),
        make("div", { class: "row" },
          make("button", { type: "submit", value: "no", class: "button", text: "Cancel", autofocus: true }),
          make("button", { type: "submit", value: "yes", class: "button primary", text: "Run" }))));
    dialog.addEventListener("close", () => { resolve(dialog.returnValue === "yes"); dialog.remove(); });
    document.body.append(dialog);
    dialog.showModal();
  });
  return yes ? token : undefined;
};

const run = async (action, button, answer) => {
  button.disabled = true;
  try {
    const token = await confirm(action);
    if (token) {
      answer.textContent = "Running.";
      const body = await post("/api/act", { name: action.name, token });
      results.set(action.name, body.ran ? body.result ?? "Done." : "Not run.");
    }
  } catch (error) { results.set(action.name, error.message); }
  answer.textContent = results.get(action.name) ?? "";
  button.disabled = false;
};

const actionRow = (action) => {
  const answer = make("p", { class: "answer", role: "status", text: results.get(action.name) ?? "" });
  const button = make("button", { type: "button", class: "button", text: `Run ${action.name}`, "data-action": action.name });
  button.addEventListener("click", () => run(action, button, answer));
  return make("li", { "data-name": action.name }, make("div", {}, make("strong", { text: action.name }), make("p", { class: "summary", text: action.summary })), button, answer);
};

const drawActions = () => {
  const list = state.actions ?? [];
  region("actions", "main", { "aria-labelledby": "actions-heading" }).replaceChildren(make("h2", { id: "actions-heading", text: "Actions" }),
    list.length ? make("ul", { class: "list" }, ...list.map(actionRow)) : make("p", { class: "none", text: "No actions." }));
};

export const draw = (next) => {
  state = next;
  // `sandbox` with no tokens: an opaque origin, no script, no form, no top navigation, so it cannot reach studio's edit API.
  if (!drawn) { drawn = true; region("project-frame", "main", { "aria-label": "Project page" }).replaceChildren(make("iframe", { id: "project-iframe", sandbox: "", title: "Project page" })); }
  // The list is redrawn only when it changed, so a dialog open over it keeps its place.
  const signature = JSON.stringify(state.actions);
  if (document.getElementById("actions")?.dataset.drawn !== signature) { drawActions(); document.getElementById("actions").dataset.drawn = signature; }
};

export const update = (route) => {
  const framed = route.view === "project-screen" || route.view === "project-panel";
  document.getElementById("project-frame").hidden = !framed;
  document.getElementById("actions").hidden = route.view !== "project-actions";
  if (!framed) return;
  const frame = document.getElementById("project-iframe");
  const title = (route.view === "project-screen" ? state.projectScreens : state.panels).find(({ name }) => name === route.name)?.title;
  frame.title = `The ${title} ${route.view === "project-screen" ? "screen" : "panel"}`;
  if (frame.getAttribute("src") !== addressOf(route)) frame.src = addressOf(route);
};

/** Draws the frame again, after a build. */
export const reload = () => { const frame = document.getElementById("project-iframe"); if (frame?.getAttribute("src")) frame.src = frame.getAttribute("src"); };
