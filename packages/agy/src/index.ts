// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The AGY output: Antigravity's manifest, .antigravity-plugin/plugin.json, in the plugin folder under <path>, and the
// skill and its references beside it (breacan/agents). Where Claude or Codex shares the folder, Claude if
// present, else Codex, writes the skill and AGY its manifest alone, whatever the order in addons. Needs the design-md output.
import { defineAddon, defineOutput, type OutputContext } from "breacan";
import { pluginFiles, pluginOptions, type PluginOptions } from "breacan/agents";

// AGY's manifest lists the theme's version.
const write = (context: OutputContext<PluginOptions>) =>
  pluginFiles(context, { by: "agy", manifest: { folder: ".antigravity-plugin", versioned: true }, after: ["claude", "codex"] });

/** The AGY addon: `addons: [designMd, agy]` in breacan.config.ts. */
export default defineAddon({
  name: "@breacan/agy",
  needs: ["design-md"],
  parts: [defineOutput({ name: "agy", title: "AGY", group: "agents", summary: "An Antigravity plugin with the theme's skill.", options: pluginOptions, write })],
});
