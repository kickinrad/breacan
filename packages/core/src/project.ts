// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Finds and loads a project. The root is the nearest folder, from the cwd up, that holds breacan.config.ts or
// theme.toml. With no config file the project runs the core's built-ins with their defaults.
import { existsSync } from "node:fs";
import { copyFile, rm } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { CONTRACT, type Addon, type Config, type OptionSpec, type Part } from "./addon.ts";
import { builtins } from "./builtins.ts";
import { THEME } from "./theme.ts";
import { CONFIG } from "./wire.ts";

export { CONFIG };
const CONFIG_KEYS = ["addons", "paths", "options"];
const PATH_KEYS = ["theme", "version"];
const KINDS = ["input", "base", "output", "command"];
// The core's verbs, and the one addon each may come from.
const RESERVED: Record<string, string> = { init: builtins.name, add: builtins.name, build: builtins.name, check: builtins.name, lint: builtins.name, studio: "@breacan/studio" };

/** A loaded project. Internal: commands get a narrower context. */
export interface Project {
  root: string;
  /** The config file's path from the root, when there is one. */
  configFile?: string;
  config: Config;
  addons: Addon[];
  /** The options a part runs with: its addon's block, checked against the addon's schemas, over their defaults.
   * Typed loosely here, since the load has checked each value against the part's schema. */
  optionsFor(part: Part): Record<string, any>;
}

export const isTable = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

/** No project here or above: the one failure that `--help` may answer without one. */
export class NoProject extends Error {}

export const findRoot = (from: string): string => {
  for (let dir = resolve(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, CONFIG)) || existsSync(join(dir, THEME))) return dir;
    if (dirname(dir) === dir) throw new NoProject(`no ${THEME} or ${CONFIG} here or in any folder above ${resolve(from)}; run breacan init to start one`);
  }
};

const checkConfig = (config: unknown): Config => {
  if (!isTable(config)) throw new Error(`${CONFIG} must export default defineConfig({ ... })`);
  for (const key of Object.keys(config)) if (!CONFIG_KEYS.includes(key)) throw new Error(`${CONFIG}: unknown key "${key}" (expected ${CONFIG_KEYS.join(", ")})`);
  if (config.addons !== undefined && !Array.isArray(config.addons)) throw new Error(`${CONFIG}: addons must be a list`);
  for (const [at, addon] of (config.addons ?? []).entries()) {
    if (!isTable(addon) || typeof addon.name !== "string" || !Array.isArray(addon.parts)) throw new Error(`${CONFIG}: addons[${at}] is not an addon ({ name, parts })`);
  }
  if (config.paths !== undefined) {
    if (!isTable(config.paths)) throw new Error(`${CONFIG}: paths must be an object`);
    for (const key of Object.keys(config.paths)) if (!PATH_KEYS.includes(key)) throw new Error(`${CONFIG}: unknown path "${key}" (expected ${PATH_KEYS.join(", ")})`);
  }
  if (config.options !== undefined && (!isTable(config.options) || !Object.values(config.options).every(isTable))) throw new Error(`${CONFIG}: options must map addon names to objects`);
  return config as Config;
};

// Each addon reads this contract, each part is of a known kind with a name no other part has, and only the
// addon that owns a core verb provides it.
const checkAddons = (addons: Addon[]) => {
  // Each part name, the addon that has it, and the kinds it has there: one addon may give a base and an output one name.
  const owners = new Map<string, { addon: string; kinds: Set<string> }>();
  const names = new Set<string>();
  for (const addon of addons) {
    if (names.has(addon.name)) throw new Error(`the addon ${addon.name} is listed twice`);
    names.add(addon.name);
    const contract = addon.contract ?? CONTRACT;
    if (contract !== CONTRACT) throw new Error(`${addon.name} is written for addon contract ${contract}; this core reads contract ${CONTRACT}`);
    for (const part of addon.parts) {
      if (!KINDS.includes(part?.kind)) throw new Error(`${addon.name}: a part has kind "${part?.kind}"; the kinds are ${KINDS.join(", ")}`);
      if (typeof part.name !== "string" || part.name.includes(".")) throw new Error(`${addon.name}: a part's name cannot hold a "." (${JSON.stringify(part.name)}), since a set made for it is named \`<part>.<mode>\``);
      if (part.kind === "output" && part.panel !== undefined && (typeof part.panel?.title !== "string" || part.panel.title === "" || typeof part.panel.page !== "function")) throw new Error(`${addon.name}: the panel of the output "${part.name}" must be { title, page }: title names its entry in studio, and page(context) draws it`);
      const held = owners.get(part.name);
      if (held && held.addon !== addon.name) throw new Error(`${addon.name} and ${held.addon} both provide a part named "${part.name}"`);
      if (held?.kinds.has(part.kind)) throw new Error(`${addon.name} has two ${part.kind} parts named "${part.name}"`);
      if (held) held.kinds.add(part.kind); else owners.set(part.name, { addon: addon.name, kinds: new Set([part.kind]) });
      if (part.kind === "command" && Object.hasOwn(RESERVED, part.name) && RESERVED[part.name] !== addon.name) throw new Error(`${addon.name}: "${part.name}" is a core verb, which only ${RESERVED[part.name]} provides`);
    }
  }
};

