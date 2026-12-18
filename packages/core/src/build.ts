// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// One build: theme.toml compiled over its base chain, resolved, then every output part run. `breacan build` writes
// the files and the receipt; `breacan check` builds in memory and holds the tree to the receipt instead.
// Both run with the cwd at the project root, the receipt's paths being relative to it.
import { existsSync } from "node:fs";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, normalize, relative, resolve } from "node:path";
import type { BasePart, CheckReport, CommandContext, OutputFile, OutputPart, OutputSummary, Part, Permutation, Platform, PlatformDrawn, PlatformBlend, PlatformState, Problem, PanelEntry, RenderedPage, ScreenPage, Snapshot, SystemContext, SystemLayer, Talk, ThemeMode, ThemeRead, Unread, Viewport } from "./addon.ts";
import { PLATFORMS } from "./addon.ts";
import { assetEntries } from "./assets.ts";
import { addonProblems } from "./checks.ts";
import { SPEC } from "./components.ts";
import { stamp, wantsHeader } from "./header.mjs";
import { CONFIG, type Holder, holders, isTable, loadProject, partsOf, type Project } from "./project.ts";
import { climbs, leaves, realDestination, realInside } from "./paths.mjs";
import { BUILDING, checkReceipt, drift, markBuilding, readReceipt, save, receipt, RECEIPT, Stale, staleOutputs } from "./receipt.mjs";
import { adaptedProblems, chain, chainFor, TARTAN, type ContrastRead, fixTarget, foundationOf, loadInputs, movedBy, type Needed, platformsFor, problemId, readTheme, resolveAll, sourcesFor, THEME, type Theme, themeText, type ThemeReads, Unheld, withValue } from "./theme.ts";
import { applyBlend, readBlend } from "./blend.ts";
import { absentFiles, drawerOf, isDesignSystem, outputsOn, PlatformOff, platformStates, systemChain } from "./platforms.ts";
import pkg from "../package.json" with { type: "json" };

// semver.org's own expression for Semantic Versioning 2.0.0.
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

// Where a build's lines go: its log lines to stdout and its warnings to stderr, or both nowhere for a build run only
// for what it finds.
interface Say { log(line: string): void; warn(line: string): void }
const LOUD: Say = { log: (line) => console.log(line), warn: (line) => console.warn(line) };
const QUIET: Say = { log: () => {}, warn: () => {} };

// What a part gets besides its result: reading a project file, and telling the person running the build.
const talk = (part: { name: string }, read: Talk["read"], say: Say): Talk => ({
  read,
  log: (message) => say.log(`${part.name}: ${message}`),
  warn: (message) => say.warn(`warning: ${part.name}: ${message}`),
});

// The outputs that run: an output whose platforms are all switched off does not.
const running = (project: Project) => outputsOn(project.config, partsOf(project, "output"));

// The design systems' renderers: each base that has one, in addon order, so tartan's first.
const systemRenderers = (project: Project) => partsOf(project, "base").filter((base) => typeof base.render === "function");

// Every renderer's name: the systems' first, then each output that runs and has one.
const rendererNames = (project: Project) => [...systemRenderers(project), ...running(project).filter((output) => typeof output.render === "function")].map((each) => each.name);

// Each platform that is on, with the system it follows and its blend, on the theme's foundation.
const statesOf = (project: Project, foundation: string) => platformStates(project.config, running(project), partsOf(project, "base"), foundation);

// The systems the build resolves beyond the theme's own tables: each an output that runs needs, each a platform that is
// on follows, and `extra`, such as a system whose renderer is asked to draw. A system nothing here needs is not resolved,
// so one whose platforms are all off adds nothing to the build. A platform that follows Tartan on a theme founded on
// another system takes Tartan's family; one that follows a foundation that is no design system takes the theme's own
// family, and needs the foundation's values alone (`language`) to apply its blend.
const neededSystems = (project: Project, theme: Theme, extra: Needed[] = []): { needed: Needed[]; language: boolean } => {
  const bases = partsOf(project, "base");
  const standing = foundationOf(theme, bases);
  const hasFamily = (name: string) => bases.some((base) => base.name === name && base.system) || (name === TARTAN && standing !== TARTAN);
  const states = Object.entries(statesOf(project, standing));
  return {
    needed: [
      ...running(project).flatMap((output) => (output.system ? [{ by: `the output ${output.name}`, system: output.system }] : [])),
      ...states.flatMap(([platform, { follows }]) => (hasFamily(follows) ? [{ by: `the platform ${platform}`, system: follows }] : [])),
      ...extra,
    ],
    language: states.some(([, { follows }]) => !hasFamily(follows)),
  };
};
// The same, as resolveAll's last two arguments.
const need = (project: Project, theme: Theme, extra: Needed[] = []) => { const { needed, language } = neededSystems(project, theme, extra); return [needed, language] as const; };

// theme.toml's path from the root, as the config sets it and the reader opens it: the reader joins it to the root, so a
// leading slash (`/design/theme.toml`) names a file in the project. The inputs, the protection of each and the receipt
// all take this one path, so none of them can name a different file from the one read.
const themeFile = (project: Project) => relative(project.root, join(project.root, project.config.paths?.theme ?? THEME));

// theme.toml and its kits, read: the one read every view of a run starts from. `reads` keeps the bytes of each file,
// and a file it already holds is not read again.
const readOf = (project: Project, reads: ThemeReads = new Map()) => readTheme(project.root, themeFile(project), partsOf(project, "base").map((base) => base.name), undefined, undefined, reads);

