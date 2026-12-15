// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan add <addon>`: installs the addon's package, wires it into breacan.config.ts and builds. A config the build
// refuses is put back as it was.
import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { Addon, OptionSpec, OutputPart } from "./addon.ts";
import index from "./addon-index.json" with { type: "json" };
import { inProject } from "./checks.ts";
import { ask, describeFlags, readFlags, type FlagSpec, UsageError } from "./cli.ts";
import { appearing, OWN_SYSTEM } from "./platforms.ts";
import { CONFIG, EditByHand, importsFrom, setPlatform, STARTER, wire } from "./wire.ts";

export const ADD_FLAGS = {
  option: { type: "string", multiple: true, value: "name=value", description: "Set an option of the addon in breacan.config.ts. Repeat it for each option." },
  systems: { type: "boolean", description: "For an output on several platforms: install each platform's own design system, such as Apple for iOS and Material for Android, so each platform follows it." },
  "no-systems": { type: "boolean", description: "For an output on several platforms: install no design system, so each platform follows the foundation." },
  yes: { type: "boolean", description: "Take yes for each question, as --systems does." },
} satisfies Record<string, FlagSpec>;
export const ADD_HELP = `usage: breacan add [<addon>] [options]

With no addon, lists the addons in the index: name, type and description.

<addon> is an official addon's short name, such as tailwind (the package @breacan/tailwind), a community addon's
package name, such as breacan-foo or @author/breacan-foo, or scheme, dtcg or web, which the core ships.

${describeFlags(ADD_FLAGS)}

Examples:
  breacan add tailwind
  breacan add
  breacan add react-native --systems
  breacan add claude --option path=plugins/acme`;

// The addons the core ships; no install needed.
const CORE = ["scheme", "dtcg", "web"];

/** The module an addon is imported from: the core's own, a community package as named, or `@breacan/<name>`. */
export const addonModule = (name: string) =>
  CORE.includes(name) ? `breacan/${name}` : CORE.map((each) => `breacan/${each}`).includes(name) || /^(@[^/]+\/|breacan-)/.test(name) ? name : `@breacan/${name}`;
export const installable = (from: string) => !from.startsWith("breacan/");

/** Installs packages as dev dependencies through bun, the project's package manager, and prints the files it wrote. */
export const install = (root: string, packages: string[], quiet = false) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", "add", "-d", ...packages], { cwd: root });
  if (exitCode !== 0) throw new Error(`bun add ${packages.join(" ")} failed:\n${stdout}${stderr}`.trimEnd());
  if (!quiet) for (const file of ["package.json", "bun.lock", "bun.lockb"]) if (existsSync(join(root, file))) console.log(`wrote ${file}`);
};

/**
 * Builds the project in a new process and returns its output, a line for each file written. A new process reads
 * breacan.config.ts as it now is, which this one cannot, since it has imported the config once already.
 */
export const buildFresh = (root: string) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync([process.execPath, process.argv[1], "build"], { cwd: root });
  if (exitCode !== 0) throw new Error(stderr.toString().replace(/^breacan: /, "").trim());
  return stdout.toString();
};

/** How long `buildFreshAsync` lets a build run, in seconds: `BREACAN_BUILD_TIMEOUT` when it is set, else two minutes. */
const buildTimeout = () => {
  const given = process.env.BREACAN_BUILD_TIMEOUT;
  if (given === undefined) return 120;
  const seconds = Number(given);
  if (given.trim() === "" || !Number.isFinite(seconds) || seconds <= 0) throw new Error(`BREACAN_BUILD_TIMEOUT is a number of seconds above zero, not ${JSON.stringify(given)}`);
  return seconds;
};

// The build leads its own process group, so one signal ends it and every helper it started, which would otherwise hold
// the output pipes open after the build is gone.
const killGroup = (pid: number) => { try { process.kill(-pid, "SIGKILL"); } catch (error) { if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error; } };

