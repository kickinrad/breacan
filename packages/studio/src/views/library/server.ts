// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Library's server part: what its panel lists and its compare bar offers, and the frames. The panel lists the
// spec's screens and components (Shared) and each output's own previews: a section of its renderer's page with an `id`
// that is neither a screen nor a component, such as Material's elevation levels. The compare bar's states and variants
// are each component's gallery cases, named as every renderer's gallery names them (`data-case`).
//
// A frame is the page an output part with `render` draws from theme.toml as it holds it now, at /frame/<output>/, with
// the files it names beside it under that folder, with the faces it names loaded (`withFaces` from breacan/fonts). When theme.toml stops
// building, a frame keeps the last page that drew, so the Library still shows the last good build.
import { extname } from "node:path";
import type { RenderedPage } from "breacan";
import { axes, casesOf, combos, SPEC } from "breacan/components";
import { withFaces } from "breacan/fonts";
import { bodyOf, esc, html, NO_STORE, type Studio, type View } from "../../respond.ts";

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

export default async ({ context, live, dev }: Studio): Promise<View> => {
  // Every output of the project with a renderer, in the config's order. A project without one gets none.
  const renderers = context.renderers();
  // The platform each renderer's output serves, or null for one that draws the theme with no platform applied.
  const platformOf = Object.fromEntries(context.parts("output").filter((output) => renderers.includes(output.name)).map((output) => [output.name, output.platform ?? null]));
  const lastGood = new Map<string, RenderedPage>();
  // The outputs whose last draw failed, while theme.toml builds: the panel keeps each one's group and says so, and
  // studio's log gives the cause.
  const undrawn = new Set<string>();
  const page = async (name: string) => {
    try {
      const drawn = withFaces(await context.render(name), import.meta.dir);
      lastGood.set(name, drawn);
      undrawn.delete(name);
      return drawn;
    } catch (error) {
      // theme.toml does not build: the last page that drew stands in, as the outputs on disk do.
      const kept = live.problem() !== undefined && lastGood.get(name);
      if (kept) return kept;
      if (live.problem() === undefined && !undrawn.has(name)) console.error(`studio: ${name} could not be drawn: ${(error as Error).message}`);
      if (live.problem() === undefined) undrawn.add(name);
      throw error;
    }
  };
  // Each output draws once now, so the panel lists its previews before any frame loads.
  await Promise.all(renderers.map((name) => page(name).catch(() => undefined)));
  const previews = () => renderers.flatMap((output) => previewsIn(lastGood.get(output)?.html ?? "").map(({ id, title }) => ({ name: `${output}.${id}`, output, id, title })));
  return {
    // `kept`: the renderers whose frame shows the last page that drew, while theme.toml does not build.
    state: () => ({ screens: Object.keys(SPEC.screens), components: Object.keys(SPEC.components), cases: CASES, previews: previews(), undrawn: [...undrawn], renderers, platformOf, dev, kept: live.problem() === undefined ? [] : [...lastGood.keys()] }),
    async route(_, url) {
      const framed = url.pathname.match(/^\/frame\/([^/]+)\/(.*)$/);
      if (!framed) return undefined;
      const name = decodeURIComponent(framed[1]!);
      if (!renderers.includes(name)) return new Response("Not found", { status: 404 });
      let drawn;
      try { drawn = await page(name); }
      catch (error) { return framed[2] ? new Response("Not found", { status: 404 }) : html(failed(name, (error as Error).message, live.problem() !== undefined)); }
      if (!framed[2]) return html(drawn.html);
      const wanted = decodeURIComponent(framed[2]);
      const found = drawn.files?.find((each) => each.path.replace(/^\.\//, "") === wanted);
      if (!found) return new Response("Not found", { status: 404 });
      return new Response(bodyOf(found.content), { headers: { ...NO_STORE, "Content-Type": TYPES[extname(wanted)] ?? "application/octet-stream" } });
    },
  };
};

// A frame whose output failed to draw: the reason, where the page would be, so the other frames still show.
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
