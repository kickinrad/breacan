// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The project's own platform base, a stand-in for Material or Apple: it sets two tokens of its own, a corner and the body text style.
import { defineAddon, defineBase } from "breacan";

export default defineAddon({
  name: "plat",
  parts: [
    defineBase({
      name: "plat",
      base: "neutral",
      platform: true,
      modes: { light: "light", dark: "dark" },
      tokens: () => ({
        tokens: {
          plat: { radius: { $type: "dimension", $value: { value: 6, unit: "px" } }, gap: { $type: "dimension", $value: { value: 8, unit: "px" } } },
          corner: { control: { $type: "dimension", $value: { value: 12, unit: "px" } } },
          type: { body: { $type: "typography", $value: { fontFamily: ["Plat Sans", "sans-serif"], fontSize: { value: 16, unit: "px" }, fontWeight: 400, lineHeight: 1.5, letterSpacing: { value: 0, unit: "px" } } } },
        },
      }),
    }),
  ],
});
