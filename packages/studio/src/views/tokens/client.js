// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Tokens page: every token the theme resolves to, filtered first by kind, then by source. Each row shows the
// token, its value and one source badge. /api/tokens holds the rows, in the header's mode.
import { make, region } from "/client/dom.js";

export const order = 20;
export const pages = () => [{ view: "tokens", place: "tokens", label: "Tokens" }];

let state;
let route;
let facts;
let kind = "Colour";
let source = "";
let version = 0;
let fetched = -1;

const ID = "tokens";
const root = () => region(ID, "main", { "aria-labelledby": "tokens-heading" });
const visible = () => route?.view === "tokens";

// A filter is a row of buttons that say which one is on.
const choices = (id, label, names, on, pick, count) => make("div", { id, class: "choices", role: "group", "aria-label": label },
  ...names.map(([value, text]) => make("button", { type: "button", "aria-pressed": String(value === on), "data-value": value, onclick: () => pick(value) },
    make("span", { text }), count && make("span", { class: "n", text: String(count(value)) }))));

const show = () => {
  const here = root();
  const heading = (...rest) => make("h2", { id: "tokens-heading" }, "Tokens", ...rest);
  if (!facts) { here.replaceChildren(heading(), make("p", { text: "Reading the theme." })); return; }
  if (facts.error) { here.replaceChildren(heading(), make("p", { class: "build", role: "alert", text: facts.error })); return; }
  const mode = facts.modes.find((each) => each.name === route.mode) ?? facts.modes[0];
  const ofKind = (name) => mode.tokens.filter((token) => token.kind === name);
  const inKind = ofKind(kind);
  // The sources the kind holds, "Yours" first, then the rest in the order they appear.
  // A source is told by its id; two can share a label's words, so the label is only what the chip says.
  const sources = [...new Map(inKind.map((token) => [token.source.id, token.source])).values()].sort((a, b) => (b.id === "yours") - (a.id === "yours"));
  if (source && !sources.some((each) => each.id === source)) source = "";
  const shown = inKind.filter((token) => !source || token.source.id === source);
  // The focus returns to the same chip: its group and its value, since a kit can be named like a kind.
  const chip = document.activeElement?.closest?.(`#${ID} [data-value]`);
  const focused = chip && [chip.closest("[role=group]").id, chip.dataset.value];
  here.replaceChildren(
    heading(make("span", { class: "count", role: "status", text: `${shown.length} of ${mode.tokens.length}` })),
    ...(facts.stale ? [make("p", { class: "build", role: "status", text: "The theme does not build, so this page shows the last good build." })] : []),
    choices("token-kinds", "Kind", facts.kinds.map((name) => [name, name]), kind, (value) => { kind = value; source = ""; show(); }, (name) => ofKind(name).length),
    choices("token-sources", "Source", [["", "All"], ...sources.map((each) => [each.id, each.label])], source, (value) => { source = value; show(); }, (id) => inKind.filter((token) => !id || token.source.id === id).length),
    shown.length
      ? make("ul", { class: "token-list" }, ...shown.map((token) => make("li", { class: "token", "data-path": token.path },
        make("span", { class: "name" }, kind === "Colour" ? make("span", { class: "swatch", style: `background: ${token.value}`, "aria-hidden": "true" }) : undefined, make("b", { text: token.path })),
        make("code", { text: token.value }), make("span", { class: "badge", text: token.source.label }))))
      : make("p", { text: "No tokens match." }));
  if (focused) here.querySelector(`#${focused[0]} [data-value="${CSS.escape(focused[1])}"]`)?.focus();
};

const load = async () => {
  if (!visible() || fetched === version) return;
  const asked = (fetched = version);
  try {
    const response = await fetch("/api/tokens");
    if (!response.ok) throw new Error(`studio answered ${response.status}`);
    const answer = await response.json();
    if (asked !== version) return;
    facts = answer;
  } catch (error) {
    // An older request that fails leaves the newer rows as they are.
    if (asked !== version) return;
    console.error("studio: the tokens cannot be read", error);
    fetched = -1;
    facts = { error: "The tokens cannot be read from studio right now." };
  }
  show();
};

export const draw = (next) => {
  state = next;
  version++;
  if (route) show();
  load();
};

export const update = (next) => {
  const before = route;
  route = next;
  root().hidden = !visible();
  if (!before || before.mode !== route.mode) show();
  load();
};
