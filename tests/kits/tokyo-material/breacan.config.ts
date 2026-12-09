// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The new core's config for the kit: the Web output's stylesheet goes where the old one did, with Material's
// components.css beside it, which Claude Design bundles; the dtcg addon writes ports/tokens, the tailwind addon
// ports/tailwind, design-md the kit's DESIGN.md, and the Claude, Codex and AGY addons its coding-agent folder.
import { defineAddon, defineConfig } from "breacan";
import dtcg from "breacan/dtcg";
import web from "breacan/web";
import agy from "@breacan/agy";
import claude from "@breacan/claude";
import codex from "@breacan/codex";
import designMd from "@breacan/design-md";
import material from "@breacan/material";
import tailwind from "@breacan/tailwind";

// The kit stands on Material 3: the material addon's base alone. Web follows Material, so the Web output writes md-sys.css
// beside the stylesheet, and the dtcg output md-sys.tokens.json beside the tokens.
const foundation = defineAddon({ name: "material-foundation", parts: material.parts.filter((part) => part.kind === "base") });

// One plugin folder for every agent: Claude writes the skill's references and Claude Design, and each agent its manifest.
// The skill, evals and interop are hand-owned.
const plugin = {
  path: "plugins/tokyo-material",
  ownSkill: true,
  notes: "design/notes.md",
  theme: "design/theme.toml",
  description: "Build UI on Tokyo Material, and adopt, tweak and update the kit in an app: its rules, components and token names.",
  repository: "https://github.com/kickinrad/tokyo-material",
  author: "Wils",
  authorEmail: "wils@bestfootforward.business",
};

export default defineConfig({
  paths: { version: "VERSION" },
  addons: [web, dtcg, tailwind, designMd, claude, codex, agy, foundation],
  options: {
    web: { path: "docs/playground", stylesheet: "tokyo-material.css" },
    "@breacan/tailwind": { path: "ports/tailwind/tokyo-material.css" },
    "@breacan/design-md": { notes: "design/notes.md" },
    "@breacan/claude": plugin,
    "@breacan/codex": plugin,
    "@breacan/agy": plugin,
  },
});
