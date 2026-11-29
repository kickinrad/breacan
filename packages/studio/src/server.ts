// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan studio`'s server, on 127.0.0.1 only. It serves the studio page, a frame per renderer (each output part
// that has `render`, drawn by the core from theme.toml as it holds it now), the theme's state for the editor, and an event stream. An edit from the page writes one
// value into theme.toml, keeping every other line, and rebuilds; a build that fails puts theme.toml back as it was and
// reports why. A change to theme.toml on disk rebuilds too. After each, every open page reloads its frames.
import { watch } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, relative } from "node:path";
import { ROLES, type CommandContext, type Permutation } from "breacan";
import { cssValue } from "breacan/css";
import { removeValue, setValue } from "./toml-edit.ts";

const NO_STORE = { "Cache-Control": "no-store" };
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const LENGTH = /^-?\d*\.?\d+(px|rem)$/;
/** The roles studio edits: the ones theme.toml's [roles] takes, colours, lengths and numbers. */
const EDITABLE = ROLES.filter((role) => ["color", "dimension", "number"].includes(role.type));

const TYPES: Record<string, string> = { ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".ttf": "font/ttf", ".otf": "font/otf", ".json": "application/json" };
/** Text made safe inside HTML. */
const esc = (value: string) => value.replace(/[&<>"]/g, (char) => `&${({ "&": "amp", "<": "lt", ">": "gt", '"': "quot" })[char]};`);

const isTable = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
// TOML nests a dotted key into tables; a role is the path down to a value, as theme.ts reads it.
const flatten = (table: unknown, at: string[] = []): Record<string, unknown> => Object.fromEntries(Object.entries(isTable(table) ? table : {}).flatMap(([key, value]) =>
  isTable(value) ? Object.entries(flatten(value, [...at, key])) : [[[...at, key].join("."), value]]));

/** One edit from the page: a palette colour or a role, in a mode, set to a value or (null) removed. */
export interface Edit { mode: string; table: "palette" | "roles"; key: string; value: string | number | null }

export interface StudioOptions { port: number; dev?: string }

export const serve = async (context: CommandContext<Record<string, never>>, { port, dev }: StudioOptions) => {
  const { root } = context;
  const themeFile = join(root, (await context.theme()).file);
  // The frames: every output of the project with a renderer, in the config's order. A project without one gets none.
  const renderers = context.renderers();

  // The theme as theme.toml holds it now: its tables and each mode's resolution, for the editor.
  const snapshot = async () => {
    const text = await readFile(themeFile, "utf8");
    const toml = Bun.TOML.parse(text) as Record<string, unknown>;
    const permutations: Permutation[] = await context.tokens();
    // A theme on a kit states the kit's modes, though its own file may have no [modes].
    const { statesModes } = await context.theme();
    return { text, toml, permutations, statesModes, name: typeof toml.name === "string" ? toml.name : "theme" };
  };
  let current = await snapshot();
  const file = relative(root, themeFile);
  // The last problem with theme.toml on disk, held until a build succeeds, so a page that opens later shows it too.
  let problem: string | undefined;
  // The theme states its own modes when theme.toml or a kit it starts from has [modes]; otherwise its tables hold for
  // every mode of the chain.
  const ownModes = () => current.statesModes;
  const tablePath = (edit: Edit) => {
    const first = current.permutations[0]!.mode.name;
    return edit.mode === first || !ownModes() ? edit.table : `modes.${edit.mode}.${edit.table}`;
  };

  // What the editor shows for each mode: the palette and each editable role as it resolves, and what theme.toml sets.
  const state = () => {
    const tables = (path: string) => path.split(".").reduce<unknown>((node, key) => (isTable(node) ? node[key] : undefined), current.toml);
    return {
      name: current.name,
      ownModes: ownModes(),
      dev,
      ...(problem !== undefined && { problem }),
      renderers,
      roles: EDITABLE.map(({ path, type, job }) => ({ path, type, job })),
      modes: current.permutations.map(({ mode, tokens }) => {
        const value = new Map(tokens.map((token) => [token.path, cssValue(token)]));
        const own = (table: "palette" | "roles") => flatten(tables(tablePath({ mode: mode.name, table, key: "", value: null })));
        return {
          ...mode,
          palette: Object.fromEntries(tokens.filter((token) => token.segments[0] === "palette" && token.type === "color").map((token) => [token.segments.slice(1).join("."), value.get(token.path)])),
          roles: Object.fromEntries(EDITABLE.map((role) => [role.path, value.get(role.path)])),
          set: { palette: own("palette"), roles: own("roles") },
        };
      }),
    };
  };

  const clients = new Set<ReadableStreamDefaultController>();
  // A page that went away without closing its stream is dropped, so it cannot fail an edit that has already landed.
  const send = (event: string, data: unknown) => {
    for (const client of clients) {
      try { client.enqueue(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch { clients.delete(client); }
    }
  };
  const report = (message: string) => { problem = message; send("problem", { message }); };
  const built = async () => { await context.build(); current = await snapshot(); problem = undefined; send("reload", {}); };
  // One change at a time: an edit and a change on disk never build over each other.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(job: () => Promise<T>): Promise<T> => { const next = queue.then(job, job); queue = next.catch(() => {}); return next; };

  const check = (edit: unknown): Edit => {
    if (!isTable(edit)) throw new Error("an edit is { mode, table, key, value }");
    const { mode, table, key, value } = edit as Record<string, unknown>;
    if (!current.permutations.some((each) => each.mode.name === mode)) throw new Error(`mode ${JSON.stringify(mode)} is not one of this theme's (${current.permutations.map((each) => each.mode.name).join(", ")})`);
    if (table === "palette") {
      if (typeof key !== "string" || !NAME.test(key)) throw new Error(`a palette colour's name is letters, digits, "-" or "_", not ${JSON.stringify(key)}`);
      if (value !== null && (typeof value !== "string" || !HEX.test(value))) throw new Error(`palette.${key} must be a hex like #rrggbb, not ${JSON.stringify(value)}`);
    } else if (table === "roles") {
      const role = EDITABLE.find((each) => each.path === key);
      if (!role) throw new Error(`${JSON.stringify(key)} is not a role studio edits (a colour, length or number role)`);
      const fits = value === null
        || (role.type === "color" && typeof value === "string" && (HEX.test(value) || NAME.test(value)))
        || (role.type === "dimension" && typeof value === "string" && LENGTH.test(value))
        || (role.type === "number" && typeof value === "number" && Number.isFinite(value));
      if (!fits) throw new Error(`${key} takes ${role.type === "color" ? "a palette name or a hex" : role.type === "dimension" ? "a px or rem length" : "a number"}, not ${JSON.stringify(value)}`);
    } else throw new Error(`an edit's table is "palette" or "roles", not ${JSON.stringify(table)}`);
    return edit as unknown as Edit;
  };

  // The text studio last wrote or built from: a change on disk to anything else rebuilds.
  let known: string | undefined = current.text;
  const apply = (edit: Edit) => serial(async () => {
    let before: string;
    try { before = await readFile(themeFile, "utf8"); }
    catch (error) { throw new Error(`not saved: ${file} cannot be read (${(error as Error).message})`, { cause: error }); }
    const path = `${tablePath(edit)}.${edit.key}`;
    const after = edit.value === null ? removeValue(before, path) : setValue(before, path, edit.value);
    known = after;
    await writeFile(themeFile, after);
    try { await built(); }
    catch (error) {
      // Put the file back only if it still holds studio's edit: a save by hand during the build stays, and the
      // watcher builds it in turn.
      const now = await readFile(themeFile, "utf8").catch(() => undefined);
      if (now !== after) throw new Error(`not saved: ${file} changed on disk during the build, so studio left it as it is: ${(error as Error).message}`, { cause: error });
      known = before;
      await writeFile(themeFile, before);
      throw new Error(`not saved, ${file} is as it was: ${(error as Error).message}`, { cause: error });
    }
    // The edit must reach the mode it was for: a value a later table sets (a mode's own over the theme's) would hide it.
    const reads = readsIn(edit);
    if (edit.value !== null && !same(reads, expected(edit))) {
      known = before;
      await writeFile(themeFile, before);
      await built();
      throw new Error(`not saved, ${file} is as it was: ${path} = ${JSON.stringify(edit.value)} left ${edit.key} in the mode ${edit.mode} at ${reads ?? "no value"}, so another table sets it there`);
    }
    return path;
  });
  // What an edited key resolves to in its mode now, and what the edit means it to be, both as CSS writes them.
  const resolved = (mode: string, path: string) => {
    const token = current.permutations.find((each) => each.mode.name === mode)?.tokens.find((each) => each.path === path);
    return token && cssValue(token);
  };
  const readsIn = (edit: Edit) => resolved(edit.mode, edit.table === "palette" ? `palette.${edit.key}` : edit.key);
  // Two values as the same value, however typed: `.5rem` is `0.5rem`, `04px` is `4px`, `#ABCDEF` is `#abcdef`.
  const same = (a: string | undefined, b: string | undefined) => {
    if (a === undefined || b === undefined) return a === b;
    const length = (value: string) => value.match(/^(-?\d*\.?\d+)(px|rem)$/);
    const [x, y] = [length(a), length(b)];
    if (x && y) return Number(x[1]) === Number(y[1]) && x[2] === y[2];
    if (HEX.test(a) && HEX.test(b)) return a.toLowerCase() === b.toLowerCase();
    const [m, n] = [Number(a), Number(b)];
    return a === b || (a.trim() !== "" && b.trim() !== "" && !Number.isNaN(m) && m === n);
  };
  const expected = (edit: Edit) => {
    const value = edit.value!;
    if (typeof value === "number") return String(value);
    if (HEX.test(value)) return value.toLowerCase();
    // A length role's value is itself; a colour role's names a palette colour (`10px` would read as a name too).
    if (EDITABLE.find((role) => role.path === edit.key)?.type === "dimension") return value;
    return edit.table === "roles" && NAME.test(value) ? resolved(edit.mode, `palette.${value}`) : value;
  };

  // theme.toml changed by hand: rebuild and reload, or say why it does not build.
  let pending: ReturnType<typeof setTimeout> | undefined;
  const onDisk = () => serial(async () => {
    let text: string;
    try { text = await readFile(themeFile, "utf8"); }
    catch (error) { known = undefined; return report(`${file} cannot be read (${(error as Error).message})`); }
    if (text === known) return;
    known = text;
    try { await built(); }
    catch (error) { report(`${file} does not build, so the outputs are as they were: ${(error as Error).message}`); }
  });
  // The folder, not the file: an editor that saves by replacing the file would end a watch on the file.
  watch(dirname(themeFile), (_, file) => {
    if (file !== basename(themeFile)) return;
    clearTimeout(pending);
    pending = setTimeout(onDisk, 100);
  }).on("error", (error) => console.error(`studio: not watching ${themeFile}: ${error.message}`));

  const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });
  // No other site may frame studio's pages, so none can lay its own controls over the editor.
  const html = (body: string) => new Response(body, { headers: { ...NO_STORE, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "frame-ancestors 'self'" } });
  const asset = (file: string) => readFile(new URL(file, import.meta.url), "utf8");
  // A write from this page only: the browser sends Origin on a cross-site POST, and a JSON body needs a preflight this
  // server never grants, so no other site can edit.
  const ours = (request: Request) => request.headers.get("origin") === `http://${request.headers.get("host")}` && request.headers.get("content-type") === "application/json";

  const server = Bun.serve({
    hostname: "127.0.0.1",
    port,
    async fetch(request, server) {
      // Every route answers only to this server's loopback names. A DNS-rebinding page (its own name pointed at
      // 127.0.0.1) sends its own name as Host, so it can neither read the theme nor write it.
      const host = request.headers.get("host");
      if (!["127.0.0.1", "localhost"].some((name) => host === `${name}:${server.port}`)) return new Response("Unknown host", { status: 403 });
      const url = new URL(request.url);
      if (url.pathname === "/") return html(shell(current.name, await asset("./studio.css"), await asset("./client.js")));
      if (url.pathname === "/api/state") return json(state());
      // A renderer's page is /frame/<output>/, and the files it names beside it sit under that folder.
      const framed = url.pathname.match(/^\/frame\/([^/]+)\/(.*)$/);
      if (framed) {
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
      }
      if (url.pathname === "/api/events") {
        // An event stream stays open while idle; Bun closes idle requests after 10s otherwise.
        server.timeout(request, 0);
        let client: ReadableStreamDefaultController;
        return new Response(new ReadableStream({
          start(controller) { client = controller; clients.add(client); controller.enqueue(": studio\n\n"); },
          cancel() { clients.delete(client); },
        }), { headers: { ...NO_STORE, "Content-Type": "text/event-stream" } });
      }
      if (url.pathname === "/api/edit" && request.method === "POST") {
        if (!ours(request)) return json({ error: "Edits come from a page this server serves" }, 403);
        try { return json({ saved: await apply(check(await request.json())) }); }
        catch (error) { return json({ error: (error as Error).message }, 400); }
      }
      return new Response("Not found", { status: 404 });
    },
  });
  return server;
};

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

// The studio page: its stylesheet and client inline, the rest drawn by the client from /api/state.
const shell = (name: string, style: string, client: string) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name)} studio</title>
<style>
${style}</style>
</head>
<body>
<header class="bar">
<h1>${esc(name)} <span>studio</span></h1>
<fieldset class="modes" id="modes"><legend>Mode</legend></fieldset>
<p class="status" id="status" role="status" aria-live="polite"></p>
</header>
<div class="studio">
<aside class="editor" id="editor" aria-label="Theme editor"></aside>
<main class="frames" id="frames"></main>
</div>
<script type="module">
${client}</script>
</body>
</html>
`;
