// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The header: the base chain the theme starts from, the mode switch and the check badge, which opens the Theme page.
import { $, make } from "./dom.js";
import { go, href } from "./route.js";

let route;

export const draw = (state) => {
  $("chain").replaceChildren(make("span", { text: "Base " }), make("strong", { text: state.bases.join(" ← ") }));
  $("modes").replaceChildren(make("legend", { text: "Mode" }), ...state.modes.map((each) => make("label", {},
    make("input", { type: "radio", name: "mode", id: `mode-${each.name}`, value: each.name, onchange: () => go(route, { mode: each.name }) }),
    make("span", { text: `${each.name} (${each.scheme})` }))));
  const count = state.problems.length;
  const check = $("check");
  check.dataset.count = count;
  check.classList.toggle("problem", count > 0);
  check.textContent = count === 0 ? "Check passes" : `${count} ${count === 1 ? "problem" : "problems"}`;
};

export const update = (next) => {
  route = next;
  for (const input of $("modes").querySelectorAll("input")) input.checked = input.value === route.mode;
  $("check").href = href({ view: "theme", mode: route.mode });
};
