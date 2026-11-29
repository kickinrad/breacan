// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from "breacan";
import web from "breacan/web";
import standIn from "@breacan/stand-in";
import studio from "@breacan/studio";

export default defineConfig({
  addons: [web, standIn, studio],
  options: { breacan: { path: "styles/tokens.css" } },
});
