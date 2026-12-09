// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Codex output: Codex's manifest, .codex-plugin/plugin.json, in the plugin folder under <path>, and the skill and
// its references beside it (breacan/agents). Where Claude shares the folder, Claude writes the skill and Codex its
// manifest alone. Needs the design-md output.
import { defineAddon, defineOutput, type OutputContext } from "breacan";
import { pluginFiles, pluginOptions, type PluginOptions } from "breacan/agents";

// Codex's manifest names its skills folder and lists the theme's version.
const write = (context: OutputContext<PluginOptions>) =>
  pluginFiles(context, { by: "codex", manifest: { folder: ".codex-plugin", versioned: true, extra: { skills: "./skills/" } }, after: ["claude"] });

/** The Codex addon: `addons: [designMd, codex]` in breacan.config.ts. */
export default defineAddon({
  name: "@breacan/codex",
  needs: ["design-md"],
  parts: [defineOutput({ name: "codex", title: "Codex", group: "agents", summary: "A Codex plugin with the theme's skill.", options: pluginOptions, write })],
});
