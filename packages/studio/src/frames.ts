// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The frames: each output part that has `render`, drawn by the core from theme.toml as it holds it now. A renderer's
// page is /frame/<output>/, and the files it names beside it sit under that folder.
import { extname } from "node:path";
import type { CommandContext } from "breacan";
import { esc, html, NO_STORE, type View } from "./respond.ts";

const TYPES: Record<string, string> = { ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".json": "application/json" };

export const frames = (context: CommandContext<Record<string, never>>, renderers: string[]): View => ({
  async route(_, url) {
    const framed = url.pathname.match(/^\/frame\/([^/]+)\/(.*)$/);
    if (!framed) return undefined;
    const name = decodeURIComponent(framed[1]!);
    if (!renderers.includes(name)) return new Response("Not found", { status: 404 });
    let page;
    try { page = await context.render(name); }
    catch (error) { return framed[2] ? new Response("Not found", { status: 404 }) : html(failed(name, (error as Error).message)); }
    if (!framed[2]) return html(page.html);
    const wanted = decodeURIComponent(framed[2]);
    const found = page.files?.find((each) => each.path.replace(/^\.\//, "") === wanted);
    if (!found) return new Response("Not found", { status: 404 });
    return new Response(found.content, { headers: { ...NO_STORE, "Content-Type": TYPES[extname(wanted)] ?? "application/octet-stream" } });
  },
});

// A frame whose renderer failed: the reason, where the page would be, so the other frames still show.
const failed = (name: string, message: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(name)}: not drawn</title>
<style>:root { color-scheme: light dark; } body { margin: 0; padding: 1rem; font: 0.875rem/1.5 system-ui, sans-serif; color: CanvasText; background: Canvas; } pre { white-space: pre-wrap; }</style>
</head>
<body data-error="${esc(name)}"><p>The ${esc(name)} renderer could not draw the theme:</p><pre>${esc(message)}</pre></body>
</html>
`;
