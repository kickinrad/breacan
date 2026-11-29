// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The new core's config for the kit, beside the old breacan.config.mjs: the css output goes where the old one did, the dtcg addon writes ports/tokens and the tailwind addon ports/tailwind.
import { defineConfig } from "breacan";
import dtcg from "breacan/dtcg";
import tailwind from "@breacan/tailwind";

export default defineConfig({
  addons: [dtcg, tailwind],
  options: { breacan: { path: "docs/playground/tokyo-material.css" }, "@breacan/tailwind": { path: "ports/tailwind/tokyo-material.css" } },
});
