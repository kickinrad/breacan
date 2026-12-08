// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import { defineConfig } from "breacan";
import web from "breacan/web";
import material from "@breacan/material";
import apple from "@breacan/apple";
import reactNative from "@breacan/react-native";
import studio from "@breacan/studio";

export default defineConfig({
  addons: [web, material, apple, reactNative, studio],
  // React Native puts iOS and Android on, beside Web: Web follows the foundation, iOS Apple and Android Material, so
  // Preview draws a column in each renderer. Android is at branded, so its Material frame takes Material's motion and
  // spacing, and its springs and elevation show (docs/settings.md).
  options: { breacan: { path: "styles/tokens.css" } },
  platforms: { android: "branded" },
});
