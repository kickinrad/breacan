// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Adaptations page's server part. GET /api/adaptations gives each design language the project's outputs draw the
// theme in: whether the theme stands on it (Native), the outputs that use it with the Look each holds, and its
// translation table, a row for each role the language sets: the theme's value, the language's value and where the
// language's value comes from, by mode. Which one an output takes follows its Look, which the page reads from the
// outputs' parts.
import { lookPartOf, ROLES, type Mapping, type MappingRow, type Token } from "breacan";
import { cssValue } from "breacan/css";
import { languageName } from "../../names.ts";
import { json, type Studio, type View } from "../../respond.ts";
import { LOOK_PART_NAMES, looksOf, systemNames, systemsOf } from "../outputs/server.ts";
import { sourceWords } from "../theme/server.ts";

/** What the language's value is, in the page's words: the language's own, computed from its values, or our own pick. */
const SOURCE: Record<MappingRow["source"], (language: string) => string | undefined> = {
  published: (language) => `From ${language}`,
  derived: () => "Computed",
  judged: () => "Our pick",
  kept: () => undefined,
};

const failure = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default ({ context, live }: Studio): View => {
  const table = async (platform: string) => {
    const build = live.current();
    if (build.unbuilt !== undefined) throw new Error(build.unbuilt);
    const language = languageName(platform);
    const chain = build.systemBases[platform] ?? [platform];
    const mappings: Record<string, Mapping> = build.mappings;
    // The words for where the theme's own value comes from. A theme whose sources cannot be read still gets its table,
    // with the reason beside it.
    let sourcesError: string | undefined;
    const sources = (() => { try { return sourceWords(build.report, build.reportError); } catch (error) { sourcesError = failure(error); return undefined; } })();
    const byPath = (tokens: Token[]) => new Map<string, Token>(tokens.map((token) => [token.path, token]));
    // The language alone, by mode: the platform base's own values, with none of the theme's.
    const alone = new Map((build.systems[platform]?.language ?? []).map(({ mode, tokens }) => [mode.name, byPath(tokens)]));
    const byMode = build.permutations.map(({ mode, tokens }) => ({ mode, tokens: byPath(tokens) }));
    const rows = ROLES.flatMap((role) => {
      const part = lookPartOf(role.path);
      // The language's row for the role: the first table down its chain that fills it rather than keeping the value below.
      const row = chain.map((base) => mappings[base]?.[role.path]).find((each) => each && each.source !== "kept");
      const source = row && SOURCE[row.source](language);
      if (!part || !row || !source) return [];
      const values = Object.fromEntries(byMode.map(({ mode, tokens }) => {
        const own = tokens.get(role.path);
        const theirs = alone.get(mode.name)?.get(role.path);
        return [mode.name, { theme: own && cssValue(own), ...(sources && { themeFrom: sources.of(mode.name)(role.path) }), language: theirs && cssValue(theirs) }];
      }));
      return [{ path: role.path, kind: role.type, part, source, values }];
    });
    return { parts: LOOK_PART_NAMES.map((part) => ({ part, rows: rows.filter((row) => row.part === part) })).filter((group) => group.rows.length), ...(sourcesError && { sourcesError }) };
  };

  const read = async () => {
    await live.fresh();
    const build = live.current();
    // Each platform's state from the last good build, read with the rest of it, so a theme.toml that stops parsing
    // keeps the page; before any build has a report, the platforms as they read now.
    const states = live.current().report?.platforms ?? await context.platforms();
    const parts = context.parts("output");
    const systems = systemNames(context.parts("base"));
    const names = [...new Set([...Object.keys(build.systems), ...parts.flatMap((part) => systemsOf(part, states, systems))])];
    return {
      modes: build.permutations.map(({ mode }) => mode.name),
      adaptations: await Promise.all(names.map(async (name) => {
        const users = parts.filter((part) => systemsOf(part, states, systems).includes(name));
        return {
          name,
          title: languageName(name),
          // The theme stands on the language: it is in the foundation's chain, kits included.
          native: build.foundation === name || build.bases.includes(name),
          outputs: users.map((part) => {
            return { name: part.name, title: part.title ?? part.name, looks: looksOf(part, states, systems).filter((look) => look.language === name) };
          }),
          table: await table(name).catch((error) => ({ error: failure(error) })),
        };
      })),
    };
  };

  return {
    state: () => ({ adaptations: [...new Set([...Object.keys(live.current().systems), ...context.parts("output").flatMap((part) => (part.system ? [part.system] : []))])].map((name) => ({ name, title: languageName(name) })) }),
    async route(request, url) {
      if (url.pathname !== "/api/adaptations" || request.method !== "GET") return undefined;
      try { return json(await read()); } catch (error) { return json({ error: failure(error) }, 500); }
    },
  };
};
