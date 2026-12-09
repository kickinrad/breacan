// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Files page's server part. GET /api/files gives each output the project has that writes a file, in its group (Your
// apps, App themes, Tools, Agents): its name, what it is for, its files and whether the receipt holds them. A file in
// the Web output's fonts folder is marked as a font, and an app's file names the platforms it runs on. An output no build has run is
// listed too, with no files, since the receipt cannot yet say what it writes.
import { relative, resolve } from "node:path";
import { OUTPUT_GROUPS, type OutputPart, type OutputSummary, type Platform, type PlatformState } from "breacan";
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

/**
 * The Web output's fonts folder as the receipt spells paths, from its `path` and `fonts` options. None for another
 * output, and none when that folder holds the output's own folder, since the stylesheets would fold with the fonts.
 */
const fontsFolder = (root: string, { name, addon, options }: OutputSummary) => {
  const { path, fonts } = options;
  if (name !== "web" || addon !== "web" || typeof path !== "string" || typeof fonts !== "string") return undefined;
  const folder = resolve(root, path, fonts);
  return relative(folder, resolve(root, path)).startsWith("..") ? relative(root, folder) : undefined;
};

/**
 * An output's files as its card lists them: the ones at the top of the folder they share first, then the nested ones,
 * each level in the receipt's order. `font` marks a file under the folder `fonts`.
 */
const arranged = (paths: string[], fonts: string | undefined) => {
  const depth = (path: string) => path.split("/").length;
  return [...paths].sort((a, b) => depth(a) - depth(b))
    .map((path) => ({ path, ...(fonts !== undefined && path.startsWith(`${fonts}/`) && { font: true }) }));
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
      // An output the last build ran and that wrote nothing has no card. An error keeps the card: the core also gives no
      // files when it can use none of the receipt's paths. So does an output whose files are unknown.
      if (!part || (summary.files?.length === 0 && summary.error === undefined)) return [];
      return [{
        name: part.name,
        title: part.title ?? part.name,
        ...(part.summary && { summary: part.summary }),
        files: arranged(summary.files ?? [], fontsFolder(context.root, summary)).map((file) => ({ ...file, ...(part.group === "apps" && { platforms: platformsOf(file.path, part, states) }) })),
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
