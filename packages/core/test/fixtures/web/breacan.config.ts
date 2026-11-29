// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { defineAddon, defineBase, defineConfig } from "breacan";
import web from "breacan/web";

// A stand-in platform base with one component token of its own, for the [platform.<name>.components] checks.
const plat = defineAddon({ name: "plat-addon", parts: [defineBase({
  name: "plat", base: "neutral", platform: true,
  tokens: () => ({ tokens: { comp: { fab: { root: { size: { $type: "dimension", $value: { value: 56, unit: "px" } } } } } } }),
})] });

export default defineConfig({
  addons: [web, plat],
  options: { breacan: { path: "styles/tokens.css" } },
});
