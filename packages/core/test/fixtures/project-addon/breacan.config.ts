// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from "breacan";
import app from "./design/addon.ts";

export default defineConfig({
  addons: [app],
  options: { breacan: { path: "styles/tokens.css" } },
});
