// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The header: the theme's foundation and the kits it uses, the mode switch and the check badge, which shows only when
// something fails and opens the review panel on the place shown. The badge says when theme.toml does not build, before
// it counts problems. Studio's own chrome takes the scheme of the mode the header shows.
import { $, make } from "./dom.js";
import { go } from "./route.js";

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
  // A theme that misses a contrast floor does not build either, but its problems say what to fix, so the badge counts
  // them; it says the build fails when the check stops at the build, or finds nothing else.
  const fails = state.problems.some((each) => each.kind === "build") || (Boolean(state.problem) && count === 0);
  const check = $("check");
  check.dataset.count = fails ? "build" : count;
  check.classList.toggle("problem", fails || count > 0);
  check.hidden = !fails && count === 0;
  check.textContent = fails ? "Build fails" : count === 0 ? "Check passes" : `${count} ${count === 1 ? "problem" : "problems"}`;
  check.onclick = () => go(route, { review: route.review === "open" ? undefined : "open" });
};

export const update = (next) => {
  route = next;
  for (const input of $("modes").querySelectorAll("input")) input.checked = input.value === route.mode;
  $("check").setAttribute("aria-expanded", String(route.review === "open"));
  document.documentElement.dataset.scheme = state?.modes.find((each) => each.name === route.mode)?.scheme ?? "light";
};
