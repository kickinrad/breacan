// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// One build: theme.toml compiled over its base chain, resolved, then every output part run. `breacan build` writes
// the files and the receipt; `breacan check` builds in memory and holds the tree to the receipt instead.
// Both run with the cwd at the project root, the receipt's paths being relative to it.
import { existsSync } from "node:fs";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { realpath, stat } from "node:fs/promises";
import { dirname, relative, resolve } from "node:path";
import type { BasePart, CheckReport, CommandContext, LookResult, OutputFile, OutputPart, OutputSummary, Part, Permutation, PlatformResolution, Problem, Snapshot, Talk, ThemeMode, ThemeRead, Unread } from "./addon.ts";
import { addonProblems } from "./checks.ts";
import { SPEC } from "./components.ts";
import { stamp, wantsHeader } from "./header.mjs";
import { CONFIG, isTable, loadProject, partsOf, type Project } from "./project.ts";
import { leaves, realLocation } from "./paths.mjs";
import { BUILDING, checkReceipt, drift, markBuilding, readReceipt, receiptParts, save, receipt, RECEIPT, Stale, staleOutputs } from "./receipt.mjs";
import { adaptedProblems, chain, chainFor, type ContrastRead, fixTarget, foundationOf, loadInputs, movedBy, platformsFor, problemId, readTheme, resolveAll, sourcesFor, THEME, type Theme, bytesRead, themeText, type ThemeReads, Unheld, withValue } from "./theme.ts";
import { applyLook, readLook } from "./look.ts";
import pkg from "../package.json" with { type: "json" };

// semver.org's own expression for Semantic Versioning 2.0.0.
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

// Where a build's lines go: its log lines to stdout and its warnings to stderr, or both nowhere for a build run only
// for what it finds.
interface Say { log(line: string): void; warn(line: string): void }
const LOUD: Say = { log: (line) => console.log(line), warn: (line) => console.warn(line) };
const QUIET: Say = { log: () => {}, warn: () => {} };

// What a part gets besides its result: reading a project file, and telling the person running the build.
const talk = (part: Part, read: Talk["read"], say: Say): Talk => ({
  read,
  log: (message) => say.log(`${part.name}: ${message}`),
  warn: (message) => say.warn(`warning: ${part.name}: ${message}`),
});

// The platforms the project's outputs need, each with the output that needs it.
const neededPlatforms = (project: Project) => partsOf(project, "output").flatMap((output) => (output.platform ? [{ output: output.name, platform: output.platform }] : []));

// theme.toml's path from the root, as the config sets it.
const themeFile = (project: Project) => project.config.paths?.theme ?? THEME;

// theme.toml and its kits, read: the one read every view of a run starts from. `reads` keeps the bytes of each file,
// and a file it already holds is not read again.
const readOf = (project: Project, reads: ThemeReads = new Map()) => readTheme(project.root, themeFile(project), partsOf(project, "base").map((base) => base.name), undefined, undefined, reads);

// What resolving the theme starts from: theme.toml and its kits read (or the read given, with the bytes `reads` holds),
// the version, and every input run, with the files each part read on the way. `resolved()` resolves the theme once
// however many ask; `quietTokensOf` runs a base as `tokensOf` does, telling no one, for a resolve run only for what it finds.
const prepare = async (project: Project, say: Say, reads: ThemeReads = new Map(), given?: Theme) => {
  const theme = given ?? await readOf(project, reads);
  const inputs = [theme.file, ...(theme.kits ?? []), project.configFile].filter((path): path is string => path !== undefined);
  // The kit's version, read from the file `paths.version` names; it goes in each header. A project that sets no path has none.
  let version: string | undefined;
  const versionFile = project.config.paths?.version;
  if (versionFile !== undefined) {
    try { version = (await readFile(resolve(project.root, versionFile), "utf8")).trim(); }
    catch (error) { throw new Error(`${CONFIG}: paths.version names ${versionFile}, which cannot be read (${(error as Error).message})`, { cause: error }); }
    if (!SEMVER.test(version)) throw new Error(`${versionFile} must hold a semantic version, not ${JSON.stringify(version)}`);
    inputs.push(versionFile);
  }
  const read = async (path: string) => { inputs.push(path); return readFile(resolve(project.root, path), "utf8"); };
  const inputsLoaded = await loadInputs(partsOf(project, "input"), (input) => input.load({ options: project.optionsFor(input), ...talk(input, read, say) }));
  const tokensOf = (base: BasePart, mode: ThemeMode) => base.tokens({ options: project.optionsFor(base), scheme: mode.scheme, ...talk(base, read, say) });
  const quietTokensOf = (base: BasePart, mode: ThemeMode) => base.tokens({ options: project.optionsFor(base), scheme: mode.scheme, ...talk(base, read, QUIET) });
  const optionsOf = (base: BasePart) => project.optionsFor(base);
  let resolution: ReturnType<typeof resolveAll> | undefined;
  const resolved = () => (resolution ??= resolveAll(theme, partsOf(project, "base"), tokensOf, optionsOf, inputsLoaded, neededPlatforms(project)));
  // What the outputs wrote and every file the run read, once a run of this read finishes: the receipt is held to them.
  const ran: { files?: { inputs: string[]; written: string[] } } = {};
  return { theme, reads, version, inputs, read, inputsLoaded, tokensOf, quietTokensOf, optionsOf, resolved, ran };
};

