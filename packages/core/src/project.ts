// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Finds and loads a project. The root is the nearest folder, from the cwd up, that holds breacan.config.ts or
// theme.toml. With no config file the project runs the core's built-ins with their defaults.
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { CONTRACT, OUTPUT_GROUPS, PLATFORMS, type Addon, type Config, type OptionSpec, type Part } from "./addon.ts";
import { builtins } from "./builtins.ts";
import { checkPlatforms, isDesignSystem } from "./platforms.ts";
import { THEME } from "./theme.ts";
import { CONFIG } from "./wire.ts";

export { CONFIG };
const CONFIG_KEYS = ["addons", "paths", "options", "platforms"];
const PATH_KEYS = ["theme", "version"];
const KINDS = ["input", "base", "output", "command"];
// The core's verbs, and the one addon each may come from.
const RESERVED: Record<string, string> = { init: builtins.name, add: builtins.name, build: builtins.name, check: builtins.name, review: builtins.name, action: builtins.name, lint: builtins.name, blend: builtins.name, studio: "@breacan/studio" };
// A check's or an action's name: it is a word of a problem's kind, or of the command line.
const WORD = /^[A-Za-z0-9][A-Za-z0-9-]*$/;

/** A loaded project. Internal: commands get a narrower context. */
export interface Project {
  root: string;
  /** The config file's path from the root, when there is one. */
  configFile?: string;
  config: Config;
  addons: Addon[];
  /** The options a part, or an own addon's own screens, panels, checks and actions, run with: the addon's block,
   * checked against the addon's schemas, over their defaults. Typed loosely here, since the load has checked each value
   * against the part's schema. */
  optionsFor(holder: Holder): Record<string, any>;
}

/** What carries checks, rules and actions: a part, or a project's own addon itself. */
export type Holder = Part | Addon;

/** Each holder of an addon, its parts in order and then the addon itself, whose own lists only an own addon may fill. */
export const holders = (addon: Addon): Holder[] => [...addon.parts, addon];

/** How a holder is named in an error: `the part "tartan"`, or `the addon my-app` for an own addon's own lists. */
const holderName = (holder: Holder) => ("kind" in holder ? `the part "${holder.name}"` : `the addon ${holder.name}`);

// The fields an addon carries itself only when it is a project's own.
const OWN_FIELDS = ["screens", "panels", "checks", "rules", "actions"] as const;

export const isTable = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

