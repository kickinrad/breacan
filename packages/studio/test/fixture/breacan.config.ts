// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from "breacan";
import web from "breacan/web";
import material from "@breacan/material";
import apple from "@breacan/apple";
import studio from "@breacan/studio";

export default defineConfig({
  addons: [web, material, apple, studio],
  // The Material frame takes Material's motion and spacing, so its springs and elevation show (docs/look.md).
  options: { breacan: { path: "styles/tokens.css" }, "@breacan/material": { webLook: "branded" } },
});