// What resolving the theme starts from: theme.toml and its kits read (or the read given, with the bytes `reads` holds),
// the version, and every input run, with the files each part read on the way. `resolved()` resolves the theme once
// however many ask; `quietTokensOf` runs a base as `tokensOf` does, telling no one, for a resolve run only for what it finds.
const prepare = async (project: Project, say: Say, reads: ThemeReads = new Map(), given?: Theme, extra: Needed[] = []) => {
  const theme = given ?? await readOf(project, reads);
  const inputs = [theme.file, ...(theme.kits ?? []), project.configFile].filter((path): path is string => path !== undefined);
  // Each asset file the theme names, in any mode, is an input: editing one makes the build stale.
  inputs.push(...assetEntries(theme.assets, theme.modes).flatMap((each) => [each.path, ...Object.values(each.modes ?? {})]));
  // The kit's version, read from the file `paths.version` names; it goes in each header. A project that sets no path has none.
  let version: string | undefined;
  const versionFile = project.config.paths?.version;
  if (versionFile !== undefined) {
    try { version = (await readFile(resolve(project.root, versionFile), "utf8")).trim(); }
    catch (error) { throw new Error(`${CONFIG}: paths.version names ${versionFile}, which cannot be read (${(error as Error).message})`, { cause: error }); }
    if (!SEMVER.test(version)) throw new Error(`${versionFile} must hold a semantic version, not ${JSON.stringify(version)}`);
    inputs.push(versionFile);
  }
  // A file is an input once it is read: a part may look for one that is not there, such as a kit's notes.md.
  const read = async (path: string) => { const text = await readFile(resolve(project.root, path), "utf8"); inputs.push(path); return text; };
  const inputsLoaded = await loadInputs(partsOf(project, "input"), (input) => input.load({ options: project.optionsFor(input), ...talk(input, read, say) }));
  const tokensOf = (base: BasePart, mode: ThemeMode) => base.tokens({ options: project.optionsFor(base), scheme: mode.scheme, ...talk(base, read, say) });
  const quietTokensOf = (base: BasePart, mode: ThemeMode) => base.tokens({ options: project.optionsFor(base), scheme: mode.scheme, ...talk(base, read, QUIET) });
  const optionsOf = (base: BasePart) => project.optionsFor(base);
  let resolution: ReturnType<typeof resolveAll> | undefined;
  const resolved = () => (resolution ??= resolveAll(theme, partsOf(project, "base"), tokensOf, optionsOf, inputsLoaded, ...need(project, theme, extra)));
  return { theme, version, inputs, read, inputsLoaded, tokensOf, quietTokensOf, optionsOf, resolved };
};

// The theme resolved, and the files every part read on the way.
// A caller that also needs the sources or the resolution gives what `prepare` returned, so the inputs run, and the
// theme resolves, once for all.
type Prepared = Awaited<ReturnType<typeof prepare>>;
const resolveTheme = async (project: Project, say: Say = LOUD, prepared?: Prepared, extra: Needed[] = []) => {
  const { theme, version, inputs, read, resolved: resolve } = prepared ?? await prepare(project, say, undefined, undefined, extra);
  const resolved = await resolve();
  return { raw: theme, theme: { ...theme, version, modes: resolved.modes as ThemeMode[] }, inputs, read, permutations: resolved.permutations, systems: resolved.platforms, language: resolved.language, mappings: resolved.mappings, contrast: resolved.contrast };
};