// The addons that are gone, each with what to write in its place, from the config's options. A config that lists one,
// or sets options under its name, fails with that message before anything else is read.
const AGENTS = [["claude", "Claude"], ["codex", "Codex"], ["agy", "AGY"]] as const;
const listOf = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : items[0]!);
export const RETIRED: Record<string, (options: Record<string, Record<string, unknown>>) => string> = {
  "@breacan/agent-plugin": (options) => {
    const given = options["@breacan/agent-plugin"] ?? {};
    // It wrote Claude's manifest always, and Codex's and AGY's where their switches were true.
    const kept = AGENTS.filter(([agent]) => agent === "claude" || given[agent] === true).map(([agent]) => agent);
    const switched = AGENTS.filter(([agent]) => agent !== "claude" && kept.includes(agent)).map(([agent, title]) => `${agent}: true is the ${title} addon now`);
    const other = AGENTS.find(([agent]) => !kept.includes(agent));
    // The new addons reject codex and agy whatever their value, and Claude Design needs the Web output's components.css.
    const dropped = Object.hasOwn(given, "codex") || Object.hasOwn(given, "agy");
    const components = options.web?.components === false;
    return [
      "@breacan/agent-plugin is retired: each coding agent is its own addon, @breacan/claude, @breacan/codex and @breacan/agy. To write what it wrote, replace",
      '  import agentPlugin from "@breacan/agent-plugin";',
      "with",
      ...kept.map((agent) => `  import ${agent} from "@breacan/${agent}";`),
      `list ${listOf(kept)} in addons in its place, and give ${listOf(kept.map((agent) => `"@breacan/${agent}"`))} its options${dropped ? ` without codex and agy${switched.length ? ` (${switched.join(", ")})` : ""}` : ""}.${other ? ` Add another agent the same way, such as bunx breacan add ${other[0]}.` : ""}${components ? " Also remove components: false from the web options: Claude Design bundles the Web output's components.css." : ""}`,
    ].join("\n");
  },
};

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
  // Each action's name, and its addon: an action is run by name alone.
  const actions = new Map<string, string>();
  // Each panel's and screen's name, as `panel(name)` and `screen(name)` find it: an output's, or an own addon's own entry's.
  const pages = { panel: new Set<string>(), screen: new Set<string>() };
  for (const addon of addons) {
    const checks = new Set<string>();
    if (names.has(addon.name)) throw new Error(`the addon ${addon.name} is listed twice`);
    names.add(addon.name);
    const contract = addon.contract ?? CONTRACT;
    if (contract !== CONTRACT) throw new Error(`${addon.name} is written for addon contract ${contract}; this core reads contract ${CONTRACT}`);
    if (addon.needs !== undefined) {
      // What is wrong is said by kind, not by the value, which may be one no text can show, such as 1n.
      const kind = (value: unknown) => value === null || value === undefined ? String(value) : typeof value === "object" ? "an object" : `a ${typeof value}`;
      const needs: unknown = addon.needs;
      const bad = Array.isArray(needs) ? needs.findIndex((each) => typeof each !== "string" || each.trim() === "") : -1;
      const wrong = !Array.isArray(needs) ? `not ${kind(needs)}` : bad >= 0 ? `and needs[${bad}] is ${typeof needs[bad] === "string" ? "an empty name" : kind(needs[bad])}` : undefined;
      if (wrong) throw new Error(`${addon.name}: needs must be a list of addon names as breacan add takes them, such as ["web"], ${wrong}`);
    }
    for (const part of addon.parts) {
      if (!KINDS.includes(part?.kind)) throw new Error(`${addon.name}: a part has kind "${part?.kind}"; the kinds are ${KINDS.join(", ")}`);
      if (typeof part.name !== "string" || part.name.includes(".")) throw new Error(`${addon.name}: a part's name cannot hold a "." (${JSON.stringify(part.name)}), since a set made for it is named \`<part>.<mode>\``);
      for (const field of ["panel", "screen"] as const) {
        if (part.kind === "output" && part[field] !== undefined && (typeof part[field]?.title !== "string" || part[field].title === "" || typeof part[field].page !== "function")) throw new Error(`${addon.name}: the ${field} of the output "${part.name}" must be { title, page }: title names its entry in studio, and page(context) draws it`);
      }
      const held = owners.get(part.name);
      if (held && held.addon !== addon.name) throw new Error(`${addon.name} and ${held.addon} both provide a part named "${part.name}"`);
      if (held?.kinds.has(part.kind)) throw new Error(`${addon.name} has two ${part.kind} parts named "${part.name}"`);
      if (held) held.kinds.add(part.kind); else owners.set(part.name, { addon: addon.name, kinds: new Set([part.kind]) });
      if (part.kind === "command" && Object.hasOwn(RESERVED, part.name) && RESERVED[part.name] !== addon.name) throw new Error(`${addon.name}: "${part.name}" is a core verb, which only ${RESERVED[part.name]} provides`);
      // Contract 1's fields, renamed or gone in 2, fail by name rather than be read as nothing.
      const renamed: Record<string, string> = part.kind === "base" ? { platform: "system: true, with defaultFor naming the platforms it is the default for" } : part.kind === "output" ? { platform: "system, the design system it needs", looks: "platforms, the platforms it runs on; each platform's blend is in the config's platforms map" } : {};
      for (const [field, now] of Object.entries(renamed)) if (Object.hasOwn(part, field)) throw new Error(`${addon.name}: the ${part.kind} "${part.name}" has ${field}, which addon contract ${CONTRACT} replaced: write ${now}`);
      // A platform list names known platforms, each once: an output's are where it runs and what its renderer draws, a
      // system's where it is the default.
      const lists = part.kind === "output" ? { platforms: part.platforms, draws: part.draws } : part.kind === "base" ? { defaultFor: part.defaultFor, draws: part.draws } : {};
      for (const [field, value] of Object.entries(lists)) {
        if (value !== undefined && (!Array.isArray(value) || value.some((each) => !(PLATFORMS as readonly unknown[]).includes(each)) || new Set(value).size !== value.length)) {
          throw new Error(`${addon.name}: the ${field} of the ${part.kind} "${part.name}" must list platforms, each once (platforms: ${PLATFORMS.join(", ")}), not ${JSON.stringify(value)}`);
        }
      }
      if (part.kind === "output" && part.draws !== undefined && typeof part.render !== "function") throw new Error(`${addon.name}: the output "${part.name}" names draws, which only an output with a renderer has; give it render or remove draws`);
      if (part.kind === "base" && part.system !== undefined && part.system !== true) throw new Error(`${addon.name}: the system of the base "${part.name}" must be true, marking it a design system, not ${JSON.stringify(part.system)}`);
      if (part.kind === "output" && part.system !== undefined && (typeof part.system !== "string" || !part.system.trim())) throw new Error(`${addon.name}: the system of the output "${part.name}" must name the design system it needs, not ${JSON.stringify(part.system)}`);
      if (part.kind === "base" && part.defaultFor !== undefined && part.system !== true) throw new Error(`${addon.name}: the base "${part.name}" names defaultFor, which only a design system has; set system: true`);
      for (const field of ["title", "summary"] as const) {
        const text = part.kind === "output" ? part[field] : undefined;
        if (text !== undefined && (typeof text !== "string" || !text.trim() || /[\r\n]/.test(text))) throw new Error(`${addon.name}: the ${field} of the output "${part.name}" must be one line of text${field === "summary" ? " saying what it is for" : ""}, with no line break`);
      }
      if (part.kind === "base" && part.guidance !== undefined && typeof part.guidance !== "string") throw new Error(`${addon.name}: the guidance of the base "${part.name}" must be Markdown text, not ${JSON.stringify(part.guidance)}`);
      if (part.kind === "output" && part.group !== undefined && !(OUTPUT_GROUPS as readonly unknown[]).includes(part.group)) throw new Error(`${addon.name}: the group of the output "${part.name}" must be one of ${OUTPUT_GROUPS.join(", ")}, not ${JSON.stringify(part.group)}`);
      if (part.kind === "base") checkSystemFields(addon, part);
      for (const field of ["panel", "screen"] as const) {
        if (part.kind !== "output" || part[field] === undefined) continue;
        if (pages[field].has(part.name)) throw new Error(`${addon.name}: two ${field}s are named "${part.name}", and ${field}(name) finds one by its name`);
        pages[field].add(part.name);
      }
      if (part.kind === "output" && Object.hasOwn(part, "snippet")) throw new Error(`${addon.name}: the output "${part.name}" has snippet, which is gone; remove it`);
    }
    const given = OWN_FIELDS.filter((field) => addon[field] !== undefined);
    if (given.length && addon.own !== true) throw new Error(`${addon.name} carries ${given.join(", ")} itself, which only a project's own addon (own: true) does; put them on a part`);
    for (const field of ["panel", "screen"] as const) {
      const listed = addon[`${field}s`];
      if (listed === undefined) continue;
      if (!Array.isArray(listed)) throw new Error(`${addon.name}: its ${field}s must be a list of { name, title, page }`);
      for (const each of listed) {
        if (typeof each?.name !== "string" || !each.name.trim() || typeof each.title !== "string" || each.title === "" || typeof each.page !== "function") throw new Error(`${addon.name}: each of its ${field}s must be { name, title, page }: name keys it, title names its entry in studio, and page(context) draws it (${JSON.stringify(each?.name)})`);
        if (pages[field].has(each.name)) throw new Error(`${addon.name}: two ${field}s are named "${each.name}", and ${field}(name) finds one by its name`);
        pages[field].add(each.name);
      }
    }
    for (const holder of holders(addon)) {
      const where = holderName(holder);
      if (holder.rules !== undefined && (!Array.isArray(holder.rules) || !holder.rules.every((rule) => typeof rule?.name === "string" && typeof rule.check === "function"))) throw new Error(`${addon.name}: the rules of ${where} must be a list of { name, check }`);
      if (holder.checks !== undefined && !Array.isArray(holder.checks)) throw new Error(`${addon.name}: the checks of ${where} must be a list of { name, run }`);
      for (const check of holder.checks ?? []) {
        if (typeof check?.name !== "string" || !WORD.test(check.name) || typeof check.run !== "function") throw new Error(`${addon.name}: a check of ${where} must be { name, run }, its name letters, digits and "-" (${JSON.stringify(check?.name)})`);
        if (checks.has(check.name)) throw new Error(`${addon.name} has two checks named "${check.name}", and a check's name is its problems' kind, ${addon.name}/${check.name}`);
        checks.add(check.name);
      }
      if (holder.actions !== undefined && !Array.isArray(holder.actions)) throw new Error(`${addon.name}: the actions of ${where} must be a list of { name, summary, run }`);
      for (const action of holder.actions ?? []) {
        if (typeof action?.name !== "string" || !WORD.test(action.name) || typeof action.summary !== "string" || !action.summary.trim() || typeof action.run !== "function") throw new Error(`${addon.name}: an action of ${where} must be { name, summary, run }, its name letters, digits and "-" and its summary the question asked before it runs (${JSON.stringify(action?.name)})`);
        if (actions.has(action.name)) throw new Error(actions.get(action.name) === addon.name ? `${addon.name} has two actions named "${action.name}"` : `${addon.name} and ${actions.get(action.name)} both provide an action named "${action.name}"`);
        actions.set(action.name, addon.name);
      }
    }
  }
};

