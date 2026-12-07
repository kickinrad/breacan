// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { defineAddon, defineBase, defineCommand, defineConfig } from "breacan";
import web from "breacan/web";

// A stand-in platform base with one component token of its own, for the [platform.<name>.components] checks.
const plat = defineAddon({ name: "plat-addon", parts: [defineBase({
  name: "plat", base: "neutral", system: true,
  tokens: () => ({ tokens: { comp: { fab: { root: { size: { $type: "dimension", $value: { value: 56, unit: "px" } } } } } } }),
}), defineCommand({
  // The web renderer's page, which no build writes: studio draws it.
  name: "page", summary: "Print the web renderer's page.", run: async ({ render }) => { process.stdout.write((await render("web")).html); },
})] });

export default defineConfig({
  addons: [web, plat],
  options: { breacan: { path: "styles/tokens.css" } },
});