// The theme resolved, and the files every part read on the way.
// A caller that also needs the sources or the resolution gives what `prepare` returned, so the inputs run, and the
// theme resolves, once for all.
type Prepared = Awaited<ReturnType<typeof prepare>>;
const resolveTheme = async (project: Project, say: Say = LOUD, prepared?: Prepared) => {
  const { theme, reads, version, inputs, read, resolved: resolve } = prepared ?? await prepare(project, say);
  const resolved = await resolve();
  return { reads, raw: theme, theme: { ...theme, version, modes: resolved.modes as ThemeMode[] }, inputs, read, permutations: resolved.permutations, platforms: resolved.platforms, mappings: resolved.mappings, contrast: resolved.contrast };
};

// The outputs of a build, ready to run: each output's context (its real options, the resolutions, and `output()` for
// the files another output writes), and `files`, which runs an output once however many ask. A renderer is given the
// same context as the output's `write`, so what it draws is what the output would write.
const machine = async (project: Project, say: Say = LOUD, prepared?: Prepared) => {
  const { reads, raw, theme, inputs, read, permutations, platforms, contrast } = await resolveTheme(project, say, prepared);
  const parts = partsOf(project, "output");
  // Each output runs once, whether the loop or another output asks first. `waiting` holds the edges of every output
  // now waiting on another, across all that run together, so an edge that would close a cycle fails, naming the
  // chain, instead of hanging.
  const written = new Map<OutputPart, Promise<OutputFile[]>>();
  const waiting = new Map<string, Set<string>>();
  const reach = (from: string, to: string, seen = new Set<string>()): string[] | undefined => {
    if (from === to) return [from];
    if (seen.has(from)) return undefined;
    seen.add(from);
    for (const next of waiting.get(from) ?? []) {
      const rest = reach(next, to, seen);
      if (rest) return [from, ...rest];
    }
    return undefined;
  };
  // Each output's Looks, applied once however often its context is asked for.
  const looks = new Map<OutputPart, Record<string, LookResult>>();
  const looked = (output: OutputPart) => {
    const addon = project.addons.find((each) => each.parts.includes(output))!.name;
    const given = (project.config.options?.[addon] ?? {}) as Record<string, unknown>;
    if (!looks.has(output)) looks.set(output, looksOf(output, project.optionsFor(output), given, platforms, (each, platform) => adaptedProblems(raw, each, platform)));
    return looks.get(output)!;
  };
  const contextFor = (output: OutputPart) => ({
    theme: { name: theme.name, version: theme.version, modes: theme.modes, contrast, pairs: theme.pairs ?? [] },
    permutations,
    platforms,
    looks: looked(output),
    options: project.optionsFor(output),
    ...talk(output, read, say),
    output: async (name: string) => {
      const found = parts.find((each) => each.name === name);
      if (!found) throw new Error(`output ${output.name} asks for the output "${name}", which this project lacks (outputs: ${parts.map((each) => each.name).join(", ")})`);
      const back = reach(name, output.name);
      if (back) throw new Error(`outputs ask for each other: ${[output.name, ...back].join(" → ")}`);
      const edges = waiting.get(output.name) ?? new Set<string>();
      waiting.set(output.name, edges);
      edges.add(name);
      try { return await files(found); } finally { edges.delete(name); }
    },
  });
  const files = (output: OutputPart): Promise<OutputFile[]> => {
    let result = written.get(output);
    if (!result) {
      result = Promise.resolve(output.write(contextFor(output)));
      written.set(output, result);
    }
    return result;
  };
  return { reads, theme, inputs, permutations, parts, files, contextFor, contrast };
};

