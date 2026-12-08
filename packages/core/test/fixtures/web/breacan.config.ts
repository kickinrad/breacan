// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { defineAddon, defineBase, defineCommand, defineConfig } from "breacan";
import web from "breacan/web";

// A stand-in platform base with one component token of its own, for the [system.<name>.components] checks.
const plat = defineAddon({ name: "plat-addon", parts: [defineBase({
  name: "plat", base: "tartan", system: true,
  tokens: () => ({ tokens: { comp: { fab: { root: { size: { $type: "dimension", $value: { value: 56, unit: "px" } } } } } } }),
}), defineCommand({
  // Tartan's renderer's page, which no build writes: studio draws it.
  name: "page", summary: "Print Tartan's renderer's page.", run: async ({ render }) => { process.stdout.write((await render("tartan")).html); },
})] });

export default defineConfig({
  addons: [web, plat],
  options: { breacan: { path: "styles/tokens.css" } },
});