// The outputs of a build, ready to run: each output's context (its real options, the resolutions, and `output()` for
// the files another output writes), and `files`, which runs an output once however many ask. A renderer is given the
// same context as the output's `write`, so what it draws is what the output would write.
// `extra`: systems to resolve beside those the build needs, as `neededSystems` takes them.
const machine = async (project: Project, say: Say = LOUD, prepared?: Prepared, extra: Needed[] = []) => {
  const { raw, theme, inputs, read, permutations, systems, language, contrast } = await resolveTheme(project, say, prepared, extra);
  const parts = running(project);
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
  const bases = partsOf(project, "base");
  const standing = foundationOf(raw, bases);
  // Each platform's blend, applied once however many outputs run on it.
  const states = statesOf(project, standing);
  const applied = new Map<Platform, PlatformBlend>();
  const platformOf = (platform: Platform) => {
    const { follows } = states[platform]!;
    if (!applied.has(platform)) applied.set(platform, blendPlatform(platform, states[platform]!, systems[follows] ? { ...systems[follows]!, system: follows } : { permutations, language: language! }, (each, system) => adaptedProblems(raw, each, system)));
    return applied.get(platform)!;
  };
  const guidance = bases.find((base) => base.name === standing)?.guidance;
  const foundation = { name: standing, ...(guidance !== undefined && { guidance }) };
  // The platforms a holder gets: an output's own, a design system's each it draws, an own addon's every one that is on,
  // and none for another part.
  const ownPlatforms = (holder: Holder): Platform[] => ("kind" in holder
    ? (holder.kind === "output" ? holder.platforms ?? [] : holder.kind === "base" && isDesignSystem(holder) ? holder.draws ?? [] : [])
    : PLATFORMS.filter((platform) => states[platform]));
  // A renderer drawing `drawn` gets that platform's blend beside its own platforms'.
  const contextFor = (output: Holder, drawn?: Platform) => ({
    theme: { name: theme.name, version: theme.version, modes: theme.modes, contrast, pairs: theme.pairs ?? [], foundation, kits: kitsOf(raw), layers: kitsOf(raw, raw.layers ?? []), assets: assetEntries(raw.assets, raw.modes) },
    permutations,
    systems,
    platforms: Object.fromEntries([...new Set([...ownPlatforms(output), ...(drawn ? [drawn] : [])])].filter((platform) => states[platform]).map((platform) => [platform, platformOf(platform)])),
    ...(drawn && { platform: drawn }),
    options: project.optionsFor(output),
    ...talk(output, read, say),
    layer: (platform: Platform) => layerOf(platform),
    output: async (name: string, { ifPresent }: { ifPresent?: boolean } = {}) => {
      const found = parts.find((each) => each.name === name);
      if (!found && ifPresent) return absentFiles();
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
  // What a system's renderer and layer hooks get: the base's own context, drawing `platform`, with no output() and no
  // layer(), since an output asks for the hook, and a layer is the hook itself: either would wait on itself. `system`
  // is the family it draws: the one the platform follows where that system's chain holds the base, so a system that
  // extends this one draws its own family through the hooks it inherits, else the base's own.
  const systemContext = (base: BasePart, platform: Platform): SystemContext<Record<string, any>> => ({
    ...contextFor(base, platform),
    platform,
    system: states[platform] && systemChain(bases, states[platform]!.follows).includes(base) ? states[platform]!.follows : base.name,
    output: (name: string) => Promise.reject(new Error(`the system ${base.name} asks for the output "${name}": a design system's renderer and layers cannot ask for an output`)),
    layer: (asked: Platform) => { throw new Error(`the system ${base.name} asks for layer(${JSON.stringify(asked)}): a design system's renderer and layers cannot ask for a layer`); },
  });
  // A platform's system layer: each hook from the nearest design system in the chain of the system the platform follows.
  const layerOf = (platform: Platform): SystemLayer => {
    const state = states[platform];
    if (!state) throw new PlatformOff(`layer(${JSON.stringify(platform)}): ${notOn(platform)}`);
    // The system's chain, then Tartan when the chain does not hold it: Tartan's layer is the root of every one.
    const own = systemChain(bases, state.follows).filter(isDesignSystem);
    const chained = [...own, ...bases.filter((base) => base.name === TARTAN && !own.includes(base))];
    const run = async (hook: "webLayer" | "webFiles" | "dtcgFiles") => {
      const base = chained.find((each) => typeof each[hook] === "function");
      if (!base) return undefined;
      const result: unknown = await Promise.resolve().then(() => base[hook]!(systemContext(base, platform))).catch((error) => {
        throw new Error(`the ${hook} of the system ${base.name} failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
      });
      return { base, result };
    };
    const filesOf = async (hook: "webFiles" | "dtcgFiles"): Promise<OutputFile[]> => {
      const got = await run(hook);
      if (!got) return [];
      const where = `the ${hook} of the system ${got.base.name}`;
      if (!Array.isArray(got.result) || !got.result.every((file) => isTable(file) && typeof file.path === "string" && (typeof file.content === "string" || file.content instanceof Uint8Array))) throw new Error(`${where} must return a list of { path, content }: path is a string, and content is a string or bytes`);
      for (const { path } of got.result as OutputFile[]) {
        // An absolute path names no place in the output's folder, wherever it lies: refused before it is normalised,
        // since relative() would strip the root of one inside the working folder.
        const at = isAbsolute(path) ? path : relative(".", normalize(path));
        if (isAbsolute(path) || at === "" || /[\\/]$/.test(path) || leaves(at)) throw new Error(`${where} gives the path ${JSON.stringify(path)}, which is not inside the output's folder; give a path from it, such as "md-sys.css"`);
        // A `..` that stays inside is still gone once the output joins the path to its folder, so it is refused as the hook gave it.
        if (climbs(path)) throw new Error(`${where} gives the path ${JSON.stringify(path)}, which holds ".."; give the path without it`);
      }
      return got.result as OutputFile[];
    };
    return {
      system: state.follows,
      webLayer: async () => {
        // Tartan, last in `chained`, always has one.
        const got = (await run("webLayer"))!;
        if (typeof got.result !== "string") throw new Error(`the webLayer of the system ${got.base.name} must return the stylesheet's text, not ${JSON.stringify(got.result)}`);
        return got.result;
      },
      webFiles: () => filesOf("webFiles"),
      dtcgFiles: () => filesOf("dtcgFiles"),
    };
  };
  return { theme, inputs, permutations, systems, parts, files, contextFor, systemContext, contrast, states, platformOf };
};

const notOn = (platform: Platform) => `${platform} is not on here: no output runs on it and ${CONFIG} does not name it, or ${CONFIG} switches it off`;

// A platform's blend read (a bad one fails, naming the platform), applied to the family of the system it follows, and
// the result held to the theme's contrast rules, which the build refuses to break. A blend that takes no part from
// the system is the family itself.
const blendPlatform = (
  platform: Platform, { follows, blend }: { follows: string; blend: string }, family: { permutations: Permutation[]; language: Permutation[]; system?: string },
  problems: (blended: Permutation[], system: string | undefined) => { message: string; mode?: string }[],
): PlatformBlend => {
  const where = `${CONFIG}: platforms.${platform}`;
  const parts = readBlend(blend, follows, where);
  if (!Object.values(parts).some(Boolean)) return { follows, blend, parts, permutations: family.permutations, changes: [] };
  const { permutations, changes } = applyBlend(family.permutations, family.language, parts);
  const broken = problems(permutations, family.system);
  if (broken.length) {
    throw new Error(`${where}: the blend ${JSON.stringify(blend)} does not hold:\n${broken.map((each) => `${each.message} (mode ${each.mode})`).join("\n")}\nSet the part that breaks to theme, or set the theme's colours to read on ${follows}'s.`);
  }
  return { follows, blend, parts, permutations, changes };
};

const run = async (project: Project, say: Say, prepared?: Prepared) => {
  const { theme, inputs, permutations, parts, files, contrast, contextFor, states, platformOf } = await machine(project, say, prepared);
  // Every platform's blend is read, so a bad one fails the build even where no output runs on the platform.
  for (const platform of Object.keys(states) as Platform[]) platformOf(platform);
  const outputs: OutputFile[] = [];
  // The output that wrote each file, for the receipt.
  const owners = new Map<OutputFile, string>();
  // Each path an output writes, checked once every output has run, so a file any of them read counts as an input:
  // inside the root, not an input or the receipt, and written by one output only. Nothing is written before then.
  const writers = new Map<string, { name: string; path: string; real: string }>();
  // Where each path an output writes really is, checked above: the build writes there and nowhere else.
  const destinations = new Map<string, string>();
  const realRoot = await realpath(project.root);
  for (const output of parts) {
    const own = await files(output);
    for (const { path, content } of own) {
      if (typeof content !== "string" && !(content instanceof Uint8Array)) throw new Error(`output ${output.name} writes ${path} with content that is neither text nor bytes`);
      const at = relative(project.root, resolve(project.root, path));
      if (at === "" || leaves(at)) throw new Error(`output ${output.name} writes ${path}, which is outside the project`);
      if (climbs(path)) throw new Error(`output ${output.name} writes ${path}, which holds ".."; give the path without it`);
      // A link on the way (a folder, or the file itself) that leads out would write outside the project; a pipe or a folder would hold or fail the write.
      // The write goes to the real destination checked here.
      const real = await realInside(realRoot, resolve(project.root, path), `output ${output.name} writes ${path}`);
      const there = await stat(real).catch(() => undefined);
      if (there && !there.isFile()) throw new Error(`output ${output.name} writes ${path}, which is not a regular file`);
      if (writers.has(at)) throw new Error(`outputs ${writers.get(at)!.name} and ${output.name} both write ${at}`);
      const twin = [...writers.values()].find((each) => each.real === relative(realRoot, real));
      if (twin) throw new Error(`outputs ${twin.name} and ${output.name} both write ${relative(realRoot, real)}, as ${twin.path} and ${path}`);
      writers.set(at, { name: output.name, path, real: relative(realRoot, real) });
      destinations.set(path, real);
    }
    for (const file of stamp(own, { name: theme.name, version: theme.version }, output.name)) { outputs.push(file); owners.set(file, output.name); }
  }
  // Each input and the receipt, by its name and by where it really is: a link inside the project that leads onto one
  // would have the write replace it. The real path is taken of the path the reader opened, `resolve(root, path)`.
  const protectedFiles = await Promise.all([...inputs, RECEIPT].map(async (path) => ({
    named: relative(project.root, resolve(project.root, path)), real: relative(realRoot, await realDestination(resolve(project.root, path))), receipt: path === RECEIPT,
  })));
  for (const [at, { name, path, real }] of writers) {
    const named = protectedFiles.find((each) => each.named === at);
    if (named) throw new Error(`output ${name} writes ${path}, which is ${named.receipt ? "the receipt" : "an input of the build"}`);
    const reached = protectedFiles.find((each) => each.real === real);
    if (reached) throw new Error(`output ${name} writes ${path}, which leads to ${reached.receipt ? "the receipt" : "an input of the build"}`);
  }
  for (const each of contrast) say.log(exceptionLine(each));
  const lowered = theme.lowered ?? [];
  for (const { fg, bg, min, from, kit, why } of lowered) say.log(`contrast pair lowered: ${fg} on ${bg} may read ${min}:1, below the ${from}:1 the kit ${kit} requires. Why: ${why}`);
  return { inputs, outputs, owners, destinations, writers: parts.map((output) => output.name), permutations, contrast, lowered, contextFor, modes: theme.modes as ThemeMode[], written: new Set(writers.keys()) };
};

// One [contrast] exception as the build and the check print it: never silent.
const exceptionLine = ({ name, fg, bg, floor, min, reads, mode, platform, why }: ContrastRead) =>
  `contrast exception ${name}: ${fg} on ${bg} may read ${min}:1, below its ${floor}:1 floor; it reads ${reads}:1 at worst (the mode ${mode}${platform ? ` of the system ${platform}` : ""}). Why: ${why}`;

// A design system's own part: a base marked `system`, or Tartan.
const isSystemPart = (holder: Holder) => "kind" in holder && holder.kind === "base" && isDesignSystem(holder);

export const build = async (project: Project) => {
  const { inputs, outputs, owners, destinations, writers, contrast, lowered, contextFor, modes, written } = await run(project, LOUD);
  // A design system's own checks hold the build as they hold the check: one that finds a problem stops it before it
  // writes anything. Every other addon check is breacan check's alone.
  const held = await addonProblems(project, contextFor, modes, written, isSystemPart);
  for (const line of held.approved) console.log(line);
  if (held.problems.length) throw new Unheld(held.problems.map((each) => each.message).join("\n"), held.problems);
  // A file the last build wrote and this one does not, such as the Web output's stylesheet once the config drops breacan/web,
  // goes, so no stale output passes the check; one edited by hand stops the build before it writes anything.
  const stale = await staleOutputs(await readReceipt().catch(() => undefined), outputs.map((output) => output.path), new Set(destinations.values()));
  const edited = stale.filter((each) => each.edited).map((each) => each.path);
  if (edited.length) throw new Error(`the last build wrote ${edited.join(", ")}, which this build no longer writes, and ${edited.length === 1 ? "it was" : "they were"} edited since; move or delete ${edited.length === 1 ? "it" : "them"}, then build`);
  // The mark tells a reader that the tree may be half written, and stays if the build stops partway.
  await markBuilding();
  for (const { path, content } of outputs) {
    const destination = destinations.get(path)!;
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, content);
  }
  for (const { path, real } of stale) {
    await unlink(real);
    console.log(`removed ${path}, which the build no longer writes`);
  }
  await save(await receipt({ engine: pkg.version, inputs, outputs, header: (output: OutputFile) => typeof output.content === "string" && wantsHeader(output.path), owner: (output: OutputFile) => owners.get(output), writers, contrast, lowered }));
  return outputs;
};

// A build that marked the receipt has the tree half written, so what differs is not a hand edit.
const marked = (receipt: { building?: boolean } | undefined) => { if (receipt?.building === true) throw new Stale([{ file: RECEIPT, message: BUILDING }]); };

// `known`: the bytes a snapshot read of theme.toml and its kits, hashed as read so its problems hold the tree to the
// very theme its other parts came from. Any other check reads every input from disk.
export const check = async (project: Project, say: Say = LOUD, again = true, prepared?: Prepared, known?: ThemeReads): Promise<void> => {
  // Before the outputs run: no writer is asked to answer for a tree a build is rewriting.
  marked(await readReceipt().catch(() => undefined));
  const { inputs, outputs, contextFor, modes, written } = await run(project, say, prepared);
  // The addons' checks run on the theme the outputs were written from; their problems join the receipt's, so the list is whole.
  const found = await addonProblems(project, contextFor, modes, written);
  for (const line of found.approved) say.log(line);
  const failed = (stale?: Stale) => {
    if (!found.problems.length) { if (stale) throw stale; return; }
    throw new Unheld([...found.problems.map((each) => each.message), ...(stale ? [stale.message] : [])].join("\n"), [...found.problems, ...(stale ? receiptProblems(stale) : [])]);
  };
  const held = await readReceipt();
  if (held === undefined) return failed(new Stale([{ file: RECEIPT, message: `${RECEIPT} is missing; run breacan build to make it, then commit it` }]));
  marked(held);
  try {
    await checkReceipt(held, inputs.filter((path) => existsSync(path)), outputs.map((output) => output.path), known);
  } catch (error) {
    // A build that began, or finished, while the tree was hashed: the receipt is not the one read, so the difference is
    // not a hand edit. Read it again, once, and say a build is running if it is.
    const after = await readReceipt().catch(() => undefined);
    marked(after);
    // Again from the same read: a caller that gave one gets problems of that theme, not of a newer one.
    if (again && JSON.stringify(after) !== JSON.stringify(held)) return check(project, say, false, prepared, known);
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
  const parts = running(project);
  const summary = (output: OutputPart) => ({
    name: output.name,
    addon: project.addons.find((addon) => addon.parts.includes(output))!.name,
    ...(output.system && { system: output.system }),
    ...(output.platforms && { platforms: output.platforms }),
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
    const real = await realDestination(resolve(project.root, path)).catch(() => undefined);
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

// The kits a theme starts from, each by its theme.toml and its name: nearest first, or, given `theme.layers`, as they lie.
const kitsOf = (theme: Theme, files = theme.kits) => (files ?? []).map((file) => ({ file, name: theme.kitNames![file]! }));

// theme.toml as the build reads it, with its layers and chains, from a read of it: it runs no base.
const themeOf = (project: Project, theme: Theme): ThemeRead => {
  const bases = partsOf(project, "base");
  const names = (chained: BasePart[]) => chained.map((base) => base.name).reverse();
  const systemBases = Object.fromEntries(platformsFor(theme, bases, neededSystems(project, theme).needed).map((system) => [system, names(chainFor(theme.base, bases, system))]));
  const kits = kitsOf(theme);
  const exceptions = Object.values(theme.contrast ?? {}).map(({ name, fg, bg, min }) => ({ name, fg, bg, min }));
  return { file: theme.file, ...(theme.named && { name: theme.name }), foundation: foundationOf(theme, bases), kits, layers: kitsOf(theme, theme.layers ?? []), bases: names(chain(theme.base, bases)), systemBases, statesModes: theme.modes !== undefined, exceptions, assets: assetEntries(theme.assets, theme.modes) };
};

// A step that failed, kept as the error that stopped it, so each view of one run can say why it has none.
type Got<T> = T | { error: unknown };
const got = <T>(work: () => T | Promise<T>): Promise<Got<T>> => Promise.resolve().then(work).catch((error: unknown) => ({ error }));
const failed = <T>(each: Got<T>): each is { error: unknown } => typeof each === "object" && each !== null && "error" in each;
const reason = (error: unknown) => (error instanceof Error ? error.message : String(error));

// One read of theme.toml and its kits, with the inputs run on it and the check's problems: what both `report()` and
// `snapshot()` start from, so a live input cannot give either two themes. theme.toml's text is read first, so a theme
// that does not parse still has it; the theme is read from those same bytes. `say` tells the inputs' and the bases' lines.
// `hashRead`: the check hashes those bytes too, for a snapshot; otherwise it reads the tree, as `check()` does.
const runOf = async (project: Project, say: Say, hashRead = false) => {
  const reads: ThemeReads = new Map();
  const text = await got(() => themeText(project.root, themeFile(project), reads));
  const read = failed(text) ? text : await got(() => readOf(project, reads));
  const prepared = failed(read) ? read : await got(() => prepare(project, say, reads, read));
  const problems = failed(prepared) ? problemsOf(prepared.error) : await check(project, QUIET, true, prepared, hashRead ? reads : undefined).then(() => [], problemsOf);
  const theme = failed(read) ? read : await got(() => themeOf(project, read));
  return { text, prepared, problems, theme };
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
  return { ok: !problems.length, problems: fixed, ...(theme && { theme: { ...(theme.name !== undefined && { name: theme.name }), foundation: theme.foundation, kits: theme.kits, ...(sources && { sources }) }, platforms: statesOf(project, theme.foundation) }) };
};

// `snapshot()`: theme.toml's text and tables, the theme, its resolutions, the problems and the report, all from one
// read of theme.toml and its kits. It tells the inputs' and the bases' lines once, as a build does; the check's and the
// fixes' own runs tell none.
const snapshotOf = async (project: Project): Promise<Snapshot> => {
  const run = await runOf(project, LOUD, true);
  const { text, prepared, problems, theme } = run;
  const parsed = failed(text) ? text : await got(() => ({ tables: Bun.TOML.parse(text) as Record<string, unknown> }));
  const resolved = failed(prepared) ? prepared : await got(async () => {
    const { permutations, platforms, mappings } = await prepared.resolved();
    return { permutations, systems: Object.fromEntries(Object.entries(platforms).map(([name, { permutations, language }]) => [name, { permutations, language }])), mappings };
  });
  // Each platform's drawer, as drawer() picks it, from the states this read gives: studio needs no second read for it.
  const report = await got(async () => {
    const { platforms, ...rest } = await reportOf(project, run);
    if (!platforms) return rest;
    const drawn = (platform: Platform, state: PlatformState): PlatformDrawn => {
      try { return { ...state, drawer: drawerOf(project.addons, platform, state.follows) }; }
      catch (error) { return { ...state, undrawn: reason(error) }; }
    };
    return { ...rest, platforms: Object.fromEntries(Object.entries(platforms).map(([platform, state]) => [platform, drawn(platform as Platform, state)])) };
  });
  const said = <T>(each: Got<T>): T | Unread => (failed(each) ? { error: reason(each.error) } : each);
  return { file: themeFile(project), text: said(text), parsed: said(parsed), theme: said(theme), resolved: said(resolved), problems: problems.map(({ fix: _fix, ...problem }) => problem), report: said(report) };
};

// Each problem with its fix only where the fix holds: set where the theme keeps the value (a palette entry the value
// names), it resolves the theme again, in every mode and family, and the problem is gone and no other is new. Each
// distinct fix resolves once.
const withFixes = async (project: Project, prepared: Prepared, problems: Problem[]): Promise<Problem[]> => {
  const before = new Set(problems.map((problem) => problem.id));
  const after = new Map<string, Promise<Set<string> | undefined>>();
  const idsWith = (key: string, value: string) => {
    if (!after.has(`${key}=${value}`)) {
      const work = resolveAll(withValue(prepared.theme, key, value), partsOf(project, "base"), prepared.quietTokensOf, prepared.optionsOf, prepared.inputsLoaded, ...need(project, prepared.theme))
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
export const commandContext = (loaded: Project, part: Holder, args: string[]): CommandContext<Record<string, any>> => {
  // `reload()` replaces it, so every call after it runs against the config as it stands now.
  let project = loaded;
  let loads = 0;
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(work: () => Promise<T>): Promise<T> => {
    const next = queue.then(work, work);
    queue = next.catch(() => undefined);
    return next;
  };
  let extraAddons: string[] = [];
  return {
    root: project.root,
    args,
    options: project.optionsFor(part),
    reload: (options) => serial(async () => {
      const nextAddons = options?.addons ?? extraAddons;
      project = await loadProject(project.root, ++loads, nextAddons);
      extraAddons = nextAddons;
    }),
    build: () => serial(() => build(project)),
    check: () => serial(() => check(project)),
    // A fix is checked by a full resolve, which report() runs; problems() gives none.
    problems: () => serial(() => check(project, QUIET).then(() => [], (error) => problemsOf(error).map(({ fix: _fix, ...problem }) => problem))),
    tokens: async () => (await resolveTheme(project)).permutations,
    report: () => serial(async () => reportOf(project, await runOf(project, QUIET))),
    theme: async () => themeOf(project, await readOf(project)),
    systems: async () => Object.fromEntries(Object.entries((await resolveTheme(project, QUIET)).systems).map(([name, { permutations, language }]) => [name, { permutations, language }])),
    platforms: async () => statesOf(project, foundationOf(await readOf(project), partsOf(project, "base"))),
    drawer: async (platform) => {
      const state = statesOf(project, foundationOf(await readOf(project), partsOf(project, "base")))[platform];
      if (!state) throw new Error(notOn(platform));
      return drawerOf(project.addons, platform, state.follows);
    },
    mappings: async () => (await resolveTheme(project, QUIET)).mappings,
    snapshot: () => serial(() => snapshotOf(project)),
    outputs: () => serial(() => outputsOf(project)),
    parts: (kind) => partsOf(project, kind),
    renderers: () => rendererNames(project),
    rules: () => project.addons.flatMap((addon) => holders(addon).flatMap((holder) => holder.rules ?? [])),
    render: async (name, platform) => {
      // Only no platform at all means the default; any other value must be a platform.
      if (platform !== undefined && !(PLATFORMS as readonly unknown[]).includes(platform)) throw new Error(`render: ${JSON.stringify(platform)} is not a platform (platforms: ${PLATFORMS.join(", ")})`);
      const system = systemRenderers(project).find((base) => base.name === name);
      if (system) return renderSystem(project, system, platform);
      const { parts, contextFor, states, systems } = await machine(project);
      // Drawing a platform, an installed output draws even when its own platforms are off, as drawer() may pick it.
      const found = (platform !== undefined ? partsOf(project, "output") : parts).find((each) => each.name === name);
      // Web's renderer was the web output's, and is Tartan's now: the old name says which to write.
      if (name === "web" && typeof found?.render !== "function") throw new Error(`there is no renderer "web": Tartan draws Web now, so write render("${TARTAN}") (renderers: ${rendererNames(project).join(", ")})`);
      if (!found) throw new Error(`there is no renderer "${name}" (renderers: ${rendererNames(project).join(", ")})`);
      if (typeof found.render !== "function") throw new Error(`the output "${name}" has no renderer (renderers: ${rendererNames(project).join(", ")})`);
      if (platform !== undefined && !states[platform]) throw new Error(notOn(platform));
      if (platform !== undefined && !found.draws?.includes(platform)) throw new Error(`the renderer of the output "${name}" does not draw ${platform} (it draws: ${found.draws?.join(", ") || "no platform"})`);
      // The build resolves a system only for an output that runs or a platform that follows it.
      if (found.system !== undefined && !systems[found.system]) throw new Error(`the renderer of the output "${name}" cannot draw ${platform}: it needs the ${found.system} system, which nothing here resolves, since none of its own platforms (${found.platforms?.join(", ") || "none"}) is on and no platform follows ${found.system}`);
      return checked(`the renderer of the output "${name}"`, await found.render(contextFor(found, platform ?? found.draws?.find((each) => states[each]))));
    },
    actions: () => project.addons.flatMap((addon) => holders(addon).flatMap((each) => (each.actions ?? []).map(({ name, summary }) => ({ name, summary, addon: addon.name, ...(addon.own && { own: true as const }) })))),
    act: async (name, confirm) => {
      const all = project.addons.flatMap((addon) => holders(addon).flatMap((each) => (each.actions ?? []).map((action) => ({ action, part: each }))));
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

// The outputs that have a panel or a screen, then each one an own addon lists itself, each with its title; `own` marks
// a project's own addon's, and a screen's entry carries the viewport it names.
const entries = (project: Project, field: "panel" | "screen"): PanelEntry[] => {
  const entry = (name: string, page: { title: string; viewport?: Viewport }, addon: string, own: boolean | undefined): PanelEntry =>
    ({ name, title: page.title, addon, ...(own && { own: true as const }), ...(page.viewport !== undefined && { viewport: page.viewport }) });
  return [
    ...project.addons.flatMap((addon) => addon.parts.flatMap((part) => (part.kind === "output" && part[field] !== undefined ? [entry(part.name, part[field], addon.name, addon.own)] : []))),
    ...project.addons.flatMap((addon) => (addon[`${field}s`] ?? []).map((each) => entry(each.name, each, addon.name, true))),
  ];
};

// One draw of a panel or screen, an output's or one an own addon lists itself, in the mode named, from the project as
// `build` would give it.
const draw = async (project: Project, field: "panel" | "screen", name: string, mode: string | undefined) => (await drawRead(project, field, name, mode)).page;

/**
 * One draw of a panel or screen, as `CommandContext.panel` and `screen` give it, with every project file the draw
 * read, from the project root: theme.toml, its kits and the config, each file a part read to resolve the theme, and
 * each the page asked for through `read()`, one that was not there included. Studio redraws a page when one of them
 * changes.
 */
export const drawRead = async (project: Project, field: "panel" | "screen", name: string, mode: string | undefined): Promise<{ page: ScreenPage; reads: string[] }> => {
  const { parts, contextFor, theme, inputs } = await machine(project);
  const asked: string[] = [];
  const listed = project.addons.flatMap((addon) => (addon[`${field}s`] ?? []).map((page) => ({ page, addon })));
  const ownEntry = listed.find((each) => each.page.name === name);
  const found = ownEntry ? undefined : parts.find((each) => each.name === name);
  if (!ownEntry && !found) throw new Error(`there is no ${field} "${name}" (${field}s: ${entries(project, field).map((each) => each.name).join(", ") || "none"})`);
  const own = ownEntry?.page ?? found![field];
  if (own === undefined) throw new Error(`the output "${name}" has no ${field} (${field}s: ${entries(project, field).map((each) => each.name).join(", ") || "none"})`);
  const where = ownEntry ? `the ${field} "${name}" of ${ownEntry.addon.name}` : `the ${field} of the output "${name}"`;
  const drawn = mode === undefined ? theme.modes[0]! : theme.modes.find((each) => each.name === mode);
  if (!drawn) throw new Error(`${where} was asked for the mode "${mode}", which the theme lacks (modes: ${theme.modes.map((each) => each.name).join(", ")})`);
  // A page calls its own writer code; output() would make it wait on itself.
  const base = contextFor(ownEntry?.addon ?? found!);
  const readBytes = async (path: string) => {
    asked.push(path);
    return new Uint8Array(await readFile(resolve(project.root, path)));
  };
  const context = { ...base, mode: drawn, read: (path: string) => { asked.push(path); return base.read(path); }, readBytes, output: (asked: string, when?: { ifPresent?: boolean }) => asked === name && found ? Promise.reject(new Error(`a ${field} cannot ask for its own output ("${name}"): call its writer code directly`)) : base.output(asked, when) };
  const page: ScreenPage = await Promise.resolve().then(() => own.page(context)).catch((error) => {
    throw new Error(`${where} failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  });
  checkPage(where, field === "screen" ? "{ html, files?, anatomy? }" : "{ html, files? }", page);
  if (field === "screen" && page.anatomy !== undefined) checkScreenAnatomy(where, page.anatomy, page.html);
  return { page, reads: [...new Set([...inputs, ...asked])] };
};

// A system's renderer's page, drawing `platform`, which must be on and in its draws; with none, the first it draws that is on.
// The system's own family is resolved for it, as one a platform follows is, whether or not the build needs it.
const renderSystem = async (project: Project, base: BasePart, platform: Platform | undefined): Promise<RenderedPage> => {
  const { states, systemContext } = await machine(project, LOUD, undefined, base.system ? [{ by: `the renderer ${base.name}`, system: base.name }] : []);
  const where = `the renderer of the system "${base.name}"`;
  if (platform !== undefined && !states[platform]) throw new Error(notOn(platform));
  if (platform !== undefined && !base.draws!.includes(platform)) throw new Error(`${where} does not draw ${platform} (it draws: ${base.draws!.join(", ")})`);
  const drawn = platform ?? base.draws!.find((each) => states[each]);
  if (drawn === undefined) throw new Error(`${where} draws ${base.draws!.join(", ")}, and none of them is on here`);
  const page = await Promise.resolve().then(() => base.render!(systemContext(base, drawn))).catch((error) => {
    throw new Error(`${where} failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  });
  return checked(where, page);
};

// A renderer's page held to the contract: a page, an anatomy table for every part, and every component's instance marked.
const checked = (where: string, page: RenderedPage): RenderedPage => {
  checkPage(where, "{ html, files?, anatomy }", page);
  checkAnatomy(where, page.anatomy);
  checkMarks(where, page.html);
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
const checkAnatomy = (where: string, anatomy: unknown) => {
  if (!isTable(anatomy)) throw new Error(`${where} returns no anatomy table: give { anatomy } a selector for every part of every component (docs/addons.md#renderers)`);
  for (const [component, { parts }] of Object.entries(SPEC.components)) {
    for (const part of Object.keys(parts)) checkSelectors(where, anatomy, component, part);
  }
};
// One part's selectors in an anatomy table: at least one, each { selector, pseudo? }.
const checkSelectors = (where: string, anatomy: Record<string, unknown>, component: string, part: string) => {
  const own = anatomy[component];
  const selectors = isTable(own) ? own[part] : undefined;
  const isSelector = (each: unknown) => isTable(each) && typeof each.selector === "string" && each.selector !== "" && !each.selector.includes("::") && (each.pseudo === undefined || (typeof each.pseudo === "string" && each.pseudo.startsWith("::")));
  if (!Array.isArray(selectors) || !selectors.length) throw new Error(`${where} gives no selector for ${component}'s ${part} in its anatomy table`);
  if (!selectors.every(isSelector)) throw new Error(`${where} gives ${component}'s ${part} a selector that is not { selector, pseudo? }: selector finds the element, and pseudo carries the "::" part`);
};

// A screen's anatomy table, when it gives one, by a renderer's rules for each component it names: a spec component,
// each part a spec part with its selectors, and an instance of it marked in the page. It need not name every component.
const checkScreenAnatomy = (where: string, anatomy: unknown, html: string) => {
  if (!isTable(anatomy)) throw new Error(`${where} returns an anatomy that is not a table: give each component it marks, by name, its parts, each with its selectors (docs/addons.md#screens)`);
  const known = Object.keys(SPEC.components);
  for (const [component, parts] of Object.entries(anatomy)) {
    const spec = SPEC.components[component];
    if (!spec) throw new Error(`${where} names "${component}" in its anatomy table, which is no component (components: ${known.join(", ")})`);
    if (!isTable(parts) || !Object.keys(parts).length) throw new Error(`${where} gives ${component} no parts in its anatomy table: give each part it draws its selectors`);
    for (const part of Object.keys(parts)) {
      if (!Object.hasOwn(spec.parts, part)) throw new Error(`${where} names "${part}" of ${component} in its anatomy table, which is no part of it (parts: ${Object.keys(spec.parts).join(", ")})`);
      checkSelectors(where, anatomy, component, part);
    }
  }
  const marked = marksIn(where, html);
  const unmarked = Object.keys(anatomy).filter((component) => !marked.has(component));
  if (unmarked.length) throw new Error(`${where} names ${unmarked.join(", ")} in its anatomy table but marks no instance of ${unmarked.length > 1 ? "them" : "it"} with data-component, data-variant and data-state (docs/addons.md#screens)`);
};

// Every component of the spec has an instance in the page with the contract's marks, and no instance lacks one.
const checkMarks = (where: string, html: string) => {
  const marked = marksIn(where, html);
  const missing = Object.keys(SPEC.components).filter((component) => !marked.has(component));
  if (missing.length) throw new Error(`${where} marks no instance of ${missing.join(", ")} with data-variant and data-state (docs/addons.md#renderers)`);
};
// The components a page marks an instance of. A section carries data-component alone; an instance carries data-variant
// and data-state beside it, and one with only one of them fails.
const marksIn = (where: string, html: string) => {
  const marked = new Set<string>();
  for (const [tag] of html.matchAll(/<[a-z][^>]*\sdata-component="[^"]*"[^>]*>/gi)) {
    const attribute = (name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];
    const [component, variant, state] = ["data-component", "data-variant", "data-state"].map(attribute);
    if (variant === undefined && state === undefined) continue;
    if (variant === undefined || state === undefined) throw new Error(`${where} marks an instance of ${component} with no ${variant === undefined ? "data-variant" : "data-state"}`);
    marked.add(component!);
  }
  return marked;
};