// Each Look the output declares, by platform: its option read (a bad value fails, naming the output and the option),
// applied to the platform's family, and the result held to the theme's contrast rules, which the build refuses to break.
// A Look the project sets for a platform the build did not resolve fails, saying so; a default one is left out.
const looksOf = (
  output: OutputPart, options: Record<string, unknown>, given: Record<string, unknown>, platforms: Record<string, PlatformResolution>,
  problems: (looked: Permutation[], platform: string) => { message: string; mode?: string }[],
): Record<string, LookResult> => Object.fromEntries(Object.entries(output.looks ?? {}).flatMap(([option, platform]) => {
  const value = options[option];
  if (value === undefined) return [];
  const parts = readLook(value as string, platform, `output ${output.name}, option ${option}`);
  const family = platforms[platform];
  if (!family) {
    if (given[option] === undefined) return [];
    throw new Error(`output ${output.name}, option ${option}: it sets a Look in ${platform}, which this theme does not declare; add the platform ${platform} to the theme, or remove the option`);
  }
  const { permutations, changes } = applyLook(family.permutations, family.language, parts);
  const broken = problems(permutations, platform);
  if (broken.length) {
    throw new Error(`output ${output.name}, option ${option}: the Look ${JSON.stringify(value)} does not hold:\n${broken.map((each) => `${each.message} (mode ${each.mode})`).join("\n")}\nSet the part that breaks to theme, or set the theme's colours to read on the language's.`);
  }
  return [[platform, { option, value: value as string, parts, permutations, changes }]];
}));

const run = async (project: Project, say: Say, prepared?: Prepared) => {
  const { reads, theme, inputs, permutations, parts, files, contrast, contextFor } = await machine(project, say, prepared);
  const outputs: OutputFile[] = [];
  // The output that wrote each file, for the receipt.
  const owners = new Map<OutputFile, string>();
  // Each path an output writes, checked once every output has run, so a file any of them read counts as an input:
  // inside the root, not an input or the receipt, and written by one output only. Nothing is written before then.
  const writers = new Map<string, { name: string; path: string }>();
  const realRoot = await realpath(project.root);
  for (const output of parts) {
    const own = await files(output);
    for (const { path, content } of own) {
      if (typeof content !== "string" && !(content instanceof Uint8Array)) throw new Error(`output ${output.name} writes ${path} with content that is neither text nor bytes`);
      const at = relative(project.root, resolve(project.root, path));
      if (at === "" || leaves(at)) throw new Error(`output ${output.name} writes ${path}, which is outside the project`);
      // A link on the way (a folder, or the file itself) that leads out would write outside the project; a pipe or a folder would hold or fail the write.
      const real = await realLocation(resolve(project.root, path));
      if (leaves(relative(realRoot, real))) throw new Error(`output ${output.name} writes ${path}, which leads outside the project through a link`);
      const there = await stat(real).catch(() => undefined);
      if (there && !there.isFile()) throw new Error(`output ${output.name} writes ${path}, which is not a regular file`);
      if (writers.has(at)) throw new Error(`outputs ${writers.get(at)!.name} and ${output.name} both write ${at}`);
      writers.set(at, { name: output.name, path });
    }
    for (const file of stamp(own, { name: theme.name, version: theme.version }, output.name)) { outputs.push(file); owners.set(file, output.name); }
  }
  const reserved = new Set([...inputs, RECEIPT].map((path) => relative(project.root, resolve(project.root, path))));
  for (const [at, { name, path }] of writers) {
    if (reserved.has(at)) throw new Error(`output ${name} writes ${path}, which is ${at === RECEIPT ? "the receipt" : "an input of the build"}`);
  }
  for (const each of contrast) say.log(exceptionLine(each));
  const lowered = theme.lowered ?? [];
  for (const { fg, bg, min, from, kit, why } of lowered) say.log(`contrast pair lowered: ${fg} on ${bg} may read ${min}:1, below the ${from}:1 the kit ${kit} requires. Why: ${why}`);
  if (prepared) prepared.ran.files = { inputs: [...inputs], written: outputs.map((output) => output.path) };
  return { reads, inputs, outputs, owners, writers: parts.map((output) => output.name), permutations, contrast, lowered, contextFor, modes: theme.modes as ThemeMode[], written: new Set(writers.keys()) };
};

// One [contrast] exception as the build and the check print it: never silent.
const exceptionLine = ({ name, fg, bg, floor, min, reads, mode, platform, why }: ContrastRead) =>
  `contrast exception ${name}: ${fg} on ${bg} may read ${min}:1, below its ${floor}:1 floor; it reads ${reads}:1 at worst (the mode ${mode}${platform ? ` of the platform ${platform}` : ""}). Why: ${why}`;

export const build = async (project: Project) => {
  const { inputs, outputs, owners, writers, contrast, lowered } = await run(project, LOUD);
  // A file the last build wrote and this one does not, such as the css output's stylesheet once `css: false` drops it,
  // goes, so no stale output passes the check; one edited by hand stops the build before it writes anything.
  const stale = await staleOutputs(await readReceipt().catch(() => undefined), outputs.map((output) => output.path));
  const edited = stale.filter((each) => each.edited).map((each) => each.path);
  if (edited.length) throw new Error(`the last build wrote ${edited.join(", ")}, which this build no longer writes, and ${edited.length === 1 ? "it was" : "they were"} edited since; move or delete ${edited.length === 1 ? "it" : "them"}, then build`);
  // The mark tells a reader that the tree may be half written, and stays if the build stops partway.
  await markBuilding();
  for (const { path, content } of outputs) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
  for (const { path } of stale) {
    await unlink(path);
    console.log(`removed ${path}, which the build no longer writes`);
  }
  await save(await receipt({ engine: pkg.version, inputs, outputs, header: (output: OutputFile) => typeof output.content === "string" && wantsHeader(output.path), owner: (output: OutputFile) => owners.get(output), writers, contrast, lowered }));
  return outputs;
};

