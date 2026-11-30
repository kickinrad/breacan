// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page: the theme's facts. For now it says whether theme.toml builds and lists what `breacan check`
// finds, which the header's badge counts.
import { make, region } from "/client/dom.js";

export const order = 10;
export const pages = () => [{ view: "theme", label: "Theme" }];

export const draw = (state) => {
  const check = state.problem
    ? make("pre", { class: "build", text: state.problem })
    : state.problems.length
      ? make("ul", { class: "problems" }, ...state.problems.map((each) => make("li", { "data-kind": each.kind, text: each.message })))
      : make("p", { text: "Check passes: every mode holds, and every file matches the receipt." });
  region("theme", "main", { "aria-labelledby": "theme-heading" }).replaceChildren(make("h2", { id: "theme-heading", text: "Theme" }), make("h3", { text: "Check" }), check);
};

export const update = (route) => { document.getElementById("theme").hidden = route.view !== "theme"; };
