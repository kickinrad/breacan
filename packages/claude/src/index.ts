// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Claude output: Claude Code's manifest, .claude-plugin/plugin.json, in the plugin folder under <path>, the skill
// and its references beside it (breacan/agents), and Claude Design's files under <path>/claude-design/
// (claude-design.ts). Claude writes the skill first, so Codex and AGY in the same folder write their manifests alone.
// Needs the design-md output.
import { defineAddon, defineOutput, type OutputContext, type OutputFile } from "breacan";
import { pluginFiles, pluginOptions, type PluginOptions } from "breacan/agents";
import { claudeDesign } from "./claude-design.ts";

// The switches the old @breacan/agent-plugin took for the other agents, each now an addon of its own.
const moved = (agent: string, title: string) => `${title} is its own addon now: remove ${agent} from the "@breacan/claude" options, add import ${agent} from "@breacan/${agent}" to breacan.config.ts, list ${agent} in addons, and give "@breacan/${agent}" the same path`;

const write = async (context: OutputContext<PluginOptions>): Promise<OutputFile[]> => [
  ...(await pluginFiles(context, { by: "claude", manifest: { folder: ".claude-plugin", versioned: false }, after: [] })),
  ...(await claudeDesign(context)),
];

/** The Claude addon: `addons: [designMd, claude]` in breacan.config.ts. */
export default defineAddon({
  name: "@breacan/claude",
  needs: ["design-md"],
  parts: [defineOutput({
    name: "claude", title: "Claude", group: "agents",
    summary: "A Claude Code plugin with the theme's skill, and the theme as a Claude Design System.",
    options: pluginOptions, removed: { codex: moved("codex", "Codex"), agy: moved("agy", "AGY") }, write,
  })],
});