// A build that marked the receipt has the tree half written, so what differs is not a hand edit.
const marked = (receipt: { building?: boolean } | undefined) => { if (receipt?.building === true) throw new Stale([{ file: RECEIPT, message: BUILDING }]); };

export const check = async (project: Project, say: Say = LOUD, again = true, prepared?: Prepared): Promise<void> => {
  // Before the outputs run: no writer is asked to answer for a tree a build is rewriting.
  marked(await readReceipt().catch(() => undefined));
  const { reads, inputs, outputs, contextFor, modes, written } = await run(project, say, prepared);
  // The addons' checks run on the theme the outputs were written from; their problems join the receipt's, so the list is whole.
  const found = await addonProblems(project, contextFor as (part: Part) => ReturnType<typeof contextFor>, modes, written);
  for (const line of found.approved) say.log(line);
  const failed = (stale?: Stale) => {
    if (!found.problems.length) { if (stale) throw stale; return; }
    throw new Unheld([...found.problems.map((each) => each.message), ...(stale ? [stale.message] : [])].join("\n"), [...found.problems, ...(stale ? receiptProblems(stale) : [])]);
  };
  const held = await readReceipt();
  if (held === undefined) return failed(new Stale([{ file: RECEIPT, message: `${RECEIPT} is missing; run breacan build to make it, then commit it` }]));
  marked(held);
  try {
    // theme.toml and its kits are hashed as they were read, so the problems hold the tree to the very theme the outputs came from.
    await checkReceipt(held, inputs.filter((path) => existsSync(path)), outputs.map((output) => output.path), bytesRead(reads));
  } catch (error) {
    // A build that began, or finished, while the tree was hashed: the receipt is not the one read, so the difference is
    // not a hand edit. Read it again, once, and say a build is running if it is.
    const after = await readReceipt().catch(() => undefined);
    marked(after);
    // Again from the same read: a caller that gave one gets problems of that theme, not of a newer one.
    if (again && JSON.stringify(after) !== JSON.stringify(held)) return check(project, say, false, prepared);
    if (error instanceof Stale) return failed(error);
    throw error;
  }
  failed();
};

// A file out of step with the receipt, as a problem each.
const receiptProblems = (stale: Stale): Problem[] => stale.stale.map(({ file, message }: { file: string; message: string }) => ({ kind: "receipt", id: problemId({ kind: "receipt", file, message }), file, message }));

/** A build that fails, or a config that does not load, as the one problem `check` reports. */
export const buildProblem = (error: unknown): Problem => ({ kind: "build", id: "build", message: error instanceof Error ? error.message : String(error) });

// What `check` failed on, as data: a mode's problems one by one, a file out of step with the receipt, or the build's
// own error, each with the text the CLI prints.
const problemsOf = (error: unknown): Problem[] => {
  if (error instanceof Unheld) return error.problems;
  if (error instanceof Stale) return receiptProblems(error);
  return [buildProblem(error)];
};

