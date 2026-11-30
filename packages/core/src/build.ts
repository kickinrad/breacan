// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// One build: theme.toml compiled over its base chain, resolved, then every output part run. `breacan build` writes
// the files and the receipt; `breacan check` builds in memory and holds the tree to the receipt instead.
// Both run with the cwd at the project root, the receipt's paths being relative to it.
import { existsSync } from "node:fs";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import type { CommandContext, OutputFile, OutputPart, Part, Problem, Talk, ThemeMode } from "./addon.ts";
import { stamp, wantsHeader } from "./header.mjs";
import { CONFIG, isTable, partsOf, type Project } from "./project.ts";
import { checkReceipt, readReceipt, receipt, RECEIPT, Stale, staleOutputs } from "./receipt.mjs";
import { chain, type ContrastRead, loadInputs, readTheme, resolveAll, THEME, Unheld } from "./theme.ts";
import pkg from "../package.json" with { type: "json" };

// semver.org's own expression for Semantic Versioning 2.0.0.
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

// What a part gets besides its result: reading a project file, and telling the person running the build.
const talk = (part: Part, read: Talk["read"]): Talk => ({
  read,
  log: (message) => console.log(`${part.name}: ${message}`),
  warn: (message) => console.warn(`warning: ${part.name}: ${message}`),
});

// The theme resolved, and the files every part read on the way.
const resolveTheme = async (project: Project) => {
  const theme = await readTheme(project.root, project.config.paths?.theme ?? THEME, partsOf(project, "base").map((base) => base.name));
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
  const inputsLoaded = await loadInputs(partsOf(project, "input"), (input) => input.load({ options: project.optionsFor(input), ...talk(input, read) }));
  const resolved = await resolveAll(
    theme, partsOf(project, "base"), (base, mode) => base.tokens({ options: project.optionsFor(base), scheme: mode.scheme, ...talk(base, read) }),
    (base) => project.optionsFor(base), inputsLoaded,
    partsOf(project, "output").flatMap((output) => (output.platform ? [{ output: output.name, platform: output.platform }] : [])),
  );
  return { theme: { ...theme, version, modes: resolved.modes as ThemeMode[] }, inputs, read, permutations: resolved.permutations, platforms: resolved.platforms, contrast: resolved.contrast };
};

// The outputs of a build, ready to run: each output's context (its real options, the resolutions, and `output()` for
// the files another output writes), and `files`, which runs an output once however many ask. A renderer is given the
// same context as the output's `write`, so what it draws is what the output would write.
const machine = async (project: Project) => {
  const { theme, inputs, read, permutations, platforms, contrast } = await resolveTheme(project);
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
  const contextFor = (output: OutputPart) => ({
    theme: { name: theme.name, version: theme.version, modes: theme.modes, contrast, pairs: theme.pairs ?? [] },
    permutations,
    platforms,
    options: project.optionsFor(output),
    ...talk(output, read),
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
  return { theme, inputs, permutations, parts, files, contextFor, contrast };
};

const run = async (project: Project) => {
  const { theme, inputs, permutations, parts, files, contrast } = await machine(project);
  const outputs: OutputFile[] = [];
  // Each path an output writes, checked once every output has run, so a file any of them read counts as an input:
  // inside the root, not an input or the receipt, and written by one output only. Nothing is written before then.
  const writers = new Map<string, { name: string; path: string }>();
  for (const output of parts) {
    const own = await files(output);
    for (const { path } of own) {
      const at = relative(project.root, resolve(project.root, path));
      if (at === "" || at.startsWith("..") || isAbsolute(at)) throw new Error(`output ${output.name} writes ${path}, which is outside the project`);
      if (writers.has(at)) throw new Error(`outputs ${writers.get(at)!.name} and ${output.name} both write ${at}`);
      writers.set(at, { name: output.name, path });
    }
    outputs.push(...stamp(own, { name: theme.name, version: theme.version }, output.name));
  }
  const reserved = new Set([...inputs, RECEIPT].map((path) => relative(project.root, resolve(project.root, path))));
  for (const [at, { name, path }] of writers) {
    if (reserved.has(at)) throw new Error(`output ${name} writes ${path}, which is ${at === RECEIPT ? "the receipt" : "an input of the build"}`);
  }
  for (const each of contrast) console.log(exceptionLine(each));
  const lowered = theme.lowered ?? [];
  for (const { fg, bg, min, from, kit, why } of lowered) console.log(`contrast pair lowered: ${fg} on ${bg} may read ${min}:1, below the ${from}:1 the kit ${kit} requires. Why: ${why}`);
  return { inputs, outputs, permutations, contrast, lowered };
};

// One [contrast] exception as the build and the check print it: never silent.
const exceptionLine = ({ name, fg, bg, floor, min, reads, mode, platform, why }: ContrastRead) =>
  `contrast exception ${name}: ${fg} on ${bg} may read ${min}:1, below its ${floor}:1 floor; it reads ${reads}:1 at worst (the mode ${mode}${platform ? ` of the platform ${platform}` : ""}). Why: ${why}`;

export const build = async (project: Project) => {
  const { inputs, outputs, contrast, lowered } = await run(project);
  // A file the last build wrote and this one does not, such as the css output's stylesheet once `css: false` drops it,
  // goes, so no stale output passes the check; one edited by hand stops the build before it writes anything.
  const stale = await staleOutputs(await readReceipt().catch(() => undefined), outputs.map((output) => output.path));
  const edited = stale.filter((each) => each.edited).map((each) => each.path);
  if (edited.length) throw new Error(`the last build wrote ${edited.join(", ")}, which this build no longer writes, and ${edited.length === 1 ? "it was" : "they were"} edited since; move or delete ${edited.length === 1 ? "it" : "them"}, then build`);
  for (const { path, content } of outputs) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, content);
  }
  for (const { path } of stale) {
    await unlink(path);
    console.log(`removed ${path}, which the build no longer writes`);
  }
  await writeFile(RECEIPT, await receipt({ engine: pkg.version, inputs, outputs, header: (output: OutputFile) => wantsHeader(output.path), contrast, lowered }));
  return outputs;
};

