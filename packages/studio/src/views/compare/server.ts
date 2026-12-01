// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The compare row's server part: the screens and components to pick from, and the frames. A frame is the page an
// output part with `render` draws from theme.toml as it holds it now, at /frame/<output>/, with the files it names
// beside it under that folder, with the faces it names loaded (`withFaces` from breacan/fonts). When theme.toml stops building, a frame keeps
// the last page that drew, so the row still shows the last good build.
import { extname } from "node:path";
import type { RenderedPage } from "breacan";
import { SPEC } from "breacan/components";
import { withFaces } from "breacan/fonts";
import { esc, html, NO_STORE, type Studio, type View } from "../../respond.ts";

const TYPES: Record<string, string> = { ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".json": "application/json" };

export default ({ context, live, dev }: Studio): View => {
  // Every output of the project with a renderer, in the config's order. A project without one gets none.
  const renderers = context.renderers();
  // The platform each renderer's output serves, or null for one that draws the theme with no platform applied.
  const platformOf = Object.fromEntries(context.parts("output").filter((output) => renderers.includes(output.name)).map((output) => [output.name, output.platform ?? null]));
  const lastGood = new Map<string, RenderedPage>();
  const page = async (name: string) => {
    try {
      const drawn = withFaces(await context.render(name), import.meta.dir);
      lastGood.set(name, drawn);
      return drawn;
    } catch (error) {
      // theme.toml does not build: the last page that drew stands in, as the outputs on disk do.
      const kept = live.problem() !== undefined && lastGood.get(name);
      if (kept) return kept;
      throw error;
    }
  };
  return {
    // `kept`: the renderers whose frame shows the last page that drew, while theme.toml does not build.
    state: () => ({ screens: Object.keys(SPEC.screens), components: Object.keys(SPEC.components), renderers, platformOf, dev, kept: live.problem() === undefined ? [] : [...lastGood.keys()] }),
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
      return new Response(found.content, { headers: { ...NO_STORE, "Content-Type": TYPES[extname(wanted)] ?? "application/octet-stream" } });
    },
  };
};

// A frame whose renderer failed: the reason, where the page would be, so the other frames still show.
const failed = (name: string, message: string, noBuild = false) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(name)}: not drawn</title>
<style>:root { color-scheme: light dark; } body { margin: 0; padding: 1rem; font: 0.875rem/1.5 system-ui, sans-serif; color: CanvasText; background: Canvas; } pre { white-space: pre-wrap; }</style>
</head>
<body data-error="${esc(name)}"><p>The ${esc(name)} renderer could not draw the theme:</p><pre>${esc(message)}</pre>${noBuild ? "<p>No build has drawn yet, so there is no earlier page to show. Fix theme.toml, and this frame draws.</p>" : ""}</body>
</html>
`;
