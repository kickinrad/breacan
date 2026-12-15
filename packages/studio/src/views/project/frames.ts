// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Project place's frames: each panel and screen an addon adds (`panels()`, `screens()`), drawn from theme.toml as it
// holds it now at /panel/<output>/?mode=<mode> or /screen/<output>/?mode=<mode>, with the files it names beside it under
// that folder. A panel never
// shares a path with a renderer's frame (/frame/...), so their files cannot collide.
//
// A panel is untrusted page content, so studio sends it with a CSP that sandboxes it (an opaque origin and no script)
// and lets it connect to nothing, and the page frames it with `sandbox` and no `allow-same-origin`. A request it
// still made would carry `Origin: null`, which the edit API refuses. A panel that throws, or takes longer than
// TIMEOUT (it draws in a worker, which ends then), shows its reason in its own frame, and the others still draw.
//
// A screen's CSP sandboxes it too, with no script, but lets it keep studio's origin (`allow-same-origin`), so Preview
// can read its page as it reads a renderer's: to mark the part the inspector shows and to open the part a click lands
// on. A frame takes the stricter of its CSP and its own `sandbox`, so the Project place, whose frame has no
// `allow-same-origin`, still shows a screen in an opaque origin. With no script and no `allow-forms`, a screen sends
// no POST, so it cannot reach the edit API or run an action either way.
//
// GET /api/anatomy/screen?name=<screen> gives a screen's anatomy table, from the page drawn for the theme's default
// mode (a screen keeps its table the same in every mode, as it keeps its files), or {} for a screen that gives none.
import { statSync } from "node:fs";
import { join } from "node:path";
import type { ScreenPage } from "breacan";
import { NO_STORE, bodyOf, esc, json, type Studio, type View } from "../../respond.ts";

const TIMEOUT = 10_000;
/** What a page is drawn as: a panel, or a screen of the project's own app, which is a panel in every rule. */
type Field = "panel" | "screen";
const POLICY = "default-src 'none'; style-src 'unsafe-inline' 'self'; img-src 'self' data:; font-src 'self' data:; frame-ancestors 'self'";
const HEADERS: Record<Field, Record<string, string>> = {
  panel: { ...NO_STORE, "Content-Security-Policy": `sandbox; ${POLICY}` },
  screen: { ...NO_STORE, "Content-Security-Policy": `sandbox allow-same-origin; ${POLICY}` },
};

// One draw of a panel, in a worker so a panel that blocks or never answers cannot hold up studio's other requests; the
// worker ends when it answers or when TIMEOUT passes.
const draw = (root: string, field: Field, name: string, mode: string | undefined) => new Promise<ScreenPage>((resolve, reject) => {
  const worker = new Worker(new URL("./worker.ts", import.meta.url).href);
  const done = (finish: () => void) => { clearTimeout(timer); worker.terminate(); finish(); };
  const timer = setTimeout(() => done(() => reject(new Error(`the ${name} ${field} took longer than ${TIMEOUT / 1000} s to draw`))), TIMEOUT);
  worker.onmessage = ({ data }) => done(() => (data.error === undefined ? resolve(data.page) : reject(new Error(data.error))));
  worker.onerror = (event) => done(() => reject(new Error(event.message)));
  // A worker that ends without answering (a panel that exits) is no reason to wait out the timeout.
  worker.addEventListener("close", () => done(() => reject(new Error(`the ${name} ${field} stopped without drawing`))));
  worker.postMessage({ root, field, name, mode });
});

