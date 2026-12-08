// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import material from "@breacan/material";
import { defineConfig } from "breacan";
import dtcg from "breacan/dtcg";
import web from "breacan/web";

export default defineConfig({
  addons: [web, material, dtcg],
  // Web follows Material at branded, so the renderer takes Material's motion and spacing, so its springs and elevation show (docs/blend.md).
  options: { web: { path: "docs/playground", stylesheet: "tokyo-material.css", components: false } },
  platforms: { web: "branded" },
});
