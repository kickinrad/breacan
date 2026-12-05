// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The project as studio holds it: theme.toml's text and tables, each mode's resolution, the foundation and kits, the chains, each
// platform's resolution, the bases' mapping tables and what
// `breacan check` finds, read again after each build. It runs one change at a time, tells every open page when the
// theme changed or failed, and rebuilds when theme.toml changes on disk.
import { existsSync, type FSWatcher, watch } from "node:fs";
import { chmod, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";
import type { CommandContext, Permutation, Problem, Snapshot, ThemeMode, ThemeRead, Unread } from "breacan";
import { NO_STORE } from "./respond.ts";

// The receipt a build writes, as the core names it: a change to it ends a build that another process ran.
const RECEIPT = "breacan.receipt.json";

export type Live = Awaited<ReturnType<typeof openLive>>;

export const openLive = async (context: CommandContext<Record<string, never>>) => {
  const { root } = context;
  // The config a process loads at start is the one it keeps. Studio reads it again when the file changes, so its checks and
  // builds are the ones `breacan check` and `breacan build` give now; a config that does not load is the problem it reports.
  const configFile = join(root, "breacan.config.ts");
  const fileStamp = (path: string) => stat(path).then((found) => `${found.mtimeMs}:${found.size}:${found.ino}`, () => "gone");
  let configStamp = await fileStamp(configFile);
  let configError: string | undefined;
  // One reload at a time, and every read that finds the config changed waits for it: none answers from the old config.
  // It says whether the config changed, so a reader takes the check of the new one.
  let syncing: Promise<boolean> | undefined;
  const syncConfig = (): Promise<boolean> => (syncing ??= (async () => {
    const now = await fileStamp(configFile);
    if (now === configStamp) return false;
    configStamp = now;
    try { await context.reload(); configError = undefined; }
    catch (error) { configError = error instanceof Error ? error.message : String(error); }
    return true;
  })().finally(() => { syncing = undefined; }));

  // The modes theme.toml itself states, for a theme that does not resolve yet: no tokens, but the modes the person sees.
  const modesOf = (toml: Record<string, unknown>): Permutation[] => {
    const table = (value: unknown): Record<string, unknown> => (value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {});
    const { default: first, scheme, ...others } = table(toml.modes);
    const modes: ThemeMode[] = [
      { name: typeof first === "string" ? first : "default", scheme: scheme === "dark" ? "dark" : "light" },
      ...Object.entries(others).filter(([, value]) => value !== null && typeof value === "object" && !Array.isArray(value)).map(([name, value]) => {
        const mode = table(value);
        return { name, scheme: mode.scheme === "dark" ? "dark" as const : "light" as const, ...(typeof mode.media === "string" && { media: mode.media }) };
      }),
    ];
    return modes.map((mode) => ({ input: {}, mode, tokens: [], components: [] }));
  };

  // One snapshot of the core: theme.toml's text and tables, the theme, its resolutions and what the check finds, all
  // from one read of theme.toml and its kits, so no part comes from another edit. A theme that does not parse, names a
  // base that is missing, or does not resolve (a contrast floor missed) has no tokens, and `unbuilt` gives the first
  // reason; a theme.toml that cannot be read fails.
  const take = async () => {
    const read = await context.snapshot();
    if (typeof read.text !== "string") throw new Error(read.text.error);
    let unbuilt: string | undefined;
    const fail = (why: string) => { unbuilt ??= why; };
    const parsed = !("error" in read.parsed);
    let toml: Record<string, unknown> = {};
    if ("error" in read.parsed) fail(read.parsed.error); else toml = read.parsed.tables;
    let permutations: Permutation[] = [];
    if ("error" in read.resolved) { fail(read.resolved.error); permutations = modesOf(toml); } else permutations = read.resolved.permutations;
    // A theme on a kit states the kit's modes, though its own file may have no [modes].
    // A theme that does not read has no foundation to name, and says why in `themeError`.
    let chains: Pick<ThemeRead, "statesModes" | "bases" | "platformBases" | "kits" | "exceptions"> & { foundation?: string } = { statesModes: false, bases: [], platformBases: {}, kits: [], exceptions: [] };
    if ("error" in read.theme) fail(read.theme.error); else chains = read.theme;
    const { statesModes, bases, platformBases, kits, foundation, exceptions } = chains;
    const problems: Problem[] = read.problems;
    // Who supplied each value, from this build, so a page that opens after a later edit fails shows both together.
    const reportError = unbuilt === undefined && "error" in read.report ? read.report.error : undefined;
    const report = unbuilt === undefined && !("error" in read.report) ? read.report : undefined;
    // Each platform's resolution and every base's mapping table, kept with this build, so the inspector explains a
    // frame kept from it after theme.toml stops building. A theme that does not resolve has neither yet.
    const { platforms, mappings }: Pick<Exclude<Snapshot["resolved"], Unread>, "platforms" | "mappings"> = unbuilt === undefined && !("error" in read.resolved) ? read.resolved : { platforms: {}, mappings: {} };
    // The check's own report, whatever the build: the sources a page shows while theme.toml on disk does not build.
    const checked = "error" in read.report ? { reportError: read.report.error } : { report: read.report };
    return {
      receipt: read.receipt, building: read.building, files: read.files, file: read.file, text: read.text, toml, parsed, permutations, statesModes, bases, platformBases, kits, foundation, exceptions, platforms, mappings, problems, report, reportError, checked, unbuilt,
      ...("error" in read.theme && { themeError: read.theme.error }), name: typeof toml.name === "string" ? toml.name : "theme", ...(typeof toml.name === "string" && { named: true }),
    };
  };
  let current = await take();
  // The last snapshot taken, built or not, or why theme.toml could not be read: what theme.toml on disk gives now,
  // which a page shows beside the last build while theme.toml does not build.
  let latest: Awaited<ReturnType<typeof take>> | { error: string } = current;
  const themeFile = join(root, current.file);
  const file = relative(root, themeFile);
  // The last problem with theme.toml on disk, held until a build succeeds, so a page that opens later shows it too.
  let problem: string | undefined = current.unbuilt === undefined ? undefined : `${file} does not build, and no build has drawn yet: ${current.unbuilt}`;
  // A snapshot taken after a build fails, or a file changes, so `latest` says what theme.toml on disk gives now. Calls
  // that overlap share one.
  let rechecking: Promise<void> | undefined;
  const recheck = () => (rechecking ??= track((async () => {
    try { latest = await take(); } catch (error) { latest = { error: error instanceof Error ? error.message : String(error) }; }
    arm();
  })()).finally(() => { rechecking = undefined; }));

  const clients = new Set<ReadableStreamDefaultController>();
  // A page that went away without closing its stream is dropped, so it cannot fail an edit that has already landed.
  const send = (event: string, data: unknown) => {
    for (const client of clients) {
      try { client.enqueue(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`); } catch { clients.delete(client); }
    }
  };
  const report = (message: string) => { problem = message; send("problem", { message }); };
  // Reads the project as it is on disk now and tells every open page; a build that another process just ran needs no
  // second one here.
  const refresh = () => track((async () => {
    await syncConfig();
    if (configError !== undefined) throw new Error(configError);
    const taken = await take();
    latest = taken;
    arm();
    if (taken.unbuilt !== undefined) throw new Error(taken.unbuilt);
    current = taken;
    problem = undefined;
    send("reload", {});
  })());
  const built = async () => {
    await syncConfig();
    if (configError !== undefined) throw new Error(configError);
    try { await context.build(); }
    catch (error) { await recheck(); throw error; }
    await refresh();
  };
  // One change at a time: an edit and a change on disk never build over each other.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(job: () => Promise<T>): Promise<T> => { const next = queue.then(job, job); queue = next.catch(() => {}); return next; };

  // The text studio last wrote or built from: a change on disk to anything else rebuilds.
  let known: string | undefined = current.text;
  // Atomic: the text goes to a file beside theme.toml's real path, with its mode, which then replaces it, so a crash
  // mid-write never leaves it empty or half written. A symlinked theme.toml stays a link: the file it names is replaced.
  const write = async (text: string) => {
    known = text;
    const real = await realpath(themeFile);
    const temporary = join(dirname(real), `.${basename(real)}.${process.pid}.tmp`);
    try {
      await writeFile(temporary, text);
      // Set after the write, since the umask narrows a mode given at creation.
      await chmod(temporary, (await stat(real)).mode & 0o7777);
      await rename(temporary, real);
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  };

  // Work that changes what a page reads: a snapshot being taken, or a change on disk waiting out its pause. A read
  // waits for all of it (`settled`), so it never answers from the state before a change it could already see.
  const inFlight = new Set<Promise<unknown>>();
  const track = <T>(work: Promise<T>): Promise<T> => { inFlight.add(work); work.finally(() => inFlight.delete(work)).catch(() => {}); return work; };
  const settled = async () => { while (inFlight.size) await Promise.allSettled([...inFlight]); };
  // Each kind of change runs once, 100 ms after the last event of its kind.
  const waiting = new Map<string, { timer: ReturnType<typeof setTimeout>; done: () => void }>();
  const schedule = (kind: string, job: () => Promise<unknown>) => {
    const held = waiting.get(kind);
    if (held) { clearTimeout(held.timer); held.timer = setTimeout(() => fire(kind, job), 100); return; }
    let done = () => {};
    track(new Promise<void>((resolve) => { done = resolve; }));
    waiting.set(kind, { timer: setTimeout(() => fire(kind, job), 100), done });
  };
  const fire = (kind: string, job: () => Promise<unknown>) => {
    const { done } = waiting.get(kind)!;
    waiting.delete(kind);
    track(job().catch((error) => console.error(`studio: ${error instanceof Error ? error.message : String(error)}`))).finally(done);
  };

  // theme.toml changed by hand: rebuild and reload, or say why it does not build.
  const onDisk = () => serial(async () => {
    let text: string;
    try { text = await readFile(themeFile, "utf8"); }
    catch (error) { known = undefined; latest = { error: `${file} cannot be read (${(error as Error).message})` }; return report(`${file} cannot be read (${(error as Error).message})`); }
    if (text === known) return;
    known = text;
    try { await built(); }
    catch (error) { report(`${file} does not build, so the outputs are as they were: ${(error as Error).message}`); }
  });

  // The files a snapshot comes from, each with what its change does: theme.toml rebuilds; a kit, or the config (read
  // again first), takes a new snapshot; the receipt takes one when the last was taken while a build ran, since its check
  // stopped at the mark. Each kit the last snapshot names is watched, one that is not there yet included, so the list
  // is armed again after each snapshot.
  // shortcut: a kit named by a package that is not installed has no file to watch, so installing it shows after the next watched change or a restart; upgrade when studio must see a package arrive.
  const changes = () => {
    const at = "error" in latest ? current : latest;
    const kits = at.files.filter((each) => join(root, each) !== themeFile);
    return new Map<string, () => void>([
      [themeFile, () => schedule("theme", onDisk)],
      [configFile, () => schedule("config", async () => { await syncConfig(); await recheck(); })],
      [join(root, RECEIPT), () => { if (!("error" in latest) && latest.building) schedule("receipt", recheck); }],
      ...kits.map((each) => [join(root, each), () => schedule("kit", recheck)] as const),
    ]);
  };
  // The folder, not the file: an editor that saves by replacing the file would end a watch on the file. A file whose
  // folder is not there yet is watched from the nearest folder that is, by the name on its way.
  const watchers = new Map<string, FSWatcher>();
  const arm = () => {
    const wanted = new Map<string, Map<string, () => void>>();
    for (const [path, act] of changes()) {
      let at = path;
      while (!existsSync(dirname(at)) && dirname(at) !== at) at = dirname(at);
      const names = wanted.get(dirname(at)) ?? wanted.set(dirname(at), new Map()).get(dirname(at))!;
      const before = names.get(basename(at));
      names.set(basename(at), before ? () => { before(); act(); } : act);
    }
    for (const [dir, watcher] of watchers) if (!wanted.has(dir)) { watcher.close(); watchers.delete(dir); }
    for (const [dir, names] of wanted) {
      watchers.get(dir)?.close();
      watchers.set(dir, watch(dir, (_, name) => { const act = name && names.get(name); if (act) act(); })
        .on("error", (error) => console.error(`studio: not watching ${dir}: ${error.message}`)));
    }
  };
  arm();

  // An open page's event stream: "reload" after each build, "problem" when theme.toml does not build.
  const events = () => {
    let client: ReadableStreamDefaultController;
    return new Response(new ReadableStream({
      start(controller) { client = controller; clients.add(client); controller.enqueue(": studio\n\n"); },
      cancel() { clients.delete(client); },
    }), { headers: { ...NO_STORE, "Content-Type": "text/event-stream" } });
  };

  // The problems `breacan check` finds now, not as the last build left them: the last snapshot's, once any change in
  // flight lands, with the receipt held to the outputs on each call, so an output edited by hand shows at once. A call
  // reads neither theme.toml nor a kit, and takes no snapshot: a change to a watched file takes it. With `fixes`, each
  // problem has the fix and the approval it takes, for Review.
  const problemsNow = async (fixes = false): Promise<Problem[]> => {
    await settled();
    if (configError !== undefined) return [{ kind: "build", id: "build", message: configError }];
    const at = latest;
    if ("error" in at) return [{ kind: "build", id: "build", message: at.error }];
    const found = (fixes ? at.checked.report?.problems : undefined) ?? at.problems;
    return [...found.filter((each) => each.kind !== "receipt"), ...await at.receipt()];
  };
  const fresh = () => problemsNow();
  const review = () => problemsNow(true);
  // Takes the text on disk as the text studio built from, after a write the watcher need not rebuild.
  const adopt = async () => { known = await readFile(themeFile, "utf8"); };

  return { context, themeFile, file, current: () => current, latest: () => latest, settled, problem: () => problem, fresh, review, adopt, fail: report, serial, built, refresh, write, events };
};
