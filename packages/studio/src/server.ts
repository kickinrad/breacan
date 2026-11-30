// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan studio`'s server, on 127.0.0.1 only. It serves the studio page and its client modules, the shell's state
// (the theme's name, base chain, modes and check problems, and the screens and components to pick from), an event
// stream, and each view's own routes: the frames (frames.ts) and the editor (editor.ts). After each build, every open
// page reloads its frames.
import { readdir, readFile } from "node:fs/promises";
import type { CommandContext } from "breacan";
import { SPEC } from "breacan/components";
import { editor } from "./editor.ts";
import { frames } from "./frames.ts";
import { openLive } from "./live.ts";
import { esc, html, json, NO_STORE, type View } from "./respond.ts";

export interface StudioOptions { port: number; dev?: string }

const CLIENT = new URL("./client/", import.meta.url);
const ASSET = /^\/client\/([a-z-]+\.(js|css))$/;
const ASSET_TYPES: Record<string, string> = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };

export const serve = async (context: CommandContext<Record<string, never>>, { port, dev }: StudioOptions) => {
  const live = await openLive(context);
  // The frames: every output of the project with a renderer, in the config's order. A project without one gets none.
  const renderers = context.renderers();
  // Each view's server part, asked in turn for a request and for its share of the state.
  const views: View[] = [frames(context, renderers), editor(live)];
  // Every stylesheet in the client folder, so a view's own styles need no line here.
  const styles = (await readdir(CLIENT)).filter((name) => name.endsWith(".css")).sort();

  const state = () => {
    const current = live.current();
    return {
      name: current.name,
      bases: current.bases,
      problems: current.problems,
      modes: current.permutations.map(({ mode }) => mode),
      screens: Object.keys(SPEC.screens),
      components: Object.keys(SPEC.components),
      renderers,
      dev,
      ...(live.problem() !== undefined && { problem: live.problem() }),
      ...Object.assign({}, ...views.map((view) => view.state?.() ?? {})),
    };
  };

  return Bun.serve({
    hostname: "127.0.0.1",
    port,
    async fetch(request, server) {
      // Every route answers only to this server's loopback names. A DNS-rebinding page (its own name pointed at
      // 127.0.0.1) sends its own name as Host, so it can neither read the theme nor write it.
      const host = request.headers.get("host");
      if (!["127.0.0.1", "localhost"].some((name) => host === `${name}:${server.port}`)) return new Response("Unknown host", { status: 403 });
      const url = new URL(request.url);
      if (url.pathname === "/") return html(shell(live.current().name, styles));
      if (url.pathname === "/api/state") return json(state());
      if (url.pathname === "/api/events") {
        // An event stream stays open while idle; Bun closes idle requests after 10s otherwise.
        server.timeout(request, 0);
        return live.events();
      }
      const asset = url.pathname.match(ASSET);
      if (asset) {
        const text = await readFile(new URL(asset[1]!, CLIENT), "utf8").catch(() => undefined);
        return text === undefined ? new Response("Not found", { status: 404 }) : new Response(text, { headers: { ...NO_STORE, "Content-Type": ASSET_TYPES[asset[2]!]! } });
      }
      for (const view of views) {
        const response = await view.route?.(request, url);
        if (response) return response;
      }
      return new Response("Not found", { status: 404 });
    },
  });
};

// The studio page: the header, the navigator, a section per view and the editor, which the client fills from
// /api/state.
const shell = (name: string, styles: string[]) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} studio</title>
${styles.map((style) => `<link rel="stylesheet" href="/client/${style}">`).join("\n")}
</head>
<body>
<header class="bar">
<h1>${esc(name)} <span>studio</span></h1>
<p class="chain" id="chain"></p>
<fieldset class="modes" id="modes"><legend>Mode</legend></fieldset>
<a class="check" id="check" href="#view=theme"></a>
<p class="status" id="status" role="status" aria-live="polite"></p>
</header>
<div class="studio">
<nav class="navigator" id="navigator" aria-label="Views"></nav>
<main class="views">
<section class="compare" id="compare" aria-label="Compare"><nav class="tabs" id="tabs" aria-label="Platforms"></nav><div class="frames" id="frames"></div></section>
<section class="theme" id="theme" aria-labelledby="theme-heading" hidden></section>
<section class="panels" id="panels" aria-labelledby="panels-heading" hidden></section>
</main>
<aside class="editor" id="editor" aria-label="Theme editor"></aside>
</div>
<script type="module" src="/client/main.js"></script>
</body>
</html>
`;
