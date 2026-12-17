// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan studio`'s server, on 127.0.0.1 only. It serves the studio page, the shell's client (client/), the shell's
// state (the theme's name, foundation and kits, modes and check problems), an event stream, and every view in VIEWS.
//
// A view is a folder, views/<view>/, listed in VIEWS. It holds server.ts (a default export that takes the `Studio` and returns a `View`: its share of /api/state and its
// routes), client.js (its part of the page, which client/main.js loads) and style.css (its styles, linked from the
// page). After each build, every open page reloads its frames.
import { readdir, readFile } from "node:fs/promises";
import type { CommandContext } from "breacan";
import { openLive } from "./live.ts";
import { languageName, LANGUAGES, themeLabel } from "./names.ts";
import { esc, html, json, NO_STORE, type Studio, type View } from "./respond.ts";
import files from "./views/files/server.ts";
import inspector from "./views/inspector/server.ts";
import library from "./views/library/server.ts";
import project from "./views/project/server.ts";
import review from "./views/review/server.ts";
import theme from "./views/theme/server.ts";
import values from "./views/values/server.ts";

export interface StudioOptions { port: number; dev?: string; addons?: string[] }

const HERE = new URL("./", import.meta.url);
// Studio's views, each a folder in views/, in the order the page loads them.
const VIEWS = { files, inspector, library, project, review, theme, values };
// A file of the page: the shell's own, or a view's client or styles.
const ASSET = new RegExp(`^/(client/[a-z-]+\\.(js|css)|views/(${Object.keys(VIEWS).join("|")})/(client\\.js|style\\.css))$`);
const ASSET_TYPES: Record<string, string> = { js: "text/javascript; charset=utf-8", css: "text/css; charset=utf-8" };

export const serve = async (context: CommandContext<Record<string, never>>, { port, dev, addons }: StudioOptions) => {
  if (addons?.length) await context.reload({ addons });
  const live = await openLive(context);
  const studio: Studio = { context, live, dev, ...(addons?.length && { addons }) };
  const views: View[] = await Promise.all(Object.values(VIEWS).map((view) => view(studio)));
  const names = Object.keys(VIEWS);
  const styles = [...(await readdir(new URL("client/", HERE))).filter((name) => name.endsWith(".css")).sort().map((name) => `client/${name}`),
    ...names.map((name) => `views/${name}/style.css`)];

  const state = async (problems = live.current().problems) => {
    const current = live.current();
    return {
      name: current.name,
      // What the theme's own values are called: its name, the source badges and the blend's switch say it.
      theme: themeLabel(current.named ? current.name : undefined),
      // The foundation and the kits by name, for the header; none while theme.toml does not read.
      ...(current.foundation !== undefined && { foundation: { base: current.foundation, name: languageName(current.foundation) } }),
      kits: current.kits.map((kit) => kit.name),
      languages: LANGUAGES,
      problems,
      modes: current.permutations.map(({ mode }) => mode),
      views: names,
      ...(live.problem() !== undefined && { problem: live.problem() }),
      ...Object.assign({}, ...await Promise.all(views.map((view) => view.state?.() ?? {}))),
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
      if (url.pathname === "/api/state") return json(await state(await live.fresh()));
      if (url.pathname === "/api/events") {
        // An event stream stays open while idle; Bun closes idle requests after 10s otherwise.
        server.timeout(request, 0);
        return live.events();
      }
      const asset = url.pathname.match(ASSET);
      if (asset) {
        const text = await readFile(new URL(asset[1]!, HERE), "utf8").catch(() => undefined);
        return text === undefined ? new Response("Not found", { status: 404 }) : new Response(text, { headers: { ...NO_STORE, "Content-Type": ASSET_TYPES[asset[1]!.split(".").pop()!]! } });
      }
      for (const view of views) {
        const response = await view.route?.(request, url);
        if (response) return response;
      }
      return new Response("Not found", { status: 404 });
    },
  });
};

// The studio page: the header, the navigator of places, the views' column and the side column, which the views fill
// from /api/state.
const shell = (name: string, styles: string[]) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} studio</title>
<link rel="icon" href="data:,">
${styles.map((style) => `<link rel="stylesheet" href="/${style}">`).join("\n")}
</head>
<body>
<header class="bar">
<a class="brand" href="#view=theme">Breacán <span>studio</span></a>
<div class="project"><h1 id="project-name">${esc(name)}</h1><span class="foundation" id="foundation"></span></div>
<div class="tools">
<fieldset class="modes" id="modes"><legend>Mode</legend></fieldset>
<button type="button" class="check" id="check" aria-controls="review" hidden></button>
</div>
<p class="status" id="status" role="status" aria-live="polite"></p>
</header>
<div class="studio">
<nav class="navigator" id="navigator" aria-label="Places"></nav>
<main class="views" id="views"></main>
<div class="side" id="side"></div>
</div>
<script type="module" src="/client/main.js"></script>
</body>
</html>
`;
