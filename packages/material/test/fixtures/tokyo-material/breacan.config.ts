// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import material from "@breacan/material";
import { defineConfig } from "breacan";
import dtcg from "breacan/dtcg";

export default defineConfig({
  addons: [material, dtcg],
  // Web follows Material at branded, so the renderer takes Material's motion and spacing, so its springs and elevation show (docs/settings.md).
  options: { breacan: { path: "docs/playground/tokyo-material.css" } },
  platforms: { web: "branded" },
});