// A base's renderer and layer hooks: only a design system's (`system: true`, or tartan), each a function, and `draws`
// given with `render` and never without it. A base's renderer and an output's of one addon cannot share a name, since
// `render(name)` finds a renderer by its name alone.
const SYSTEM_HOOKS = ["render", "webLayer", "webFiles", "dtcgFiles"] as const;
const checkSystemFields = (addon: Addon, base: Extract<Part, { kind: "base" }>) => {
  const where = `${addon.name}: the base "${base.name}"`;
  const given = [...SYSTEM_HOOKS, "draws" as const].filter((field) => base[field] !== undefined);
  if (given.length && !isDesignSystem(base)) throw new Error(`${where} has ${given.join(", ")}, which only a design system's base has; set system: true`);
  for (const field of SYSTEM_HOOKS) if (base[field] !== undefined && typeof base[field] !== "function") throw new Error(`${where}: its ${field} must be a function of its context`);
  if (base.render !== undefined && base.draws === undefined) throw new Error(`${where} has render but no draws; name the platforms its renderer draws, such as draws: ["ios"]`);
  if (base.draws !== undefined && base.render === undefined) throw new Error(`${where} names draws, which only a base with a renderer has; give it render or remove draws`);
  if (base.render !== undefined && addon.parts.some((part) => part.kind === "output" && part.name === base.name && typeof part.render === "function")) throw new Error(`${where} and the output "${base.name}" both have a renderer, and render(name) finds one by its name; keep one`);
};