// Each output with the files the last build's receipt says it wrote, read from the receipt and the tree: no output
// runs. An output the receipt cannot speak for (none, an older engine's, or one that does not list it) carries an
// `error` and no `files`. One it lists carries its `files`, and an `error` beside them when an input or one of its
// files differs now, or the receipt is marked `building`, so one never hides the others.
//
// shortcut: outputs() reads the last good receipt, so a build that fails still lists the files of the last one that
// worked, and the header's check badge shows the failure. Upgrade when the Theme page needs per-output build failures.
const outputsOf = async (project: Project, again = true): Promise<OutputSummary[]> => {
  const held = await readReceipt().catch((error: Stale) => error);
  const marked = isTable(held) && held.building === true;
  const read = held instanceof Error ? held.message
    : held === undefined ? `${RECEIPT} is missing; run breacan build`
      : marked ? undefined
        : !isTable(held) || !isTable(held.outputs) || !isTable(held.inputs) || !Object.values(held.outputs).every((entry) => isTable(entry) && typeof entry.sha256 === "string") ? `${RECEIPT} is not a receipt this engine reads; run breacan build` : undefined;
  const parts = partsOf(project, "output");
  const summary = (output: OutputPart) => ({
    name: output.name,
    addon: project.addons.find((addon) => addon.parts.includes(output))!.name,
    ...(output.platform && { platform: output.platform }),
    ...(output.looks && { looks: output.looks }),
    options: Object.fromEntries(Object.keys(output.options ?? {}).map((key) => [key, project.optionsFor(output)[key]])),
  });
  const entries = read === undefined && isTable(held?.outputs) ? Object.entries(held.outputs as Record<string, { output?: string }>) : [];
  // The files of a marked receipt are the last build's, which a build may be rewriting: they are not compared.
  const differing = read === undefined && !marked ? await drift(held) : [];
  const listed = (output: OutputPart) => entries.filter(([, entry]) => entry.output === output.name).map(([path]) => path);
  // A receipt that lists a path that leaves the project (edited by hand, or from another tree), by its name or by a link
  // on the way, or one that is not a regular file, gives no consumer that path: the output's error names it and why.
  const root = await realpath(project.root);
  const reasonFor = async (path: string): Promise<string | undefined> => {
    if (leaves(relative(project.root, resolve(project.root, path)))) return "is outside the project";
    const real = await realLocation(resolve(project.root, path)).catch(() => undefined);
    if (real === undefined) return undefined;
    if (leaves(relative(root, real))) return "leads outside the project";
    const there = await stat(real).catch(() => undefined);
    return there && !there.isFile() ? "is not a regular file" : undefined;
  };
  const reasons = new Map(await Promise.all(entries.map(async ([path]) => [path, await reasonFor(path)] as const)));
  const results = parts.map((output): OutputSummary => {
    if (read !== undefined) return { ...summary(output), error: read };
    if (!Array.isArray(held.writers)) return { ...summary(output), error: marked ? BUILDING : `${RECEIPT} is from an older engine and names no outputs; run breacan build` };
    if (!held.writers.includes(output.name)) return { ...summary(output), error: marked ? BUILDING : `the output "${output.name}" is not in ${RECEIPT}; run breacan build` };
    const all = listed(output);
    const files = all.filter((path) => !reasons.get(path));
    const strayed = all.filter((path) => reasons.get(path));
    if (strayed.length) return { ...summary(output), files, error: `${RECEIPT} lists ${strayed.map((path) => `${path} for the output "${output.name}", which ${reasons.get(path)}`).join("; ")}; run breacan build` };
    if (marked) return { ...summary(output), files, error: BUILDING };
    const differs = [...differing.filter((each) => each.file in held.inputs), ...differing.filter((each) => files.includes(each.file))].map((each) => each.message);
    return { ...summary(output), files, ...(differs.length && { error: `${RECEIPT} is out of date: ${differs.join("; ")}` }) };
  });
  // A build that began while the tree was read changed the receipt (it marks it first): read again, so a half-written
  // file is never reported as edited by hand.
  const after = await readReceipt().catch((error: Stale) => error);
  if (JSON.stringify(after) !== JSON.stringify(held)) return again ? outputsOf(project, false) : results.map((each) => ({ ...each, error: BUILDING }));
  return results;
};

// theme.toml as the build reads it, with its layers and chains, from a read of it: it runs no base.
const themeOf = (project: Project, theme: Theme): ThemeRead => {
  const bases = partsOf(project, "base");
  const names = (chained: BasePart[]) => chained.map((base) => base.name).reverse();
  const platformBases = Object.fromEntries(platformsFor(theme, bases, neededPlatforms(project)).map((platform) => [platform, names(chainFor(theme.base, bases, platform))]));
  const kits = (theme.kits ?? []).map((file) => ({ file, name: theme.kitNames![file]! }));
  const exceptions = Object.values(theme.contrast ?? {}).map(({ name, fg, bg, min }) => ({ name, fg, bg, min }));
  return { file: theme.file, ...(theme.named && { name: theme.name }), foundation: foundationOf(theme, bases), kits, bases: names(chain(theme.base, bases)), platformBases, statesModes: theme.modes !== undefined, exceptions };
};

// A step that failed, kept as the error that stopped it, so each view of one run can say why it has none.
type Got<T> = T | { error: unknown };
const got = <T>(work: () => T | Promise<T>): Promise<Got<T>> => Promise.resolve().then(work).catch((error: unknown) => ({ error }));
const failed = <T>(each: Got<T>): each is { error: unknown } => typeof each === "object" && each !== null && "error" in each;
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

// One read of theme.toml and its kits, with the inputs run on it and the check's problems: what both `report()` and
// `snapshot()` start from, so a live input cannot give either two themes. theme.toml's text is read first, so a theme
// that does not parse still has it; the theme is read from those same bytes. `say` tells the inputs' and the bases' lines.
const runOf = async (project: Project, say: Say) => {
  const reads: ThemeReads = new Map();
  const text = await got(() => themeText(project.root, themeFile(project), reads));
  const read = failed(text) ? text : await got(() => readOf(project, reads));
  const prepared = failed(read) ? read : await got(() => prepare(project, say, reads, read));
  const problems = failed(prepared) ? problemsOf(prepared.error) : await check(project, QUIET, true, prepared).then(() => [], problemsOf);
  const theme = failed(read) ? read : await got(() => themeOf(project, read));
  return { reads, text, prepared, problems, theme };
};

