// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The new core's config for the kit: the Web output's stylesheet goes where the old one did, with no components.css, which the kit did not write, the dtcg addon writes ports/tokens, the tailwind addon ports/tailwind, and the agent addons write the kit's DESIGN.md and coding-agent folder.
import { defineAddon, defineConfig } from "breacan";
import dtcg from "breacan/dtcg";
import web from "breacan/web";
import agentPlugin from "@breacan/agent-plugin";
import designMd from "@breacan/design-md";
import material from "@breacan/material";
import tailwind from "@breacan/tailwind";

// The kit stands on Material 3: the material addon's base alone. Web follows Material, so the Web output writes md-sys.css
// beside the stylesheet, and the dtcg output md-sys.tokens.json beside the tokens.
const foundation = defineAddon({ name: "material-foundation", parts: material.parts.filter((part) => part.kind === "base") });

export default defineConfig({
  paths: { version: "VERSION" },
  addons: [web, dtcg, tailwind, designMd, agentPlugin, foundation],
  options: {
    web: { path: "docs/playground", stylesheet: "tokyo-material.css", components: false },
    "@breacan/tailwind": { path: "ports/tailwind/tokyo-material.css" },
    "@breacan/design-md": { notes: "design/notes.md" },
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
