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
// TIMEOUT (it draws in a worker, which ends then), shows its reason in its own frame, and the others still draw.
import type { Page } from "breacan";
import { NO_STORE, esc, type Studio, type View } from "../../respond.ts";

const TIMEOUT = 10_000;
const SANDBOX = "sandbox; default-src 'none'; style-src 'unsafe-inline' 'self'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'self'";
const HEADERS = { ...NO_STORE, "Content-Security-Policy": SANDBOX };

// One draw of a panel, in a worker so a panel that blocks or never answers cannot hold up studio's other requests; the
// worker ends when it answers or when TIMEOUT passes.
const draw = (root: string, name: string, mode: string | undefined) => new Promise<Page>((resolve, reject) => {
  const worker = new Worker(new URL("./worker.ts", import.meta.url).href);
  const done = (finish: () => void) => { clearTimeout(timer); worker.terminate(); finish(); };
  const timer = setTimeout(() => done(() => reject(new Error(`the ${name} panel took longer than ${TIMEOUT / 1000} s to draw`))), TIMEOUT);
  worker.onmessage = ({ data }) => done(() => (data.error === undefined ? resolve(data.page) : reject(new Error(data.error))));
  worker.onerror = (event) => done(() => reject(new Error(event.message)));
  worker.postMessage({ root, name, mode });
});

// A file's path is from the panel's own folder: relative, one segment after another, with no ".", ".." or backslash,
// since studio serves it under /panel/<output>/ and a path that leaves that folder is not the panel's. One leading
// "./" is allowed, as a renderer's files may carry it.
const safe = (path: string) => {
  const plain = path.replace(/^\.\//, "");
  return plain !== "" && !plain.includes("\\") && !plain.includes("\0") && plain.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
};
const checked = (name: string, page: Page) => {
  for (const { path } of page.files ?? []) if (!safe(path)) throw new Error(`the panel of the output "${name}" names the file ${JSON.stringify(path)}, which is not a relative path inside its own folder`);
  return page;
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
    try { drawn = checked(name, await draw(context.root, name, url.searchParams.get("mode") ?? undefined)); }
    catch (error) { return found[2] ? new Response("Not found", { status: 404 }) : page(failed(name, (error as Error).message)); }
    if (!found[2]) return page(drawn.html);
    // The path decoded once: a request that hides a separator or a dot segment in an escape asks for no file.
    if (/%(2f|5c|2e)/i.test(found[2])) return new Response("Not found", { status: 404 });
    const wanted = decodeURIComponent(found[2]);
    const file = drawn.files?.find((each) => each.path.replace(/^\.\//, "") === wanted);
    if (!file) return new Response("Not found", { status: 404 });
    // A font loads into an opaque origin only with CORS, so a file (never the page) allows any origin to read it.
    return new Response(file.content, { headers: { ...HEADERS, "Access-Control-Allow-Origin": "*", "Content-Type": Bun.file(wanted).type } });
  },
});
