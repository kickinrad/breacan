// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The project as studio holds it: theme.toml's text and tables, each mode's resolution, the base chains, each
// platform's resolution, the bases' mapping tables and what
// `breacan check` finds, read again after each build. It runs one change at a time, tells every open page when the
// theme changed or failed, and rebuilds when theme.toml changes on disk.
import { watch } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import type { CommandContext, Permutation, Problem } from "breacan";
import { NO_STORE } from "./respond.ts";

export type Live = Awaited<ReturnType<typeof openLive>>;

export const openLive = async (context: CommandContext<Record<string, never>>) => {
  const { root } = context;
  const themeFile = join(root, (await context.theme()).file);
  const file = relative(root, themeFile);

  const snapshot = async () => {
    const text = await readFile(themeFile, "utf8");
    const toml = Bun.TOML.parse(text) as Record<string, unknown>;
    const permutations: Permutation[] = await context.tokens();
    // A theme on a kit states the kit's modes, though its own file may have no [modes].
    const { statesModes, bases, platformBases, kits } = await context.theme();
    const problems: Problem[] = await context.problems();
    // Each platform's resolution and every base's mapping table, kept with this build, so the inspector explains a
    // frame kept from it after theme.toml stops building.
    const [platforms, mappings] = await Promise.all([context.platforms(), context.mappings()]);
    return { text, toml, permutations, statesModes, bases, platformBases, kits, platforms, mappings, problems, name: typeof toml.name === "string" ? toml.name : "theme" };
  };
  let current = await snapshot();
  // The last problem with theme.toml on disk, held until a build succeeds, so a page that opens later shows it too.
  let problem: string | undefined;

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

  // The text studio last wrote or built from: a change on disk to anything else rebuilds.
  let known: string | undefined = current.text;
  const write = async (text: string) => { known = text; await writeFile(themeFile, text); };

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
  watch(dirname(themeFile), (_, name) => {
    if (name !== basename(themeFile)) return;
    clearTimeout(pending);
    pending = setTimeout(onDisk, 100);
  }).on("error", (error) => console.error(`studio: not watching ${themeFile}: ${error.message}`));

  // An open page's event stream: "reload" after each build, "problem" when theme.toml does not build.
  const events = () => {
    let client: ReadableStreamDefaultController;
    return new Response(new ReadableStream({
      start(controller) { client = controller; clients.add(client); controller.enqueue(": studio\n\n"); },
      cancel() { clients.delete(client); },
    }), { headers: { ...NO_STORE, "Content-Type": "text/event-stream" } });
  };

  return { context, themeFile, file, current: () => current, problem: () => problem, serial, built, write, events };
};
