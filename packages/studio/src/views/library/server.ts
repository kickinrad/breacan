// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Preview's server part: what its panel lists and its compare bar offers, its columns, and the frames. The panel lists
// the spec's screens and components (Shared) and each column's own previews: a section of its page with an `id` that is
// neither a screen nor a component, such as Material's elevation levels. The compare bar's states and variants are each
// component's gallery cases, named as every renderer's gallery names them (`data-case`).
//
// `viewports` gives each size a frame or a screen is drawn at (the core's `VIEWPORTS`): the bar's Size choice and a
// project's own screen's column both read it. A screen's column is drawn from the Project place's frames.
//
// A column is a platform that is on, from the snapshot studio holds (`report.platforms`): the system it follows, its
// blend, and the output whose renderer draws it (`drawer`). Its frame is that renderer's page for the platform, at
// /frame/<platform>/, with the files it names beside it under that folder, with the faces it names loaded (`withFaces`
// from breacan/fonts). When theme.toml stops building, a frame keeps the last page that drew, so Preview still shows the
// last good build.
//
// POST /api/blend moves one platform's blend, a stop or a part, through the core's `writeBlend`, the function
// `breacan blend` calls, and rebuilds. GET /api/blend?platform=<platform> gives the side-by-side table: for each role the
// system sets, the theme's value, the system's value and where the system's value comes from, by mode.
import { extname } from "node:path";
import { buildFreshAsync, BLEND_PARTS, VIEWPORTS, blendPartOf, blendPresets, blendValue, PLATFORMS, readBlend, ROLES, writeBlend, type Mapping, type MappingRow, type Platform, type PlatformState, type RenderedPage, type Token } from "breacan";
import { axes, casesOf, combos, SPEC } from "breacan/components";
import { cssValue } from "breacan/css";
import { withFaces } from "breacan/fonts";
import { languageName, PLATFORM_NAMES } from "../../names.ts";
import { bodyOf, esc, fromPage, html, json, NO_STORE, type Studio, type View } from "../../respond.ts";
import { sourceWords } from "../theme/server.ts";

const TYPES: Record<string, string> = { ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".json": "application/json" };

// Each component's gallery cases (`casesOf`, as the renderers label them in `data-case`). Each case carries its axis values and
// its state ("default" for none), which the compare bar's chips match: a chip per axis value and one per state.
const CASES = Object.fromEntries(Object.entries(SPEC.components).map(([name, component]) => {
  const first = combos(component)[0]!;
  const cases = casesOf(component).map(({ label, state, combo }) => ({ label, values: combo ?? first, state }));
  return [name, { axes: axes(component).filter((axis) => axis.values.length > 1), states: ["default", ...cases.flatMap((one) => (one.state === "default" ? [] : [one.state]))], cases }];
}));