// A removed option's message: the part's string, or what its function writes. A function that throws, or gives no
// text, still leaves the option named, with the function's own error beside it and what it threw as `cause`.
const upgradeLine = (upgrade: NonNullable<Part["removed"]>[string], given: Record<string, unknown>, addons: string[]): { line: string; thrown?: { value: unknown } } => {
  if (typeof upgrade === "string") return { line: upgrade };
  let line: unknown;
  try { line = upgrade(given, { addons }); } catch (error) {
    // Reading what was thrown can throw too, such as String() of an object with no prototype.
    let said: string;
    try { said = `: ${error instanceof Error ? error.message : String(error)}`; } catch { said = ", throwing a value that cannot be shown as text"; }
    return { line: `remove it (the addon's message for it failed${said})`, thrown: { value: error } };
  }
  return { line: typeof line === "string" && line.trim() ? line : `remove it (the addon's message for it is not text: ${typeof line === "string" ? "an empty string" : typeof line})` };
};

// The addon's options: its block in the config over the defaults of every part's schema. A value of the wrong type,
// or a required option left unset, fails naming the addon and the option.
const optionsOf = (addon: Addon, given: Record<string, unknown> = {}, listed: string[] = []) => {
  const schema: Record<string, OptionSpec> = {};
  for (const part of addon.parts) {
    for (const [key, spec] of Object.entries<OptionSpec>(part.options ?? {})) {
      if (schema[key] && schema[key].type !== spec.type) throw new Error(`${addon.name}: option "${key}" is a ${schema[key].type} in one part and a ${spec.type} in another`);
      schema[key] = spec;
    }
  }
  const known = Object.keys(schema);
  const removed = Object.assign({}, ...addon.parts.map((part) => part.removed ?? {})) as NonNullable<Part["removed"]>;
  for (const key of Object.keys(given)) {
    if (Object.hasOwn(removed, key)) {
      const { line, thrown } = upgradeLine(removed[key]!, given, listed);
      throw new Error(`${addon.name}: the option "${key}" is gone; ${line}`, thrown && { cause: thrown.value });
    }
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
 * The project at `cwd`, from its config. `version` reads the config again in a process that already loaded it. The files the
 * config imports are not read again.
 */
export const loadProject = async (cwd: string, version?: number): Promise<Project> => {
  const root = findRoot(cwd);
  const file = join(root, CONFIG);
  let config: Config = {};
  if (existsSync(file)) {
    let module;
    // Bun keeps a module by its path and reads it again when a query follows the path (not a file URL, which it keeps by the
    // path alone), so a config read again names itself with a new number. Nothing is written to the project.
    try { module = await import(version === undefined ? pathToFileURL(file).href : `${file}?version=${version}`); }
    catch (error) { throw new Error(`${CONFIG} did not load: ${(error as Error).message}`, { cause: error }); }
    config = checkConfig(module.default);
  }
  for (const name of new Set([...(config.addons ?? []).map((addon) => addon.name), ...Object.keys(config.options ?? {})])) {
    if (Object.hasOwn(RETIRED, name)) throw new Error(`${CONFIG}: ${RETIRED[name]!(config.options ?? {})}`);
  }
  const addons = [builtins, ...(config.addons ?? [])];
  checkAddons(addons);
  for (const name of Object.keys(config.options ?? {})) {
    if (!addons.some((addon) => addon.name === name)) throw new Error(`${CONFIG}: options names "${name}", which is not an addon here (addons: ${addons.map((addon) => addon.name).join(", ")})`);
  }
  // The names a removed option's message reads: the addons the config lists, not the core's own.
  const listed = (config.addons ?? []).map((addon) => addon.name);
  const options = new Map(addons.map((addon) => [addon.name, optionsOf(addon, config.options?.[addon.name], listed)]));
  checkPlatforms(config, partsOf({ addons }, "base"));
  const owner = new Map<Holder, string>(addons.flatMap((addon) => holders(addon).map((holder) => [holder, addon.name] as const)));
  return { root, ...(existsSync(file) && { configFile: CONFIG }), config, addons, optionsFor: (holder) => options.get(owner.get(holder)!)! };
};

/** A folder that is not a project yet: the core's built-ins alone, for `breacan init`. */
export const emptyProject = (root: string): Project => {
  const options = optionsOf(builtins);
  return { root, config: {}, addons: [builtins], optionsFor: () => options };
};

/** The project's parts of one kind, in addon order. */
export const partsOf = <K extends Part["kind"]>(project: Pick<Project, "addons">, kind: K): Extract<Part, { kind: K }>[] =>
  project.addons.flatMap((addon) => addon.parts.filter((part): part is Extract<Part, { kind: K }> => part.kind === kind));
