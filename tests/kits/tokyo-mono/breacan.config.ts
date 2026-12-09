// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The new core's config for the kit: the same outputs, in the same places, with the Web output's stylesheet where the
// core's css output wrote it and no components.css, which the kit did not write.
import { defineConfig } from "breacan";
import web from "breacan/web";
import mealie from "@breacan/mealie";
import obsidian from "@breacan/obsidian";
import template from "@breacan/template";

export default defineConfig({
  addons: [web, template, obsidian, mealie],
  paths: { version: "VERSION" },
  options: {
    web: { components: false },
    "@breacan/template": { from: "templates", to: "." },
    "@breacan/obsidian": {
      path: "ports/obsidian/tokyo-mono",
      title: "Tokyo Mono",
      font: "'Cascadia Code', 'Cascadia Mono', monospace",
      "surface-container": "base",
      "surface-container-low": "mantle",
      "surface-container-high": "surface0",
      "surface-container-highest": "surface1",
      "on-surface": "text",
      "on-surface-variant": "subtext1",
      "on-surface-muted": "subtext0",
      comment: "overlay",
      primary: "blue",
      secondary: "teal",
      tertiary: "purple",
      error: "red",
      yellow: "yellow",
      orange: "orange",
      cyan: "cyan",
      green: "green",
    },
    "@breacan/mealie": {
      path: "ports/mealie/tokyo-mono",
      title: "Tokyo Mono",
      primary: "cyan", accent: "teal", secondary: "yellow", success: "green", info: "teal", warning: "orange", error: "red",
      "overlay-primary": "blue", "overlay-accent": "blue", "overlay-secondary": "blue",
      stars: "yellow",
      surface: "crust",
      "surface-container-low": "mantle",
      "surface-container": "base",
      "surface-container-high": "surface0",
      "surface-container-highest": "surface1",
      "on-surface": "text",
      "on-surface-variant": "subtext1",
    },
  },
});
