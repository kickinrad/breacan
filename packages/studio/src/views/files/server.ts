// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Files page's server part. GET /api/files gives each output the project has, in its group (Your apps, App themes,
// Tools, Agents): its name, what it is for, its files and whether the receipt holds them. An app's file names the
// platforms it runs on.
import { OUTPUT_GROUPS, type OutputPart, type Platform, type PlatformState } from "breacan";
import { PLATFORM_NAMES } from "../../names.ts";
import { json, type Studio, type View } from "../../respond.ts";

/** Each group's heading, in the page's order. */
const GROUPS: Record<(typeof OUTPUT_GROUPS)[number], string> = { apps: "Your apps", themes: "App themes", tools: "Tools", agents: "Agents" };

/**
 * The platforms a file of `part` runs on, of those that are on: the one its path names, such as `tokens.ios.ts`, else
 * every one the output runs on.
 */
export const platformsOf = (path: string, part: Pick<OutputPart, "platforms">, states: Partial<Record<Platform, PlatformState>>) => {
  const on = (part.platforms ?? []).filter((platform) => states[platform]);
  const named = on.filter((platform) => path.split(/[/.]/).includes(platform));
  return (named.length ? named : on).map((platform) => PLATFORM_NAMES[platform]);
};

const failure = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default ({ context, live }: Studio): View => {
  const read = async () => {
    await live.fresh();
    const listed = await context.outputs();
    // Each platform's state from the last good build, so a theme.toml that stops parsing keeps the page; before any
    // build has a report, the platforms as they read now.
    const states = live.current().report?.platforms ?? await context.platforms();
    const parts = new Map(context.parts("output").map((part) => [part.name, part]));
    const outputs = listed.flatMap((summary) => {
      const part = parts.get(summary.name);
      if (!part) return [];
      return [{
        name: part.name,
        title: part.title ?? part.name,
        ...(part.summary && { summary: part.summary }),
        files: (summary.files ?? []).map((path) => ({ path, ...(part.group === "apps" && { platforms: platformsOf(path, part, states) }) })),
        // The receipt's word on the files: it holds them as they are, they differ from it, or no build has written them.
        state: summary.files === undefined ? "not-built" : summary.error === undefined ? "current" : "stale",
        group: part.group,
      }];
    });
    return {
      groups: [...OUTPUT_GROUPS.map((key) => ({ key, title: GROUPS[key], outputs: outputs.filter((each) => each.group === key) })),
        // An output its addon gave no group lists last, so none goes missing.
        { key: "other", title: "Other", outputs: outputs.filter((each) => each.group === undefined) }].filter((group) => group.outputs.length),
    };
  };

  return {
    async route(request, url) {
      if (url.pathname !== "/api/files" || request.method !== "GET") return undefined;
      try { return json(await read()); } catch (error) { return json({ error: failure(error) }, 500); }
    },
  };
};
