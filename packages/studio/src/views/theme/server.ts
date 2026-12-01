// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page's server part: GET /api/theme, the theme's facts that the shell's state lacks, and GET /file/<path>,
// which opens a file an output wrote. Each fact is read from the command context on its own, so one that fails says so
// and the others still show.
import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, join, relative } from "node:path";
import { ROLES, type Problem } from "breacan";
import { SPEC } from "breacan/components";
import { cssValue } from "breacan/css";
import { flatten, tableFor } from "../editor/server.ts";
import { json, NO_STORE, type Studio, type View } from "../../respond.ts";

/** The roles a platform base's mapping table is held to, as the coverage tests count them. */
const COLOURS = ROLES.filter((role) => role.type === "color" && !role.optional);
const SOURCES = ["published", "derived", "judged", "kept"] as const;
/** The apple output's options that say how much of the theme's look it keeps. */
const DIAL = ["dial", "keep", "take"];
/** The tables of theme.toml whose values the theme sets over its base, in a scope and under each platform. */
const TABLES = ["palette", "roles", "components", "tokens", "fonts", "derived"];
const PLATFORM_TABLES = ["roles", "components", "tokens"];
/** A contrast problem's message: the pair, its ratio, and the floor, which a component token says belongs to a role. */
const PAIR = /^(\S+) \((#\w+)\) reads ([\d.]+):1 on (\S+) \((#\w+)\), below the ([\d.]+):1 (.*)$/;

const isTable = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
export const attempt = async <T>(work: () => Promise<T>): Promise<T | { error: string }> => {
  try { return await work(); } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
};

/** Where a part of a component is in studio: the component's page and the part the inspector opens. */
const partLink = (token: string, mode: string) => {
  const [, component, ...rest] = token.split(".");
  const spec = SPEC.components[component as keyof typeof SPEC.components] as { parts: Record<string, unknown> } | undefined;
  const part = spec && rest.find((segment) => segment in spec.parts);
  return part ? { view: "component", name: component!, part, mode } : undefined;
};

/** The contrast problems as one row per role pair, with the places each fails and the component parts it reaches. */
// A path as `path.relative` gives it that leaves the project: the folder above, under it, or absolute; `..x.txt` is inside.
const leaves = (at: string) => /^\.\.([\\/]|$)/.test(at) || isAbsolute(at);

export const grouped = (problems: Problem[]) => {
  // Each place a pair fails in (a mode, a platform's mode) has its own ratio.
  type Place = { at: string; reads: number };
  const roles = new Map<string, { role: string; mode: string; pairs: Map<string, { on: string; floor: number; where: Place[] }>; parts: Map<string, { token: string; on: string; where: Place[]; link?: ReturnType<typeof partLink> }> }>();
  const others: Problem[] = [];
  for (const problem of problems) {
    const found = problem.kind === "contrast" ? PAIR.exec(problem.message) : null;
    if (!found) { others.push(problem); continue; }
    const [, fg, , reads, on, , floor, tail] = found;
    const role = /^that (\S+) needs$/.exec(tail!)?.[1] ?? fg!;
    const group = roles.get(role) ?? roles.set(role, { role, mode: problem.mode ?? "", pairs: new Map(), parts: new Map() }).get(role)!;
    const where = `${problem.mode ?? "default"}${problem.platform ? ` (${problem.platform})` : ""}`;
    const entry = role === fg
      ? group.pairs.get(on!) ?? group.pairs.set(on!, { on: on!, floor: Number(floor), where: [] }).get(on!)!
      : group.parts.get(`${fg}\0${on}`) ?? group.parts.set(`${fg}\0${on}`, { token: fg!, on: on!, where: [], link: partLink(fg!, problem.mode ?? "") }).get(`${fg}\0${on}`)!;
    // A part that two of a role's surfaces reach, or one that sits in two variants, is listed once for a place.
    if (!entry.where.some((each) => each.at === where)) entry.where.push({ at: where, reads: Number(reads) });
  }
  return {
    others,
    roles: [...roles.values()].map(({ role, mode, pairs, parts }) => ({ role, mode, pairs: [...pairs.values()], parts: [...parts.values()] })),
  };
};

export default ({ context, live }: Studio): View => {
  const outputs = () => context.outputs();

  // Every value the theme's own file sets, mode by mode, with the table it sits in: the plain tables hold for the default
  // mode, and a mode's own tables add to them. A value reads as the build resolved it when the build has a token for it.
  const overrides = () => {
    const { toml, permutations, statesModes } = live.current();
    const first = permutations[0]?.mode.name;
    const scopes = (mode: string): [string, Record<string, unknown>][] => {
      const own = isTable(toml.modes) && isTable(toml.modes[mode]) ? toml.modes[mode] as Record<string, unknown> : undefined;
      const at = (scope: Record<string, unknown>, prefix: (table: string) => string): [string, Record<string, unknown>][] => [
        ...TABLES.map((table): [string, Record<string, unknown>] => [prefix(table), table === "derived" && isTable(scope.derived) ? scope.derived : flatten(scope[table])]),
        ...Object.entries(isTable(scope.platform) ? scope.platform : {}).flatMap(([name, value]) => PLATFORM_TABLES.map((table): [string, Record<string, unknown>] => [prefix(`platform.${name}.${table}`), flatten(isTable(value) ? value[table] : undefined)])),
      ];
      return [...at(toml, (table) => table), ...(statesModes && mode !== first && own ? at(own, (table) => tableFor(live, mode, table as "roles")) : [])];
    };
    return permutations.map(({ mode, tokens, components }) => {
      const palette = { ...(isTable(toml.palette) ? toml.palette : {}), ...(isTable(toml.modes) && isTable(toml.modes[mode.name]) && isTable((toml.modes[mode.name] as Record<string, unknown>).palette) ? (toml.modes[mode.name] as Record<string, Record<string, unknown>>).palette : {}) };
      const resolved = new Map([...tokens, ...components].map((token) => [token.path, token]));
      // A mode's own value replaces the default mode's for the same path in the same kind of table.
      const rows = new Map<string, { table: string; path: string; value: string; palette?: string; link?: { view: string; name?: string; part?: string; mode: string }; focus?: { role?: string; id?: string } }>();
      for (const [table, values] of scopes(mode.name)) {
        const kind = table.replace(/^modes\.[^.]+\./, "");
        for (const [path, written] of Object.entries(values)) {
          // A palette colour and a derived one are tokens of the palette; the rest are tokens by their own path.
          const token = resolved.get(kind === "palette" || kind === "derived" ? `palette.${path}` : path);
          let value = typeof written === "string" ? written : Array.isArray(written) ? written.join(", ") : isTable(written) ? JSON.stringify(written) : String(written);
          if (token) { try { value = cssValue(token); } catch { /* a composite shows as written */ } }
          rows.set(`${kind}\0${path}`, {
            table, path, value, ...(typeof written === "string" && kind === "roles" && written in palette && { palette: written }),
            ...(kind === "roles" ? { link: { view: "palette", mode: mode.name }, focus: { role: path } }
              : kind === "palette" ? { link: { view: "palette", mode: mode.name }, focus: { id: `palette-${path}` } }
                : kind === "components" ? ((link) => (link ? { link } : {}))(partLink(path, mode.name)) : {}),
          });
        }
      }
      return { mode: mode.name, values: [...rows.values()] };
    });
  };

  const coverage = async () => {
    const theme = await context.theme();
    const mappings = await context.mappings();
    const found = await outputs();
    return Object.entries(theme.platformBases).map(([platform, chain]) => {
      const mapping = mappings[platform];
      const count = (source: string) => COLOURS.filter((role) => mapping?.[role.path]?.source === source).length;
      const options = found.find((each) => each.platform === platform && DIAL.some((key) => key in each.options))?.options;
      return {
        platform, chain, total: COLOURS.length,
        ...(mapping ? Object.fromEntries(SOURCES.map((source) => [source, count(source)])) : { error: `the base ${platform} returns no mapping table` }),
        ...(mapping && { resolved: COLOURS.filter((role) => mapping[role.path]?.resolved).length }),
        ...(options && { dial: Object.fromEntries(DIAL.filter((key) => key in options).map((key) => [key, options[key]])) }),
      };
    });
  };

  // The theme's [contrast] exceptions and the kit pairs it lowers, as the last build measured them.
  const contrast = async () => {
    const held = JSON.parse(await readFile(join(context.root, "breacan.receipt.json"), "utf8")) as { contrast?: unknown[]; lowered?: unknown[] };
    return { exceptions: held.contrast ?? [], lowered: held.lowered ?? [] };
  };

  // The real path of a file inside the project, or undefined: a path that leads out of it, by `..` or by a link, opens nothing.
  const inside = async (path: string) => {
    const [root, real] = await Promise.all([realpath(context.root), realpath(join(context.root, path)).catch(() => undefined)]);
    if (real === undefined) return undefined;
    const at = relative(root, real);
    // A file inside the project, and a regular one: a pipe would hold the request open.
    return at && !leaves(at) && (await stat(real).then((each) => each.isFile(), () => false)) ? real : undefined;
  };

  // A write from this page only, as the edit route holds it: the browser sends Origin on a cross-site POST, and a JSON body
  // needs a preflight this server never grants.
  const ours = (request: Request) => request.headers.get("origin") === `http://${request.headers.get("host")}` && request.headers.get("content-type") === "application/json";

  // Where the core roles' values come from in the default mode, as the build resolved them: each role the build gives a token
  // is the theme's when theme.toml's [roles] or [tokens] states it and the build took the value as the theme's, and the base
  // chain's (or a kit's it starts from) otherwise. Palette colours are not roles: they are counted apart, from [palette] and [derived].
  const roleOrigins = () => {
    const { permutations, toml } = live.current();
    const tokens = new Map((permutations[0]?.tokens ?? []).map((token) => [token.path, token]));
    const stated = new Set([...Object.keys(flatten(toml.roles)), ...Object.keys(flatten(toml.tokens))]);
    const roles = ROLES.filter((role) => tokens.has(role.path));
    const set = roles.filter((role) => stated.has(role.path) && tokens.get(role.path)!.setBy === "theme").length;
    return { total: roles.length, set, fromBase: roles.length - set, palette: Object.keys(flatten(toml.palette)).length + (isTable(toml.derived) ? Object.keys(toml.derived).length : 0) };
  };

  return {
    // Whether theme.toml parses: the modes and values the page lists come from its text, so they are not read when it does not.
    state: () => ({ themeParsed: live.current().parsed }),
    async route(request, url) {
      // Builds again, as `breacan build` does, so outputs edited by hand, or out of date, match the theme again.
      if (url.pathname === "/api/rebuild" && request.method === "POST") {
        if (!ours(request)) return json({ error: "A rebuild comes from a page this server serves" }, 403);
        try { await live.serial(() => live.built()); return json({ rebuilt: true }); }
        catch (error) { return json({ error: error instanceof Error ? error.message : String(error) }, 400); }
      }
      if (url.pathname === "/api/theme") {
        const [theme, found, platforms, exceptions, problems] = await Promise.all([attempt(() => context.theme()), attempt(outputs), attempt(coverage), attempt(contrast), live.fresh()]);
        return json({ theme, outputs: found, platforms, contrast: exceptions, overrides: overrides(), roles: roleOrigins(), check: grouped(problems) });
      }
      const opened = url.pathname.match(/^\/file\/(.+)$/);
      if (!opened) return undefined;
      // Only a file an output wrote, as the receipt lists it, and only one inside the project: the route opens no other file.
      let path: string;
      try { path = decodeURIComponent(opened[1]!); } catch { return new Response("Not found", { status: 404 }); }
      const listed = await attempt(outputs);
      if (!Array.isArray(listed) || !listed.some((each) => each.files?.includes(path))) return new Response("Not found", { status: 404 });
      const real = await inside(path);
      const text = real === undefined ? undefined : await readFile(real, "utf8").catch(() => undefined);
      if (text === undefined) return new Response("Not found", { status: 404 });
      // Plain text, never run as a page, whatever the file is.
      return new Response(text, { headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox" } });
    },
  };
};
