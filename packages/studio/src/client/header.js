// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The header: the theme's foundation and the kits it uses, the mode switch and the check badge, which opens the Theme
// page. The badge says when theme.toml does not build, before it counts problems. Studio's own chrome takes the
// scheme of the mode the header shows.
import { $, make } from "./dom.js";
import { go, href } from "./route.js";

let route;
let state;
let drawnModes;

export const draw = (next) => {
  state = next;
  $("project-name").textContent = state.name;
  document.title = `${state.name} studio`;
  $("foundation").replaceChildren(...(state.foundation ? [make("span", { text: `Foundation: ${state.foundation.name}` })] : []),
    ...state.kits.map((kit) => make("span", { class: "kit", text: kit })));
  // The radios stay while the modes do, so a redraw never takes the focus from one.
  const modes = state.modes.map((each) => `${each.name} ${each.scheme}`).join();
  if (modes !== drawnModes) {
    drawnModes = modes;
    $("modes").replaceChildren(make("legend", { text: "Mode" }), ...state.modes.map((each) => make("label", {},
      make("input", { type: "radio", name: "mode", id: `mode-${each.name}`, value: each.name, onchange: () => go(route, { mode: each.name }) }),
      make("span", { text: each.name }))));
    if (route) update(route);
  }
  const count = state.problems.length;
  const check = $("check");
  check.dataset.count = state.problem ? "build" : count;
  check.classList.toggle("problem", Boolean(state.problem) || count > 0);
  check.textContent = state.problem ? "Build fails" : count === 0 ? "Check passes" : `${count} ${count === 1 ? "problem" : "problems"}`;
};

export const update = (next) => {
  route = next;
  for (const input of $("modes").querySelectorAll("input")) input.checked = input.value === route.mode;
  $("check").href = href({ view: "theme", mode: route.mode });
  document.documentElement.dataset.scheme = state?.modes.find((each) => each.name === route.mode)?.scheme ?? "light";
};
