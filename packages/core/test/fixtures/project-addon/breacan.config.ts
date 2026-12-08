// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from "breacan";
import web from "breacan/web";
import app from "./design/addon.ts";

export default defineConfig({
  addons: [web, app],
  options: { web: { path: "styles", components: false } },
});