// The addon's options: its block in the config over the defaults of every part's schema. A value of the wrong type,
// or a required option left unset, fails naming the addon and the option.
const optionsOf = (addon: Addon, given: Record<string, unknown> = {}) => {
  const schema: Record<string, OptionSpec> = {};
  for (const part of addon.parts) {
    for (const [key, spec] of Object.entries<OptionSpec>(part.options ?? {})) {
      if (schema[key] && schema[key].type !== spec.type) throw new Error(`${addon.name}: option "${key}" is a ${schema[key].type} in one part and a ${spec.type} in another`);
      schema[key] = spec;
    }
  }
  const known = Object.keys(schema);
  for (const key of Object.keys(given)) {
    if (!Object.hasOwn(schema, key)) throw new Error(`${addon.name}: unknown option "${key}"; ${known.length ? `the known options are ${known.join(", ")}` : "this addon takes no options"}`);
  }
  const options: Record<string, unknown> = { ...given };
  for (const [key, spec] of Object.entries(schema)) {
    if (options[key] === undefined && spec.default !== undefined) options[key] = spec.default;
    if (options[key] === undefined) {
      if (spec.required) throw new Error(`${addon.name}: option "${key}" is required (${spec.description})`);
    } else if (typeof options[key] !== spec.type) throw new Error(`${addon.name}: option "${key}" must be a ${spec.type}, not ${JSON.stringify(options[key])}`);
  }
  return options;
};

/**
 * The project at `cwd`, from its config. `version` reads the config again in a process that already loaded it, as a copy
 * under a new name. The addons the config imports are not read again.
 */
export const loadProject = async (cwd: string, version?: number): Promise<Project> => {
  const root = findRoot(cwd);
  const file = join(root, CONFIG);
  let config: Config = {};
  if (existsSync(file)) {
    let module;
    // A module is kept by its path, whatever follows it, so a config read again is a copy under a new name beside it, which
    // its relative imports resolve from as they do from the original. The copy goes once it is loaded.
    const copy = version === undefined ? undefined : join(dirname(file), `.breacan.config.${process.pid}.${version}.ts`);
    try {
      if (copy) await copyFile(file, copy);
      module = await import(pathToFileURL(copy ?? file).href);
    } catch (error) { throw new Error(`${CONFIG} did not load: ${(error as Error).message.replaceAll(basename(copy ?? file), CONFIG)}`, { cause: error }); }
    finally { if (copy) await rm(copy, { force: true }); }
    config = checkConfig(module.default);
  }
  const listed = [builtins, ...(config.addons ?? [])];
  checkAddons(listed);
  for (const name of Object.keys(config.options ?? {})) {
    if (!listed.some((addon) => addon.name === name)) throw new Error(`${CONFIG}: options names "${name}", which is not an addon here (addons: ${listed.map((addon) => addon.name).join(", ")})`);
  }
  const options = new Map(listed.map((addon) => [addon.name, optionsOf(addon, config.options?.[addon.name])]));
  // `breacan: { css: false }` leaves the css output out, so another output that asks for it fails naming it.
  const addons = options.get(builtins.name)!.css === false
    ? [{ ...builtins, parts: builtins.parts.filter((part) => !(part.kind === "output" && part.name === "css")) }, ...listed.slice(1)]
    : listed;
  const owner = new Map(addons.flatMap((addon) => addon.parts.map((part) => [part, addon.name] as const)));
  return { root, ...(existsSync(file) && { configFile: CONFIG }), config, addons, optionsFor: (part) => options.get(owner.get(part)!)! };
};

/** A folder that is not a project yet: the core's built-ins alone, for `breacan init`. */
export const emptyProject = (root: string): Project => {
  const options = optionsOf(builtins);
  return { root, config: {}, addons: [builtins], optionsFor: () => options };
};

/** The project's parts of one kind, in addon order. */
export const partsOf = <K extends Part["kind"]>(project: Pick<Project, "addons">, kind: K): Extract<Part, { kind: K }>[] =>
  project.addons.flatMap((addon) => addon.parts.filter((part): part is Extract<Part, { kind: K }> => part.kind === kind));