// `breacan check --json`: the check's problems, and the theme's layers and sources from the same run of the inputs. A
// build that fails may stop before the layers or the sources; its problem already says why, so they are left out. Any
// other failure to read them is an error of its own.
const reportOf = async (project: Project, { prepared, problems, theme: layers }: Awaited<ReturnType<typeof runOf>>): Promise<CheckReport> => {
  const stopped = problems.some((problem) => problem.kind === "build");
  const settle = <T>(work: () => Promise<T>) => work().catch((error) => { if (stopped) return undefined; throw error; });
  const theme = failed(layers) ? await settle(() => Promise.reject(layers.error)) : layers;
  const sources = theme && !failed(prepared) ? await settle(() => sourcesFor(prepared.theme, partsOf(project, "base"), prepared.quietTokensOf, prepared.optionsOf, prepared.inputsLoaded)) : undefined;
  const fixed = failed(prepared) ? problems : await withFixes(project, prepared, problems);
  return { ok: !problems.length, problems: fixed, ...(theme && { theme: { ...(theme.name !== undefined && { name: theme.name }), foundation: theme.foundation, kits: theme.kits, ...(sources && { sources }) } }) };
};

// `snapshot()`: theme.toml's text and tables, the theme, its resolutions, the problems and the report, all from one
// read of theme.toml and its kits. It tells the inputs' and the bases' lines once, as a build does; the check's and the
// fixes' own runs tell none.
const snapshotOf = async (project: Project): Promise<Snapshot> => {
  const run = await runOf(project, LOUD);
  const { reads: taken, text, prepared, problems, theme } = run;
  const parsed = failed(text) ? text : await got(() => ({ tables: Bun.TOML.parse(text) as Record<string, unknown> }));
  const resolved = failed(prepared) ? prepared : await got(async () => {
    const { permutations, platforms, mappings } = await prepared.resolved();
    return { permutations, platforms: Object.fromEntries(Object.entries(platforms).map(([name, { permutations, language }]) => [name, { permutations, language }])), mappings };
  });
  const report = await got(() => reportOf(project, run));
  const said = <T>(each: Got<T>): T | Unread => (failed(each) ? { error: reason(each.error) } : each);
  const files = failed(prepared) ? undefined : prepared.ran.files;
  const own = problems.filter((problem) => problem.kind === "receipt").map(({ fix: _fix, ...problem }) => problem);
  // The inputs as this read finds them against the receipt: the per-request check reads outputs only.
  const inputs = files && !failed(prepared) ? await receiptInputs(files, prepared.reads) : [];
  return {
    file: themeFile(project), files: [...taken.keys()], text: said(text), parsed: said(parsed), theme: said(theme), resolved: said(resolved),
    problems: problems.map(({ fix: _fix, ...problem }) => problem), report: said(report),
    building: own.some((problem) => problem.message === BUILDING),
    receipt: () => receiptNow(files, inputs, own),
  };
};

// A receipt's entries as problems; none when it lists none.
const receiptOf = (entries: { file: string; message: string }[]) => (entries.length ? receiptProblems(new Stale(entries)) : []);

// Each input new, gone or changed since the build, against the receipt as the run found it: theme.toml and its kits
// as the run read them. A receipt that is missing, marked or unreadable gives none here; `receiptNow` says so.
const receiptInputs = async ({ inputs, written }: { inputs: string[]; written: string[] }, reads: ThemeReads): Promise<Problem[]> => {
  const held = await readReceipt().catch(() => undefined);
  if (!isTable(held) || held.building === true) return [];
  return receiptParts(held, inputs.filter((path) => existsSync(path)), written, bytesRead(reads), { inputs: true, outputs: false })
    .then(({ inputs: found }) => receiptOf(found), () => []);
};

// The receipt's problems now, in the order a check lists them: the outputs held to it as they are on disk, and the
// inputs as the snapshot found them. It reads the receipt and the outputs, and no input. A build running marks the
// receipt, and the mark is the one problem. A snapshot whose run did not finish keeps its own receipt problems.
const receiptNow = async (files: { inputs: string[]; written: string[] } | undefined, inputs: Problem[], own: Problem[]): Promise<Problem[]> => {
  try {
    const held = await readReceipt();
    if (isTable(held)) marked(held);
    if (!files) return own;
    if (held === undefined) throw new Stale([{ file: RECEIPT, message: `${RECEIPT} is missing; run breacan build to make it, then commit it` }]);
    const { listed, outputs } = await receiptParts(held, [], files.written, undefined, { inputs: false, outputs: true });
    return [...receiptOf(listed), ...inputs, ...receiptOf(outputs)];
  } catch (error) {
    return problemsOf(error);
  }
};

