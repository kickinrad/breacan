// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import material from "@breacan/material";
import { defineConfig } from "breacan";
import dtcg from "breacan/dtcg";

export default defineConfig({
  addons: [material, dtcg],
  // The renderer takes Material's motion and spacing, so its springs and elevation show (docs/look.md).
  options: { breacan: { path: "docs/playground/tokyo-material.css" }, "@breacan/material": { webLook: "branded" } },
});
