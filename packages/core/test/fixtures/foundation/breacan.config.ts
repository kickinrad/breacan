// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from "breacan";
import web from "breacan/web";
import plat from "./plat.ts";

export default defineConfig({
  addons: [web, plat],
  options: { web: { path: "styles", components: false } },
});
