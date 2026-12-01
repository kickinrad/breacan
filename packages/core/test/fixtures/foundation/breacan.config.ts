// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from "breacan";
import plat from "./plat.ts";

export default defineConfig({
  addons: [plat],
  options: { breacan: { path: "styles/tokens.css" } },
});