export const check = async (project: Project) => {
  const { inputs, outputs } = await run(project);
  const held = await readReceipt();
  if (held === undefined) throw new Stale(RECEIPT, `${RECEIPT} is missing; run breacan build to make it, then commit it`);
  await checkReceipt(held, inputs.filter((path) => existsSync(path)), outputs.map((output) => output.path));
};

// What `check` failed on, as data: a mode's problems one by one, a file out of step with the receipt, or the build's
// own error, each with the text the CLI prints.
const problemsOf = (error: unknown): Problem[] => {
  if (error instanceof Unheld) return error.problems;
  if (error instanceof Stale) return [{ kind: "receipt", path: error.path, message: error.message }];
  return [{ kind: "build", message: (error as Error).message }];
};

// What a command part gets: the project's verbs, not the project.
export const commandContext = (project: Project, part: Part, args: string[]): CommandContext<Record<string, any>> => ({
  root: project.root,
  args,
  options: project.optionsFor(part),
  build: () => build(project),
  check: () => check(project),
  problems: () => check(project).then(() => [], problemsOf),
  tokens: async () => (await resolveTheme(project)).permutations,
  theme: async () => {
    const theme = await readTheme(project.root, project.config.paths?.theme ?? THEME, partsOf(project, "base").map((base) => base.name));
    const bases = chain(theme.base, partsOf(project, "base")).map((base) => base.name).reverse();
    return { file: theme.file, kits: theme.kits ?? [], bases, statesModes: theme.modes !== undefined };
  },
  parts: (kind) => partsOf(project, kind),
  renderers: () => partsOf(project, "output").filter((output) => typeof output.render === "function").map((output) => output.name),
  render: async (name) => {
    const { parts, contextFor } = await machine(project);
    const found = parts.find((each) => each.name === name);
    if (!found) throw new Error(`there is no output "${name}" (outputs: ${parts.map((each) => each.name).join(", ")})`);
    if (typeof found.render !== "function") throw new Error(`the output "${name}" has no renderer (renderers: ${parts.filter((each) => typeof each.render === "function").map((each) => each.name).join(", ") || "none"})`);
    const page = await found.render(contextFor(found));
    if (typeof page?.html !== "string") throw new Error(`the renderer of the output "${name}" must return { html, files? }, not ${typeof page === "string" ? "a bare string" : JSON.stringify(typeof page)}`);
    const isSelectors = (value: unknown) => Array.isArray(value) && value.every((each) => typeof each?.selector === "string" && (each.host === undefined || typeof each.host === "string"));
    if (page.parts !== undefined && !isTable(page.parts)) throw new Error(`the renderer of the output "${name}" gives a parts table that is not a table of components`);
    for (const [component, parts] of Object.entries(page.parts ?? {})) {
      if (!isTable(parts) || !Object.values(parts).every(isSelectors)) throw new Error(`the renderer of the output "${name}" gives ${component} in its parts table no table of parts, each a list of { selector, host? }`);
    }
    return page;
  },
});
