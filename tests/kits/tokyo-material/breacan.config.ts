// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The new core's config for the kit: the css output goes where the old one did, the dtcg addon writes ports/tokens, the tailwind addon ports/tailwind, and the agent addons write the kit's DESIGN.md, Claude Design System and plugin.
import { defineAddon, defineConfig } from "breacan";
import dtcg from "breacan/dtcg";
import agentPlugin from "@breacan/agent-plugin";
import claudeDesign from "@breacan/claude-design";
import designMd from "@breacan/design-md";
import material from "@breacan/material";
import tailwind from "@breacan/tailwind";

// The kit stands on Material 3: the material addon's base alone, since the kit writes no Material web files.
const foundation = defineAddon({ name: "material-foundation", parts: material.parts.filter((part) => part.kind === "base") });

export default defineConfig({
  paths: { version: "VERSION" },
  addons: [dtcg, tailwind, designMd, claudeDesign, agentPlugin, foundation],
  options: {
    breacan: { path: "docs/playground/tokyo-material.css" },
    "@breacan/tailwind": { path: "ports/tailwind/tokyo-material.css" },
    "@breacan/design-md": { notes: "design/notes.md" },
    "@breacan/claude-design": { path: "ports/claude-design", notes: "design/notes.md" },
    // The skill, evals and interop are hand-owned; the manifest and the skill's references are generated.
    "@breacan/agent-plugin": {
      path: "plugins/tokyo-material",
      ownSkill: true,
      notes: "design/notes.md",
      theme: "design/theme.toml",
      description: "Build UI on Tokyo Material, and adopt, tweak and update the kit in an app: its rules, components and token names.",
      repository: "https://github.com/kickinrad/tokyo-material",
      author: "Wils",
      authorEmail: "wils@bestfootforward.business",
    },
  },
});
