// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Panels page's server part: the panels the project's addons add (`panels()`), each drawn from theme.toml as it
// holds it now at /panel/<output>/?mode=<mode>, with the files it names beside it under that folder. A panel never
// shares a path with a renderer's frame (/frame/...), so their files cannot collide.
//
// A panel is untrusted page content, so studio sends it with a CSP that sandboxes it (an opaque origin and no script)
// and lets it connect to nothing, and the page frames it with `sandbox` and no `allow-same-origin`. A request it
// still made would carry `Origin: null`, which the edit API refuses. A panel that throws, or takes longer than
// TIMEOUT, shows its reason in its own frame, and the others still draw.
import { NO_STORE, esc, type Studio, type View } from "../../respond.ts";

// shortcut: a panel that hangs keeps running after studio gives up on it, since a page call cannot be cancelled; upgrade when panels do real work.
const TIMEOUT = 10_000;
const SANDBOX = "sandbox; default-src 'none'; style-src 'unsafe-inline' 'self'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'self'";
const HEADERS = { ...NO_STORE, "Content-Security-Policy": SANDBOX };

const within = <T>(work: Promise<T>, name: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`the ${name} panel took longer than ${TIMEOUT / 1000} s to draw`)), TIMEOUT); });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
};

const failed = (name: string, message: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(name)}: not drawn</title>
<style>:root { color-scheme: light dark; } body { margin: 0; padding: 1rem; font: 0.875rem/1.5 system-ui, sans-serif; color: CanvasText; background: Canvas; } pre { white-space: pre-wrap; }</style>
</head>
<body data-error="${esc(name)}"><p>The ${esc(name)} panel could not draw the theme:</p><pre>${esc(message)}</pre></body>
</html>
`;

export default ({ context }: Studio): View => ({
  // Each panel's output name and title, read without running any panel.
  state: () => ({ panels: context.panels() }),
  async route(_, url) {
    const found = url.pathname.match(/^\/panel\/([^/]+)\/(.*)$/);
    if (!found) return undefined;
    const name = decodeURIComponent(found[1]!);
    if (!context.panels().some((each) => each.name === name)) return new Response("Not found", { status: 404 });
    const page = (text: string) => new Response(text, { headers: { ...HEADERS, "Content-Type": "text/html; charset=utf-8" } });
    let drawn;
    try { drawn = await within(context.panel(name, url.searchParams.get("mode") ?? undefined), name); }
    catch (error) { return found[2] ? new Response("Not found", { status: 404 }) : page(failed(name, (error as Error).message)); }
    if (!found[2]) return page(drawn.html);
    const wanted = decodeURIComponent(found[2]);
    const file = drawn.files?.find((each) => each.path.replace(/^\.\//, "") === wanted);
    if (!file) return new Response("Not found", { status: 404 });
    // A font loads into an opaque origin only with CORS, so a file (never the page) allows any origin to read it.
    return new Response(file.content, { headers: { ...HEADERS, "Access-Control-Allow-Origin": "*", "Content-Type": Bun.file(wanted).type } });
  },
});