/**
 * `buildFresh` without blocking the caller: the same new process, awaited. Studio uses it, so a build never stops its
 * server. A build that runs past the timeout is killed and fails with a message that says so, so an addon that hangs
 * cannot hold studio's queue of edits.
 */
export const buildFreshAsync = async (root: string, seconds = buildTimeout()) => {
  const child = Bun.spawn([process.execPath, process.argv[1]!, "build"], { cwd: root, stdout: "pipe", stderr: "pipe", detached: true });
  let late = false;
  const timer = setTimeout(() => { late = true; killGroup(child.pid); }, seconds * 1000);
  try {
    const [stdout, stderr, exitCode] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
    if (late) throw new Error(`the build did not finish in ${seconds} seconds, so it was stopped; an addon may be stuck. Run breacan build to see where`);
    if (exitCode !== 0) throw new Error(stderr.replace(/^breacan: /, "").trim());
    return stdout;
  } finally { clearTimeout(timer); }
};

// The options the addon's parts take, by name.
const schemaOf = (addon: Addon) => Object.assign({}, ...addon.parts.map((part) => part.options ?? {})) as Record<string, OptionSpec>;

// An option's value as its schema types it. A boolean is true or false, and a number is a number.
const typed = (key: string, type: OptionSpec["type"] | undefined, value: string) => {
  if (type === "boolean") {
    if (value !== "true" && value !== "false") throw new UsageError(`add: the option "${key}" is true or false, not ${JSON.stringify(value)}`);
    return value === "true";
  }
  if (type === "number") {
    if (value.trim() === "" || Number.isNaN(Number(value))) throw new UsageError(`add: the option "${key}" is a number, not ${JSON.stringify(value)}`);
    return Number(value);
  }
  return value;
};

/** The index the core bundles (index/ in the repo, by scripts/addon-index.mjs), one line for each addon. No network. */
export const listIndex = () => {
  const width = (key: "name" | "type") => Math.max(...index.map((entry) => entry[key].length));
  return index.map((entry) => `${entry.name.padEnd(width("name"))}  ${entry.type.padEnd(width("type"))}  ${entry.description}`).join("\n");
};

/** The answer to add's one question: a flag's, --yes's, or the person's on the terminal (`asker`); with no terminal, yes. */
export const ownSystems = (platforms: string[], flags: { systems?: boolean; "no-systems"?: boolean; yes?: boolean }, asker = ask) => {
  if (flags.systems && flags["no-systems"]) throw new UsageError("add: give --systems or --no-systems, not both");
  if (flags.systems || flags["no-systems"]) return flags.systems === true;
  const answer = asker(`It runs on ${platforms.join(" and ")}. Use each platform's own design system, such as Apple's on iOS and Material's on Android? (yes or no)`, "yes", flags.yes ?? false);
  if (/^y(es)?$/i.test(answer)) return true;
  if (/^no?$/i.test(answer)) return false;
  throw new UsageError(`add: answer yes or no, not ${JSON.stringify(answer)}; or give --systems or --no-systems`);
};

// Whether iOS is already the config's to say: an output runs on it, or the config's platforms names it.
const iosNamedOrRun = async (root: string) => {
  if (!existsSync(join(root, CONFIG))) return false;
  const { loadProject, partsOf } = await import("./project.ts");
  const project = await loadProject(root);
  return Object.hasOwn(project.config.platforms ?? {}, "ios") || partsOf(project, "output").some((output) => output.platforms?.includes("ios"));
};

