// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from "breacan";
import studio from "@breacan/studio";

export default defineConfig({
  addons: [studio],
  options: { breacan: { path: "styles/tokens.css" } },
});
