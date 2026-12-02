// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Outputs page's server part. GET /api/outputs gives each output the project has, grouped as Apps, Tools and
// Agents: what it is for, the snippet an app copies, its files and whether the receipt holds them, its Looks and what
// it adds (panels, checks, actions). POST /api/look sets one part or preset of an output's Look: it writes
// breacan.config.ts through the core's `writeLook`, the function `breacan look` calls, and rebuilds.
import { buildFreshAsync, LOOK_DEFAULT, LOOK_PARTS, lookPresets, lookValue, OUTPUT_GROUPS, readLook, writeLook, type OutputPart, type OutputSummary } from "breacan";
import { languageName } from "../../names.ts";
import { fromPage, json, type Studio, type View } from "../../respond.ts";

/** The groups the page lists, in its order. */
const GROUPS: Record<(typeof OUTPUT_GROUPS)[number], string> = { apps: "Apps", tools: "Tools", agents: "Agents" };
/** The parts of a Look, in the order the page lists them. */
export const LOOK_PART_NAMES = Object.keys(LOOK_PARTS);

/** The platforms an output draws: the one it needs and each it has a Look in, once each. */
export const platformsOf = (part: Pick<OutputPart, "platform" | "looks">) => [...new Set([part.platform, ...Object.values(part.looks ?? {})].filter((each): each is string => each !== undefined))];

/** An output's Look in `language`, as its option holds it, or the reason the option does not read. */
export const lookOf = (output: OutputSummary, option: string, language: string) => {
  const value = output.options[option] as string | undefined;
  try {
    const parts = readLook(value ?? LOOK_DEFAULT, language, `output ${output.name}, option ${option}`);
    const written = lookValue(parts, language);
    return { option, language, name: languageName(language), value: written, presets: lookPresets(language), preset: lookPresets(language).includes(written) ? written : undefined, parts: Object.fromEntries(LOOK_PART_NAMES.map((part) => [part, parts[part as keyof typeof parts]])) };
  } catch (error) {
    return { option, language, name: languageName(language), error: error instanceof Error ? error.message : String(error) };
  }
};

const failure = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default ({ context, live }: Studio): View => {
  const describe = (part: OutputPart, summary: OutputSummary) => {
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
      looks: Object.entries(summary.looks ?? {}).map(([option, language]) => lookOf(summary, option, language)),
      adaptations: platformsOf(part).map((name) => ({ name, title: languageName(name) })),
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
    const parts = new Map(context.parts("output").map((part) => [part.name, part]));
    const outputs = listed.flatMap((summary) => { const part = parts.get(summary.name); return part ? [describe(part, summary)] : []; });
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
        if (!fromPage(request)) return json({ error: "A Look is set from a page this server serves" }, 403);
        let body: unknown;
        try { body = await request.json(); } catch { return json({ error: "The request is not JSON" }, 400); }
        if (body === null || typeof body !== "object" || Array.isArray(body)) return json({ error: "A Look change names an output, an option and a list of settings" }, 400);
        const { output: name, option, settings } = body as { output?: unknown; option?: unknown; settings?: unknown };
        if (typeof name !== "string" || typeof option !== "string" || !Array.isArray(settings) || !settings.every((each) => typeof each === "string")) return json({ error: "A Look change names an output, an option and a list of settings" }, 400);
        try {
          // One change at a time, like an edit of theme.toml: the config, the build and the state move together.
          const value = await live.serial(async () => {
            await live.fresh();
            const output = (await context.outputs()).find((each) => each.name === name);
            if (!output) throw new Error(`there is no output "${name}"`);
            // The build runs in a new process that studio awaits, and it is the only build: studio then reads its result.
            const { value } = await writeLook(context.root, output, option, settings as string[], buildFreshAsync);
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