// A file's path is from the panel's own folder: relative, one segment after another, with no ".", ".." or backslash,
// since studio serves it under /panel/<output>/ and a path that leaves that folder is not the panel's. One leading
// "./" is allowed, as a renderer's files may carry it.
const safe = (path: string) => {
  const plain = path.replace(/^\.\//, "");
  return plain !== "" && !plain.includes("\\") && !plain.includes("\0") && plain.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..");
};
const checked = (field: Field, name: string, page: ScreenPage) => {
  for (const { path } of page.files ?? []) if (!safe(path)) throw new Error(`the ${name} ${field} names the file ${JSON.stringify(path)}, which is not a relative path inside its own folder`);
  return page;
};

const failed = (field: Field, name: string, message: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(name)}: not drawn</title>
<style>:root { color-scheme: light dark; } body { margin: 0; padding: 1rem; font: 0.875rem/1.5 system-ui, sans-serif; color: CanvasText; background: Canvas; } pre { white-space: pre-wrap; }</style>
</head>
<body data-error="${esc(name)}"><p>The ${esc(name)} ${field} could not draw the theme:</p><pre>${esc(message)}</pre></body>
</html>
`;

const notFound = () => new Response("Not found", { status: 404 });
// A path piece decoded once, or undefined when its escapes are malformed.
const decoded = (piece: string) => { try { return decodeURIComponent(piece); } catch { return undefined; } };
const stamp = (path: string) => { try { return statSync(path).mtimeMs; } catch { return 0; } };

export const frames = ({ context, live }: Studio): View => {
  // Each drawn page by panel and mode, kept while nothing it reads has changed: a page and each of its files come from
  // one draw, and a burst of requests starts one worker. It holds the build it was drawn from (a build, here or on disk,
  // replaces it), and the modified times of theme.toml, its kits and the config. A failed draw is dropped, so the next
  // request draws again.
  // shortcut: a file a panel reads on its own does not change the key, so its change shows after
  // the next build; upgrade when a part can name the files it reads.
  const drawn = new Map<string, { build: unknown; stamps: string; page: Promise<ScreenPage> }>();
  const pageOf = async (field: Field, name: string, mode: string | undefined) => {
    const { file, kits } = await context.theme();
    const stamps = [file, ...kits.map((kit) => kit.file), "breacan.config.ts"].map((path) => stamp(join(context.root, path))).join();
    const key = `${field}\0${name}\0${mode ?? ""}`;
    const kept = drawn.get(key);
    if (kept && kept.build === live.current() && kept.stamps === stamps) return kept.page;
    const page = draw(context.root, field, name, mode).then((each) => checked(field, name, each));
    drawn.set(key, { build: live.current(), stamps, page });
    page.catch(() => { if (drawn.get(key)?.page === page) drawn.delete(key); });
    return page;
  };
  return {
    // Each panel's output name and title, read without running any panel.
    state: () => ({ panels: context.panels(), projectScreens: context.screens() }),
    async route(request, url) {
      if (url.pathname === "/api/anatomy/screen" && request.method === "GET") {
        const name = url.searchParams.get("name") ?? "";
        if (!context.screens().some((each) => each.name === name)) return json({ error: `no screen "${name}" (screens: ${context.screens().map((each) => each.name).join(", ") || "none"})` }, 404);
        try { return json((await pageOf("screen", name, undefined)).anatomy ?? {}); }
        catch (error) { return json({ error: (error as Error).message }, 500); }
      }
      const found = url.pathname.match(/^\/(panel|screen)\/([^/]+)\/(.*)$/);
      if (!found) return undefined;
      const field = found[1] as Field;
      const name = decoded(found[2]!);
      if (name === undefined || !(field === "panel" ? context.panels() : context.screens()).some((each) => each.name === name)) return notFound();
      const page = (text: string) => new Response(text, { headers: { ...HEADERS[field], "Content-Type": "text/html; charset=utf-8" } });
      // The file asked for, decoded once. A request that hides a separator or a dot segment in an escape, or has a
      // malformed one, asks for no file.
      const wanted = found[3] ? (/%(2f|5c|2e)/i.test(found[3]) ? undefined : decoded(found[3])) : "";
      if (wanted === undefined) return notFound();
      let drawnPage;
      try { drawnPage = await pageOf(field, name, url.searchParams.get("mode") ?? undefined); }
      catch (error) { return wanted ? notFound() : page(failed(field, name, (error as Error).message)); }
      if (!wanted) return page(drawnPage.html);
      const file = drawnPage.files?.find((each) => each.path.replace(/^\.\//, "") === wanted);
      if (!file) return notFound();
      // A font loads into an opaque origin only with CORS, so a file (never the page) allows any origin to read it.
      return new Response(bodyOf(file.content), { headers: { ...HEADERS[field], "Access-Control-Allow-Origin": "*", "Content-Type": Bun.file(wanted).type } });
    },
  };
};