// Each problem with its fix only where the fix holds: set where the theme keeps the value (a palette entry the value
// names), it resolves the theme again, in every mode and family, and the problem is gone and no other is new. Each
// distinct fix resolves once.
const withFixes = async (project: Project, prepared: Prepared, problems: Problem[]): Promise<Problem[]> => {
  const before = new Set(problems.map((problem) => problem.id));
  const after = new Map<string, Promise<Set<string> | undefined>>();
  const idsWith = (key: string, value: string) => {
    if (!after.has(`${key}=${value}`)) {
      const work = resolveAll(withValue(prepared.theme, key, value), partsOf(project, "base"), prepared.quietTokensOf, prepared.optionsOf, prepared.inputsLoaded, neededPlatforms(project))
        .then(() => new Set<string>(), (error) => (error instanceof Unheld ? new Set(error.problems.map((problem) => problem.id)) : undefined));
      after.set(`${key}=${value}`, work);
    }
    return after.get(`${key}=${value}`)!;
  };
  return Promise.all(problems.map(async (whole) => {
    // An addon check's fix is its own claim; only the core's contrast fix is resolved again.
    if (whole.kind !== "contrast") return whole;
    const { fix, ...problem } = whole;
    const key = fix && fixTarget(prepared.theme, fix.key);
    if (!fix || key === undefined) return problem;
    const ids = await idsWith(key, fix.value);
    const holds = ids !== undefined && !ids.has(problem.id) && [...ids].every((id) => before.has(id));
    const moves = movedBy(prepared.theme, key);
    return holds ? { ...problem, fix: { key, value: fix.value, ...(moves.length && { moves }) } } : problem;
  }));
};