// A renderer page's own previews: each top-level section with an id that marks no screen or component, by its heading.
const SECTION = /<section\b([^>]*)>\s*<h2[^>]*>([^<]*)<\/h2>/g;
const previewsIn = (page: string) => [...page.matchAll(SECTION)]
  .filter(([, attributes]) => !/\bdata-(component|screen)=/.test(attributes!))
  .flatMap(([, attributes, title]) => { const id = attributes!.match(/\bid="([^"]+)"/)?.[1]; return id ? [{ id, title: title!.trim() || id }] : []; });

/** The parts of a blend, in the order Fine-tune lists them. */
const PART_NAMES = Object.keys(BLEND_PARTS);

/** What the system's value is, in studio's words: the system's own, computed from its values, or our own pick. */
const SOURCE: Record<MappingRow["source"], (system: string) => string | undefined> = {
  published: (system) => `From ${system}`,
  derived: () => "Computed",
  judged: () => "Our pick",
  kept: () => undefined,
};

const failure = (error: unknown) => (error instanceof Error ? error.message : String(error));
const isPlatform = (value: unknown): value is Platform => (PLATFORMS as readonly unknown[]).includes(value);

/**
 * A platform's blend as studio shows it: its four stops, theme first and the system's own name last, the stop it is
 * nearest (`stop`), whether parts differ from that stop, and each part's side. A blend that does not read says why.
 */
export const blendOf = (platform: Platform, { follows, blend }: PlatformState) => {
  try {
    const parts = readBlend(blend, follows, `platforms.${platform}`);
    const value = blendValue(parts, follows);
    const [stop, ...tuned] = value.split(",").map((each) => each.trim());
    return { value, stops: blendPresets(follows).reverse(), stop, tuned: tuned.length > 0, parts: Object.fromEntries(PART_NAMES.map((part) => [part, parts[part as keyof typeof parts]])) };
  } catch (error) {
    return { value: blend, error: failure(error) };
  }
};

export default async ({ context, live, dev }: Studio): Promise<View> => {
  const systems = () => context.parts("base").filter((base) => base.system).map((base) => base.name);
  // Each platform that is on, from the snapshot studio holds; before any build has drawn, as the config reads now.
  const states = async (): Promise<Partial<Record<Platform, PlatformState & Partial<{ drawer: string; undrawn: string }>>>> =>
    live.current().report?.platforms ?? await context.platforms();
  // The output that draws a platform, as the held snapshot names it, so no request reads theme.toml again for it; it
  // fails in drawer()'s words when nothing can. Before a build has drawn, the snapshot holds no state, and drawer() reads.
  const drawerFor = async (platform: Platform) => {
    const state = (await states())[platform];
    if (state?.drawer !== undefined) return state.drawer;
    if (state?.undrawn !== undefined) throw new Error(state.undrawn);
    return context.drawer(platform);
  };

  // The last page each frame drew, by its folder: a column's, /platform/<platform>/, or an output's, /frame/<output>/,
  // which the Theme page's live components show.
  const lastGood = new Map<string, RenderedPage>();
  // The columns whose last draw failed, while theme.toml builds: the panel keeps each one's group and says so, and
  // studio's log gives the cause.
  const undrawn = new Set<string>();
  const draw = async (folder: string, label: string, render: () => Promise<RenderedPage>) => {
    try {
      const drawn = withFaces(await render(), import.meta.dir);
      lastGood.set(folder, drawn);
      undrawn.delete(folder);
      return drawn;
    } catch (error) {
      // theme.toml does not build: the last page that drew stands in, as the files on disk do.
      const kept = live.problem() !== undefined && lastGood.get(folder);
      if (kept) return kept;
      if (live.problem() === undefined && !undrawn.has(folder)) console.error(`studio: ${label} could not be drawn: ${failure(error)}`);
      if (live.problem() === undefined) undrawn.add(folder);
      throw error;
    }
  };
  const page = (platform: Platform) => draw(`platform/${platform}`, PLATFORM_NAMES[platform], async () => context.render(await drawerFor(platform), platform));
  // Each column draws once now, so the panel lists its previews before any frame loads.
  const first = await states().catch(() => ({}));
  await Promise.all((Object.keys(first) as Platform[]).map((platform) => page(platform).catch(() => undefined)));

  // A column: the platform, the system it follows (none, for a foundation that is no system), its blend and the
  // output that draws it, or why nothing does.
  const drawers = new Map<string, string>();
  const columns = async () => {
    const known = systems();
    return Promise.all(Object.entries(await states()).map(async ([platform, state]) => {
      const system = known.includes(state.follows);
      // While theme.toml does not build, a column keeps the output that drew its last good page.
      const drawer = await drawerFor(platform as Platform).then((name) => { drawers.set(platform, name); return { drawer: name }; },
        (error) => (live.problem() !== undefined && drawers.has(platform) ? { drawer: drawers.get(platform)! } : { drawError: failure(error) }));
      return { platform, title: PLATFORM_NAMES[platform as Platform], follows: state.follows, name: languageName(state.follows), ...(system && { system: languageName(state.follows), blend: blendOf(platform as Platform, state) }), ...drawer };
    }));
  };
  const previews = (platforms: string[]) => platforms.flatMap((platform) => previewsIn(lastGood.get(`platform/${platform}`)?.html ?? "").map(({ id, title }) => ({ name: `${platform}.${id}`, column: platform, id, title })));

  // The side-by-side table of the system `platform` follows: a row for each role the system sets, by part, with the
  // theme's value, the system's value and where the system's value comes from, by mode.
  const table = (follows: string) => {
    const build = live.current();
    if (build.unbuilt !== undefined) throw new Error(build.unbuilt);
    const system = languageName(follows);
    const chain = build.systemBases[follows] ?? [follows];
    const mappings: Record<string, Mapping> = build.mappings;
    // The words for where the theme's own value comes from. A theme whose sources cannot be read still gets its table,
    // with the reason beside it.
    let sourcesError: string | undefined;
    const sources = (() => { try { return sourceWords(build.report, build.reportError); } catch (error) { sourcesError = failure(error); return undefined; } })();
    const byPath = (tokens: Token[]) => new Map<string, Token>(tokens.map((token) => [token.path, token]));
    // The system alone, by mode: its base's own values, with none of the theme's.
    const alone = new Map((build.systems[follows]?.language ?? []).map(({ mode, tokens }) => [mode.name, byPath(tokens)]));
    const byMode = build.permutations.map(({ mode, tokens }) => ({ mode, tokens: byPath(tokens) }));
    const rows = ROLES.flatMap((role) => {
      const part = blendPartOf(role.path);
      // The system's row for the role: the first table down its chain that fills it rather than keeping the value below.
      const row = chain.map((base) => mappings[base]?.[role.path]).find((each) => each && each.source !== "kept");
      const source = row && SOURCE[row.source](system);
      if (!part || !row || !source) return [];
      const values = Object.fromEntries(byMode.map(({ mode, tokens }) => {
        const own = tokens.get(role.path);
        const theirs = alone.get(mode.name)?.get(role.path);
        return [mode.name, { theme: own && cssValue(own), ...(sources && { themeFrom: sources.of(mode.name)(role.path) }), system: theirs && cssValue(theirs) }];
      }));
      return [{ path: role.path, kind: role.type, part, source, values }];
    });
    return { parts: PART_NAMES.map((part) => ({ part, rows: rows.filter((row) => row.part === part) })).filter((group) => group.rows.length), ...(sourcesError && { sourcesError }) };
  };

  // GET: the side-by-side table of the system a platform follows. POST: one platform's blend moved, then a build.
  const blend = async (request: Request, url: URL) => {
    if (request.method === "GET") {
      const platform = url.searchParams.get("platform");
      try {
        const state = (await states())[platform as Platform];
        if (!state) throw new Error(`${JSON.stringify(platform)} is not a platform that is on here`);
        if (!systems().includes(state.follows)) throw new Error(`${PLATFORM_NAMES[platform as Platform]} follows no design system, so it has no values beside the theme's`);
        return json({ modes: live.current().permutations.map(({ mode }) => mode.name), ...table(state.follows) });
      } catch (error) { return json({ error: failure(error) }, 400); }
    }
    if (request.method !== "POST") return undefined;
    if (!fromPage(request)) return json({ error: "A blend is changed from a page this server serves" }, 403);
    let body: unknown;
    try { body = await request.json(); } catch { return json({ error: "The request is not JSON" }, 400); }
    const shape = "A blend change names a platform and a list of changes";
    if (body === null || typeof body !== "object" || Array.isArray(body)) return json({ error: shape }, 400);
    const { platform, changes } = body as { platform?: unknown; changes?: unknown };
    // An empty list would write the blend the platform already has, or theme where it has none: it is no change.
    if (typeof platform !== "string" || !Array.isArray(changes) || changes.length === 0 || !changes.every((each) => typeof each === "string")) return json({ error: shape }, 400);
    try {
      // One change at a time, like an edit of theme.toml: the config, the build and the state move together.
      const value = await live.serial(async () => {
        await live.fresh();
        // The blend as the config holds it now, not as the last build read it.
        const state = (await context.platforms())[platform as Platform];
        if (!state) throw new Error(`${JSON.stringify(platform)} is not a platform that is on here`);
        // The build runs in a new process that studio awaits, and it is the only build: studio then reads its result.
        const { value } = await writeBlend(context.root, platform as Platform, state, changes as string[], buildFreshAsync);
        await live.refresh();
        return value;
      });
      return json({ value });
    } catch (error) { return json({ error: failure(error) }, 400); }
  };

  // The design system each renderer draws: a system's base draws its own, and an output the one it needs, or null for
  // one that draws the theme with no system. The Theme page's live components and the inspector name a frame by it.
  const systemOf = () => {
    const renderers = context.renderers();
    return Object.fromEntries([
      ...context.parts("base").filter((base) => renderers.includes(base.name)).map((base) => [base.name, base.name]),
      ...context.parts("output").filter((output) => renderers.includes(output.name)).map((output) => [output.name, output.system ?? null]),
    ]);
  };

  return {
    // `kept`: the columns whose frame shows the last page that drew, while theme.toml does not build.
    state: async () => {
      let shown: Awaited<ReturnType<typeof columns>> = [];
      let columnsError: string | undefined;
      try { shown = await columns(); } catch (error) { columnsError = failure(error); }
      const platforms = shown.map((each) => each.platform);
      return {
        screens: Object.keys(SPEC.screens), components: Object.keys(SPEC.components), cases: CASES, columns: shown, ...(columnsError && { columnsError }),
        previews: previews(platforms), renderers: context.renderers(), systemOf: systemOf(), viewports: VIEWPORTS, undrawn: platforms.filter((each) => undrawn.has(`platform/${each}`)), dev,
        kept: live.problem() === undefined ? [] : platforms.filter((each) => lastGood.has(`platform/${each}`)),
      };
    },
    async route(request, url) {
      if (url.pathname === "/api/blend") return blend(request, url);
      const framed = url.pathname.match(/^\/(platform|frame)\/([^/]+)\/(.*)$/);
      if (!framed) return undefined;
      const name = decodeURIComponent(framed[2]!);
      const [, kind, , file] = framed;
      let drawn;
      if (kind === "platform") {
        if (!isPlatform(name) || !(name in await states().catch(() => ({})))) return new Response("Not found", { status: 404 });
        try { drawn = await page(name); }
        catch (error) { return file ? new Response("Not found", { status: 404 }) : html(failed(PLATFORM_NAMES[name], failure(error), live.problem() !== undefined)); }
      } else {
        if (!context.renderers().includes(name)) return new Response("Not found", { status: 404 });
        try { drawn = await draw(`frame/${name}`, name, () => context.render(name)); }
        catch (error) { return file ? new Response("Not found", { status: 404 }) : html(failed(name, failure(error), live.problem() !== undefined)); }
      }
      if (!file) return html(drawn.html);
      const wanted = decodeURIComponent(file);
      const found = drawn.files?.find((each) => each.path.replace(/^\.\//, "") === wanted);
      if (!found) return new Response("Not found", { status: 404 });
      return new Response(bodyOf(found.content), { headers: { ...NO_STORE, "Content-Type": TYPES[extname(wanted)] ?? "application/octet-stream" } });
    },
  };
};

// A frame that failed to draw: the reason, where the page would be, so the other frames still show.
const failed = (name: string, message: string, noBuild = false) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(name)}: not drawn</title>
<style>:root { color-scheme: light dark; } body { margin: 0; padding: 1rem; font: 0.875rem/1.5 system-ui, sans-serif; color: CanvasText; background: Canvas; } pre { white-space: pre-wrap; }</style>
</head>
<body data-error="${esc(name)}"><p>${esc(name)} could not be drawn:</p><pre>${esc(message)}</pre>${noBuild ? "<p>No build has drawn yet, so there is no earlier page to show. Fix theme.toml, and this frame draws.</p>" : ""}</body>
</html>
`;