export const add = async (root: string, args: string[]) => {
  const { flags, positionals } = readFlags("add", args, ADD_FLAGS);
  if (positionals.length === 0 && !flags.option?.length) return console.log(listIndex());
  if (positionals.length !== 1) throw new UsageError("add: name one addon, such as `breacan add tailwind`");
  const from = addonModule(positionals[0]);
  await inProject(root, new Set(), "add: the config", CONFIG);
  if (installable(from)) install(root, [from]);

  let addon: Addon;
  try { addon = (await import(Bun.resolveSync(from, root))).default; }
  catch (error) { throw new Error(`add: ${from} did not load (${(error as Error).message})`, { cause: error }); }
  if (typeof addon?.name !== "string" || !Array.isArray(addon.parts)) throw new Error(`add: ${from} has no default export that is a breacan addon`);

  const schema = schemaOf(addon);
  const options: Record<string, unknown> = {};
  for (const given of flags.option ?? []) {
    const [key, ...rest] = given.split("=");
    if (!rest.length) throw new UsageError(`add: --option takes name=value, not "${given}"`);
    options[key] = typed(key, schema[key]?.type, rest.join("="));
  }
  for (const [key, spec] of Object.entries(schema)) {
    if (!spec.required || options[key] !== undefined) continue;
    const answer = ask(`${addon.name}: ${spec.description} (${key})`, "", false);
    if (!answer) throw new UsageError(`add: ${addon.name} needs the option "${key}" (${spec.description}); pass --option ${key}=<value>`);
    options[key] = typed(key, spec.type, answer);
  }

  // One question for an output on several platforms: whether each follows its own design system, installed here.
  const runsOn = appearing(addon.parts.filter((part): part is OutputPart => part.kind === "output"));
  // A system whose base the project already has, however it is wired, such as a kit's foundation, is not offered again.
  // project.ts loads the built-ins, which import this file, so it is loaded when add runs, not when add loads.
  const { loadProject, partsOf } = await import("./project.ts");
  const bases = runsOn.length > 1 && existsSync(join(root, CONFIG)) ? partsOf(await loadProject(root), "base").map((base) => base.name) : [];
  const offered = runsOn.length > 1 ? runsOn.flatMap((platform) => { const own = OWN_SYSTEM[platform]; return own && own.addon !== from && !bases.includes(own.base) ? [own.addon] : []; }) : [];
  const systems = offered.length && ownSystems(runsOn, flags) ? offered : [];
  if (systems.length) install(root, systems);

  // The addons this one reads the outputs of, such as the Web output for Tailwind, wired before it where the config
  // lacks them; wire() leaves one already imported as it is.
  const needs = (addon.needs ?? []).map(addonModule);
  const fetched = needs.filter(installable);
  if (fetched.length) install(root, fetched);

  const file = join(root, CONFIG);
  const before = existsSync(file) ? await readFile(file, "utf8") : undefined;
  const added: string[] = [];
  let code = needs.reduce((each, need) => {
    if (!importsFrom(each, need)) added.push(need);
    return wire(each, { from: need });
  }, before ?? STARTER);
  code = wire(code, { from, name: addon.name, options });
  code = systems.reduce((each, system) => wire(each, { from: system }), code);
  // Apple's design system draws only iOS, so where no output runs on iOS and the config does not name it, iOS is
  // switched on, or the newcomer would see no iOS at all. An entry the config already has stays as it is. Where the
  // config's platforms cannot be edited safely, the add still finishes, and prints the line to write.
  let byHand: string | undefined;
  if (from === OWN_SYSTEM.ios!.addon && !(await iosNamedOrRun(root))) {
    try { code = setPlatform(code, "ios", "theme"); } catch (error) {
      if (!(error instanceof EditByHand)) throw error;
      byHand = `${CONFIG}:${error.line}: iOS stays off: Apple's design system draws only iOS, no output here runs on it, and breacan edits platforms only where the config and its platforms are objects written in place with plain keys; to see iOS, write ios: "theme" in platforms`;
    }
  }
  await writeFile(file, code);
  let built: string;
  try { built = buildFresh(root); }
  catch (error) {
    if (before === undefined) await rm(file);
    else await writeFile(file, before);
    throw error;
  }
  console.log(`added ${[...added, from, ...systems].join(", ")} to ${CONFIG}`);
  process.stdout.write(built);
  if (byHand) console.log(byHand);
};