// What a command part gets: the project's verbs, not the project. Its builds and checks run one at a time, in the order
// asked, so a check never reads a tree a build in this process is writing.
export const commandContext = (loaded: Project, part: Part, args: string[]): CommandContext<Record<string, any>> => {
  // `reload()` replaces it, so every call after it runs against the config as it stands now.
  let project = loaded;
  let loads = 0;
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  return {
    root: project.root,
    args,
    options: project.optionsFor(part),
    reload: () => serial(async () => { project = await loadProject(project.root, ++loads); }),
    build: () => serial(() => build(project)),
    check: () => serial(() => check(project)),
    // A fix is checked by a full resolve, which report() runs; problems() gives none.
    problems: () => serial(() => check(project, QUIET).then(() => [], (error) => problemsOf(error).map(({ fix: _fix, ...problem }) => problem))),
    report: () => serial(async () => reportOf(project, await runOf(project, QUIET))),
    theme: async () => themeOf(project, await readOf(project)),
    snapshot: () => serial(() => snapshotOf(project)),
    outputs: () => serial(() => outputsOf(project)),
    parts: (kind) => partsOf(project, kind),
    renderers: () => partsOf(project, "output").filter((output) => typeof output.render === "function").map((output) => output.name),
    render: async (name) => {
      const { parts, contextFor } = await machine(project);
      const found = parts.find((each) => each.name === name);
      if (!found) throw new Error(`there is no output "${name}" (outputs: ${parts.map((each) => each.name).join(", ")})`);
      if (typeof found.render !== "function") throw new Error(`the output "${name}" has no renderer (renderers: ${parts.filter((each) => typeof each.render === "function").map((each) => each.name).join(", ") || "none"})`);
      const page = await found.render(contextFor(found));
      checkPage(`the renderer of the output "${name}"`, "{ html, files?, anatomy }", page);
      checkAnatomy(name, page.anatomy);
      checkMarks(name, page.html);
      return page;
    },
    actions: () => project.addons.flatMap((addon) => addon.parts.flatMap((each) => (each.actions ?? []).map(({ name, summary }) => ({ name, summary, addon: addon.name, ...(addon.own && { own: true as const }) })))),
    act: async (name, confirm) => {
      const all = project.addons.flatMap((addon) => addon.parts.flatMap((each) => (each.actions ?? []).map((action) => ({ action, part: each }))));
      const found = all.find((each) => each.action.name === name);
      if (!found) throw new Error(`there is no action "${name}" (actions: ${all.map((each) => each.action.name).join(", ") || "none"})`);
      // The confirm step: nothing runs until the person, or --yes for them, says yes.
      if (!(await confirm(found.action.summary))) return { ran: false };
      const result = await Promise.resolve().then(() => found.action.run(commandContext(project, found.part, []))).catch((error) => {
        throw new Error(`the action "${name}" failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      });
      return typeof result === "string" ? { ran: true, result } : { ran: true };
    },
    panels: () => entries(project, "panel"),
    panel: (name, mode) => draw(project, "panel", name, mode),
    screens: () => entries(project, "screen"),
    screen: (name, mode) => draw(project, "screen", name, mode),
  };
};

// The outputs that have a panel or a screen, each with its title; `own` marks a project's own addon's.
const entries = (project: Project, field: "panel" | "screen") => project.addons.flatMap((addon) => addon.parts.flatMap((part) =>
  (part.kind === "output" && part[field] !== undefined ? [{ name: part.name, title: part[field].title, ...(addon.own && { own: true as const }) }] : [])));

// One draw of an output's panel or screen, in the mode named, from the project as `build` would give it.
const draw = async (project: Project, field: "panel" | "screen", name: string, mode: string | undefined) => {
  const { parts, contextFor, theme } = await machine(project);
  const found = parts.find((each) => each.name === name);
  if (!found) throw new Error(`there is no output "${name}" (outputs: ${parts.map((each) => each.name).join(", ")})`);
  const own = found[field];
  if (own === undefined) throw new Error(`the output "${name}" has no ${field} (${field}s: ${parts.filter((each) => each[field] !== undefined).map((each) => each.name).join(", ") || "none"})`);
  const drawn = mode === undefined ? theme.modes[0]! : theme.modes.find((each) => each.name === mode);
  if (!drawn) throw new Error(`the ${field} of the output "${name}" was asked for the mode "${mode}", which the theme lacks (modes: ${theme.modes.map((each) => each.name).join(", ")})`);
  // A page calls its own writer code; output() would make it wait on itself.
  const base = contextFor(found);
  const context = { ...base, mode: drawn, output: (asked: string) => asked === name ? Promise.reject(new Error(`a ${field} cannot ask for its own output ("${name}"): call its writer code directly`)) : base.output(asked) };
  const page = await Promise.resolve().then(() => own.page(context)).catch((error) => {
    throw new Error(`the ${field} of the output "${name}" failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  });
  checkPage(`the ${field} of the output "${name}"`, "{ html, files? }", page);
  return page;
};

// A page, from a renderer or a panel, is an object with a string html and files that are absent or a list of
// { path, content }; the type is named only when the page is not an object.
const checkPage = (where: string, shape: string, page: unknown): void => {
  if (!isTable(page) || typeof page.html !== "string") throw new Error(`${where} must return an object with a string html, ${shape}${isTable(page) ? "" : `, not ${typeof page === "string" ? "a bare string" : page === null ? "null" : typeof page}`}`);
  const { files } = page;
  if (files !== undefined && !(Array.isArray(files) && files.every((file) => isTable(file) && typeof file.path === "string" && (typeof file.content === "string" || file.content instanceof Uint8Array)))) throw new Error(`${where} returns files that are not a list of { path, content }: path is a string, and content is a string or bytes`);
};

// A renderer's anatomy table must find every part of every component in the spec, each with at least one selector.
const checkAnatomy = (output: string, anatomy: unknown) => {
  const where = `the renderer of the output "${output}"`;
  if (!isTable(anatomy)) throw new Error(`${where} returns no anatomy table: give { anatomy } a selector for every part of every component (docs/addons.md#renderers)`);
  const isSelector = (each: unknown) => isTable(each) && typeof each.selector === "string" && each.selector !== "" && !each.selector.includes("::") && (each.pseudo === undefined || (typeof each.pseudo === "string" && each.pseudo.startsWith("::")));
  for (const [component, { parts }] of Object.entries(SPEC.components)) {
    const own = anatomy[component];
    for (const part of Object.keys(parts)) {
      const selectors = isTable(own) ? own[part] : undefined;
      if (!Array.isArray(selectors) || !selectors.length) throw new Error(`${where} gives no selector for ${component}'s ${part} in its anatomy table`);
      if (!selectors.every(isSelector)) throw new Error(`${where} gives ${component}'s ${part} a selector that is not { selector, pseudo? }: selector finds the element, and pseudo carries the "::" part`);
    }
  }
};

// Every component of the spec has an instance in the page with the contract's marks, and no instance lacks one. A
// section carries data-component alone; an instance carries data-variant and data-state beside it.
const checkMarks = (output: string, html: string) => {
  const where = `the renderer of the output "${output}"`;
  const marked = new Set<string>();
  for (const [tag] of html.matchAll(/<[a-z][^>]*\sdata-component="[^"]*"[^>]*>/gi)) {
    const attribute = (name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
    const [component, variant, state] = ["data-component", "data-variant", "data-state"].map(attribute);
    if (variant === undefined && state === undefined) continue;
    if (variant === undefined || state === undefined) throw new Error(`${where} marks an instance of ${component} with no ${variant === undefined ? "data-variant" : "data-state"}`);
    marked.add(component!);
  }
  const missing = Object.keys(SPEC.components).filter((component) => !marked.has(component));
  if (missing.length) throw new Error(`${where} marks no instance of ${missing.join(", ")} with data-variant and data-state (docs/addons.md#renderers)`);
};
