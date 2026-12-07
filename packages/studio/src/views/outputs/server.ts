// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Outputs page's server part. GET /api/outputs gives each output the project has, grouped as Apps, App themes, Tools
// and Agents: what it is for, the snippet an app copies, its files and whether the receipt holds them, the setting of
// each platform it runs on that follows a design system, and what it adds (panels, checks, actions). POST /api/look sets
// one part or stop of a platform's setting: it writes breacan.config.ts through the core's `writeLook`, the function
// `breacan look` calls, and rebuilds.
import { buildFreshAsync, LOOK_PARTS, lookPresets, lookValue, OUTPUT_GROUPS, readLook, writeLook, type BasePart, type OutputPart, type Platform, type PlatformState } from "breacan";
import { languageName } from "../../names.ts";
import { fromPage, json, type Studio, type View } from "../../respond.ts";

/** The groups the page lists, in its order. */
const GROUPS: Record<(typeof OUTPUT_GROUPS)[number], string> = { apps: "Apps", themes: "App themes", tools: "Tools", agents: "Agents" };
/** The parts of a Look, in the order the page lists them. */
export const LOOK_PART_NAMES = Object.keys(LOOK_PARTS);

/** The design systems an output draws: the one it needs and each its platforms follow, once each. `systems` names the project's. */
export const systemsOf = (part: Pick<OutputPart, "system" | "platforms">, states: Partial<Record<Platform, PlatformState>>, systems: string[]) =>
  [...new Set([part.system, ...(part.platforms ?? []).map((platform) => states[platform]?.follows)].filter((each): each is string => each !== undefined && systems.includes(each)))];

/** The setting of each platform the output runs on that follows a design system, or the reason one does not read. A platform on a foundation that is no system has none to show. */
export const looksOf = (part: Pick<OutputPart, "platforms">, states: Partial<Record<Platform, PlatformState>>, systems: string[]) =>
  (part.platforms ?? []).flatMap((platform) => { const state = states[platform]; return state && systems.includes(state.follows) ? [lookOf(platform, state)] : []; });

/** The project's design systems, by name. */
export const systemNames = (bases: readonly BasePart[]) => bases.filter((base) => base.system).map((base) => base.name);

/** A platform's setting, as the config holds it, or the reason it does not read. */
export const lookOf = (platform: Platform, { follows: language, setting }: PlatformState) => {
  try {
    const parts = readLook(setting, language, `platforms.${platform}`);
    const written = lookValue(parts, language);
    return { platform, language, name: languageName(language), value: written, presets: lookPresets(language), preset: lookPresets(language).includes(written) ? written : undefined, parts: Object.fromEntries(LOOK_PART_NAMES.map((part) => [part, parts[part as keyof typeof parts]])) };
  } catch (error) {
    return { platform, language, name: languageName(language), error: error instanceof Error ? error.message : String(error) };
  }
};

const failure = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default ({ context, live }: Studio): View => {
  const describe = (part: OutputPart, summary: Awaited<ReturnType<typeof context.outputs>>[number], states: Partial<Record<Platform, PlatformState>>) => {
    let snippet: string | undefined;
    let snippetError: string | undefined;
    try { snippet = part.snippet?.(summary.options as never) || undefined; } catch (error) { snippetError = failure(error); }
    const panels = context.panels().filter((each) => each.name === part.name).map((each) => each.title);
    return {
      name: part.name,
      title: part.title ?? part.name,
      addon: summary.addon,
      ...(part.summary && { summary: part.summary }),
      files: summary.files ?? [],
      // The receipt's word on the files: it holds them as they are, they differ from it, or no build has written them.
      state: summary.files === undefined ? "not-built" : summary.error === undefined ? "current" : "stale",
      ...(snippet && { snippet }),
      ...(snippetError && { snippetError }),
      looks: looksOf(part, states, systemNames(context.parts("base"))),
      adaptations: systemsOf(part, states, systemNames(context.parts("base"))).map((name) => ({ name, title: languageName(name) })),
      adds: {
        ...(context.renderers().includes(part.name) && { preview: true }),
        panels,
        checks: (part.checks ?? []).map((check) => check.name),
        actions: (part.actions ?? []).map((action) => action.summary),
      },
      group: part.group,
    };
  };

  const read = async () => {
    await live.fresh();
    const listed = await context.outputs();
    // Each platform's state from the last good build, read with the rest of it, so a theme.toml that stops parsing
    // keeps the page; before any build has a report, the platforms as they read now.
    const states = live.current().report?.platforms ?? await context.platforms();
    const parts = new Map(context.parts("output").map((part) => [part.name, part]));
    const outputs = listed.flatMap((summary) => { const part = parts.get(summary.name); return part ? [describe(part, summary, states)] : []; });
    return {
      groups: [...OUTPUT_GROUPS.map((key) => ({ key, title: GROUPS[key], outputs: outputs.filter((each) => each.group === key) })),
        // An output its addon gave no group lists last, so no output goes missing.
        { key: "other", title: "Other", outputs: outputs.filter((each) => each.group === undefined) }].filter((group) => group.outputs.length),
    };
  };

  return {
    async route(request, url) {
      if (url.pathname === "/api/outputs" && request.method === "GET") {
        try { return json(await read()); } catch (error) { return json({ error: failure(error) }, 500); }
      }
      if (url.pathname === "/api/look" && request.method === "POST") {
        if (!fromPage(request)) return json({ error: "A setting is changed from a page this server serves" }, 403);
        let body: unknown;
        try { body = await request.json(); } catch { return json({ error: "The request is not JSON" }, 400); }
        const shape = "A setting change names a platform and a list of settings";
        if (body === null || typeof body !== "object" || Array.isArray(body)) return json({ error: shape }, 400);
        const { platform, settings } = body as { platform?: unknown; settings?: unknown };
        if (typeof platform !== "string" || !Array.isArray(settings) || !settings.every((each) => typeof each === "string")) return json({ error: shape }, 400);
        try {
          // One change at a time, like an edit of theme.toml: the config, the build and the state move together.
          const value = await live.serial(async () => {
            await live.fresh();
            const state = (await context.platforms())[platform as Platform];
            if (!state) throw new Error(`there is no platform "${platform}" here`);
            // The build runs in a new process that studio awaits, and it is the only build: studio then reads its result.
            const { value } = await writeLook(context.root, platform as Platform, state, settings as string[], buildFreshAsync);
            await live.refresh();
            return value;
          });
          return json({ value });
        } catch (error) { return json({ error: failure(error) }, 400); }
      }
      return undefined;
    },
  };
};
