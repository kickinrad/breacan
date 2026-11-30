// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page: the theme's facts. For now it lists what `breacan check` finds, which the header's badge counts.
import { $, make } from "./dom.js";

export const draw = (state) => {
  const problems = state.problems.length
    ? make("ul", { class: "problems" }, ...state.problems.map((each) => make("li", { "data-kind": each.kind, text: each.message })))
    : make("p", { text: "Check passes: every mode holds, and every file matches the receipt." });
  $("theme").replaceChildren(make("h2", { id: "theme-heading", text: "Theme" }), make("h3", { text: "Check" }), problems);
};

export const update = (route) => { $("theme").hidden = route.view !== "theme"; };
