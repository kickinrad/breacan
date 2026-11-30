// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page's server part: GET /api/theme, the theme's facts that the shell's state lacks, and GET /file/<path>,
// which opens a file an output wrote. Each fact is read from the command context on its own, so one that fails says so
// and the others still show.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ROLES } from "breacan";
import { cssValue } from "breacan/css";
import { json, NO_STORE, type Studio, type View } from "../../respond.ts";

/** The roles a platform base's mapping table is held to, as the coverage tests count them. */
const COLOURS = ROLES.filter((role) => role.type === "color" && !role.optional);
const SOURCES = ["published", "derived", "judged", "kept"] as const;
/** The apple output's options that say how much of the theme's look it keeps. */
const DIAL = ["dial", "keep", "take"];

const attempt = async <T>(work: () => Promise<T>): Promise<T | { error: string }> => {
  try { return await work(); } catch (error) { return { error: (error as Error).message }; }
};

export default ({ context, live }: Studio): View => {
  const outputs = () => context.outputs();

  // What the theme sets itself, mode by mode: a literal value, or a palette colour a role names. A role that merely
  // follows one the theme set (color.focus, which aliases the accent) is the base's, so it is left out, as are the
  // palette's own entries.
  const overrides = () => live.current().permutations.map(({ mode, tokens }) => ({
    mode: mode.name,
    values: tokens
      .filter((token) => token.setBy === "theme" && !token.path.startsWith("palette.") && (token.alias === undefined || token.alias.startsWith("palette.")))
      .map((token) => ({ path: token.path, value: cssValue(token), set: token.set, ...(token.alias && { palette: token.alias.slice("palette.".length) }) })),
  }));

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

  return {
    async route(_, url) {
      if (url.pathname === "/api/theme") {
        const [theme, found, platforms, exceptions] = await Promise.all([attempt(() => context.theme()), attempt(outputs), attempt(coverage), attempt(contrast)]);
        return json({ theme, outputs: found, platforms, contrast: exceptions, overrides: overrides() });
      }
      const opened = url.pathname.match(/^\/file\/(.+)$/);
      if (!opened) return undefined;
      // Only a file an output wrote, as the receipt lists it: the route opens no other file of the project.
      let path: string;
      try { path = decodeURIComponent(opened[1]!); } catch { return new Response("Not found", { status: 404 }); }
      const listed = await attempt(outputs);
      if (!Array.isArray(listed) || !listed.some((each) => each.files?.includes(path))) return new Response("Not found", { status: 404 });
      const text = await readFile(join(context.root, path), "utf8").catch(() => undefined);
      if (text === undefined) return new Response("Not found", { status: 404 });
      // Plain text, never run as a page, whatever the file is.
      return new Response(text, { headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox" } });
    },
  };
};
