// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Panels page: the pages the project's addons add to studio. No addon adds one yet.
import { $, make } from "./dom.js";

export const draw = () => {
  $("panels").replaceChildren(make("h2", { id: "panels-heading", text: "Addon panels" }), make("p", { text: "No addon in this project adds a panel." }));
};

export const update = (route) => { $("panels").hidden = route.view !== "panels"; };
