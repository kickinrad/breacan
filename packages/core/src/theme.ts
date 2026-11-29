// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// theme.toml in, resolved tokens out, through one DTCG 2025.10 resolver document
// (https://www.designtokens.org/tr/2025.10/resolver/). The theme starts from a base, and a base may start from
// another; each base in the chain is one set, the theme's palette and roles the last. The resolution order is the
// chain root first, then the theme, so each layer overrides the one before it. [roles] sets core roles
// (roles.ts); [platform.<name>.roles] sets the roles base <name> has of its own, such as Material's md.sys.*.
// The component spec's tokens (components.ts) are the set `comp`, first in every mode's stack, so a base, an input or
// the theme overrides them. [components] sets them, and [platform.<name>.components] sets the component tokens base
// <name> has of its own; a mode's tables hold both too.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { BasePart, InputPart, InputResult, Mapping, Permutation, Scheme, ThemeMode, Token, TokenTree } from "./addon.ts";
import { srgb } from "./color.mjs";
import { componentTokens, componentTree, contrastProblems, isComponentToken, PROPERTIES } from "./components.ts";
import { resolve } from "./resolve.mjs";
import { ROLES, roleAt } from "./roles.ts";

export const THEME = "theme.toml";
export const DEFAULT_BASE = "neutral";
const KEYS = ["name", "base", "modes", "palette", "roles", "components", "platform"];
const MODE_KEYS = ["media", "scheme", "palette", "roles", "components", "platform"];
const SCHEMES = ["light", "dark"];
/** The key of the resolver extension that carries each mode's scheme and media query. */
export const EXTENSION = "com.kickinrad.breacan";
const PLATFORM_KEYS = ["roles", "components"];
const COMP = "comp";
const SOURCES = ["published", "derived", "judged", "kept"];
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const LENGTH = /^(-?\d*\.?\d+)(px|rem)$/;

/** A project's theme.toml, read and checked. Internal: outputs get only its name. */
export interface Theme {
  /** theme.toml's path from the root. */
  file: string;
  name: string;
  /** The base the theme starts from. */
  base: string;
  /** Named raw colours, as #rrggbb. */
  palette: Record<string, string>;
  /** Role paths to the values theme.toml gives them. */
  roles: Record<string, string | number>;
  /** Each [platform.<name>.roles]: a base's own role paths to their values, by base name. */
  platform: Record<string, Record<string, string | number>>;
  /** Component token paths to the values theme.toml gives them. */
  components?: Record<string, string | number>;
  /** Each [platform.<name>.components]: a base's own component token paths to their values, by base name. */
  platformComponents?: Record<string, Record<string, string | number>>;
  /**
   * The theme's modes, the default first; unset for a theme that takes its base chain's. The default mode's own
   * palette, roles and platform roles are the theme's plain tables, so its entry holds only what a mode states.
   */
  modes?: Record<string, ModeTables>;
}
/** One mode's tables: what it adds to the theme's own. */
export interface ModeTables {
  scheme?: Scheme;
  media?: string;
  palette: Record<string, string>;
  roles: Record<string, string | number>;
  platform: Record<string, Record<string, string | number>>;
  components?: Record<string, string | number>;
  platformComponents?: Record<string, Record<string, string | number>>;
}

const isTable = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
const fail = (message: string): never => { throw new Error(`theme.toml: ${message}`); };

// TOML nests a dotted key (color.surface.default = …) into tables; a role is the path down to a value.
const flatten = (table: Record<string, unknown>, at: string[] = []): [string, unknown][] => Object.entries(table).flatMap(([key, value]) =>
  isTable(value) ? flatten(value, [...at, key]) : [[[...at, key].join("."), value] as [string, unknown]]);

export const readTheme = async (root: string, file: string): Promise<Theme> => {
  let text;
  try { text = await readFile(join(root, file), "utf8"); }
  catch (error) { throw new Error(`${file}: ${(error as NodeJS.ErrnoException).code === "ENOENT" ? "not found; run breacan init" : (error as Error).message}`, { cause: error }); }
  let toml: unknown;
  try { toml = Bun.TOML.parse(text); }
  catch (error) { return fail(`not valid TOML (${(error as Error).message})`); }
  if (!isTable(toml)) return fail("not a table");
  for (const key of Object.keys(toml)) if (!KEYS.includes(key)) fail(`unknown key "${key}" (expected ${KEYS.join(", ")})`);
  const name = toml.name ?? "theme";
  if (typeof name !== "string" || !NAME.test(name)) fail(`name ${JSON.stringify(name)} must be letters, digits, "-" or "_"`);
  const base = toml.base ?? DEFAULT_BASE;
  if (typeof base !== "string" || !base) fail("base must name a base, such as \"neutral\"");
  const modes = readModes(toml.modes);
  const platforms = readPlatforms("platform", toml.platform);
  return {
    file, name: name as string, base: base as string, palette: readPalette("palette", toml.palette), roles: readRoles("roles", toml.roles), platform: platforms.roles,
    components: readRoles("components", toml.components), platformComponents: platforms.components, ...(modes && { modes }),
  };
};

// A palette table's colours by name.
const readPalette = (table: string, value: unknown) => {
  if (value !== undefined && !isTable(value)) fail(`[${table}] must be a table`);
  const palette: Record<string, string> = {};
  for (const [key, hex] of Object.entries((value ?? {}) as Record<string, unknown>)) {
    if (!NAME.test(key)) fail(`[${table}] "${key}" is not a valid name`);
    if (typeof hex !== "string" || !HEX.test(hex)) fail(`[${table}] ${key} must be a hex like #rrggbb, not ${JSON.stringify(hex)}`);
    palette[key] = hex as string;
  }
  return palette;
};

// A platform table's roles and components, by base name: [platform.<name>.roles] and [platform.<name>.components].
const readPlatforms = (table: string, value: unknown) => {
  if (value !== undefined && !isTable(value)) fail(`[${table}] must be a table of platforms, such as [${table}.material.roles]`);
  const roles: Theme["platform"] = {};
  const components: Record<string, Record<string, string | number>> = {};
  for (const [each, tables] of Object.entries((value ?? {}) as Record<string, unknown>)) {
    if (!isTable(tables)) fail(`[${table}.${each}] must be a table`);
    for (const key of Object.keys(tables as object)) if (!PLATFORM_KEYS.includes(key)) fail(`[${table}.${each}] has an unknown key "${key}" (expected ${PLATFORM_KEYS.join(", ")})`);
    roles[each] = readRoles(`${table}.${each}.roles`, (tables as Record<string, unknown>).roles);
    components[each] = readRoles(`${table}.${each}.components`, (tables as Record<string, unknown>).components);
  }
  return { roles, components };
};

// A mode's platform roles, its own components and its platform components, as the fields of its tables.
const tablesOf = (platforms: ReturnType<typeof readPlatforms>, table: string, t: Record<string, unknown>) =>
  ({ platform: platforms.roles, components: readRoles(`${table}.components`, t.components), platformComponents: platforms.components });

// [modes]: `default` names the default mode, which the theme's plain tables describe, and `scheme` is its scheme when
// the base chain does not give one. Every other key is a mode, a table of its own with the media query that selects it.
const readModes = (value: unknown): Theme["modes"] => {
  if (value === undefined) return undefined;
  if (!isTable(value)) return fail('[modes] must be a table, such as default = "night"');
  const { default: first, scheme: firstScheme, ...others } = value;
  if (isTable(first)) fail('[modes.default] is not a mode: a mode is never named "default". Name the default mode with default = "<name>" and give the others tables of their own');
  if (typeof first !== "string" || !NAME.test(first) || first === "default") fail('[modes] needs default = "<mode name>", the mode the theme\'s own tables describe; "default" itself is not a mode name');
  // An object lists whole-number keys first, which would put a mode before the default.
  for (const mode of [first, ...Object.keys(others)]) if (/^\d+$/.test(mode as string)) fail(`the mode name "${mode}" is a whole number; name a mode with a letter, such as "m${mode}"`);
  const readScheme = (table: string, scheme: unknown) => {
    if (scheme !== undefined && !SCHEMES.includes(scheme as string)) fail(`[${table}] scheme must be "light" or "dark", not ${JSON.stringify(scheme)}`);
    return scheme as Scheme | undefined;
  };
  const modes: NonNullable<Theme["modes"]> = { [first as string]: { ...(firstScheme !== undefined && { scheme: readScheme("modes", firstScheme) }), palette: {}, roles: {}, platform: {}, components: {}, platformComponents: {} } };
  for (const [mode, table] of Object.entries(others)) {
    if (!NAME.test(mode)) fail(`[modes.${mode}] is not a valid mode name`);
    if (mode === first) fail(`[modes] ${mode} is the default mode; its tables are the theme's plain [palette] and [roles]`);
    if (!isTable(table)) fail(`[modes] ${mode} must be a table, such as [modes.${mode}] with media = "(prefers-color-scheme: light)"`);
    for (const key of Object.keys(table as object)) if (!MODE_KEYS.includes(key)) fail(`[modes.${mode}] has an unknown key "${key}" (expected ${MODE_KEYS.join(", ")})`);
    const t = table as Record<string, unknown>;
    if (typeof t.media !== "string" || !t.media) fail(`[modes.${mode}] needs media, the query that selects it, such as "(prefers-color-scheme: light)"`);
    modes[mode] = {
      media: t.media as string, ...(t.scheme !== undefined && { scheme: readScheme(`modes.${mode}`, t.scheme) }),
      palette: readPalette(`modes.${mode}.palette`, t.palette), roles: readRoles(`modes.${mode}.roles`, t.roles), ...tablesOf(readPlatforms(`modes.${mode}.platform`, t.platform), `modes.${mode}`, t),
    };
  }
  return modes;
};

// A roles table's values by role path: each a palette name, a hex, a length or a number.
const readRoles = (table: string, value: unknown) => {
  if (value !== undefined && !isTable(value)) fail(`[${table}] must be a table`);
  const roles: Record<string, string | number> = {};
  for (const [path, each] of flatten((value ?? {}) as Record<string, unknown>)) {
    if (typeof each !== "string" && typeof each !== "number") fail(`[${table}] ${path} must be a palette name, a hex, a length or a number`);
    roles[path] = each as string | number;
  }
  return roles;
};

// The base chain from the theme's base down to its root, returned root first.
export const chain = (name: string, bases: BasePart[]): BasePart[] => {
  const found: BasePart[] = [];
  for (let next: string | undefined = name; next !== undefined; next = found.at(-1)!.base) {
    const base = bases.find((each) => each.name === next);
    if (!base) fail(`base "${next}" is not one this project has (bases: ${bases.map((each) => each.name).join(", ")})`);
    if (found.includes(base!)) fail(`base "${next}" starts from itself (${[...found, base!].map((each) => each.name).join(" → ")})`);
    found.push(base!);
  }
  return found.reverse();
};

// A role path's token in a tree, with the $type its groups pass down.
const lookup = (tree: TokenTree, path: string) => {
  let node: unknown = tree;
  let type: unknown;
  for (const part of path.split(".")) {
    if (!isTable(node) || !isTable(node[part])) return undefined;
    type = node.$type ?? type;
    node = node[part];
  }
  return isTable(node) && "$value" in node ? { type: node.$type ?? type } : undefined;
};

const put = (tree: TokenTree, path: string, token: unknown) => {
  const parts = path.split(".");
  let node = tree;
  for (const part of parts.slice(0, -1)) node = (node[part] ??= {}) as TokenTree;
  node[parts.at(-1)!] = token;
};

// One [roles] value as a token: a palette name aliases that colour; `<mode>.<name>` is that name's colour in another
// mode, which the document cannot alias (its modes are contexts of one modifier), so it is the colour itself; a hex, a
// length or a number is the value.
const roleToken = (table: string, path: string, value: string | number, palette: Record<string, string>, modes: Record<string, Record<string, string>>) => {
  if (typeof value === "number") return { $type: "number", $value: value };
  if (Object.hasOwn(palette, value)) return { $type: "color", $value: `{palette.${value}}` };
  if (HEX.test(value)) return { $type: "color", $value: srgb(value) };
  const length = value.match(LENGTH);
  if (length) return { $type: "dimension", $value: { value: Number(length[1]), unit: length[2] } };
  const [mode, name] = value.split(".");
  if (name !== undefined && Object.hasOwn(modes, mode)) {
    if (!Object.hasOwn(modes[mode], name)) fail(`[${table}] ${path} = ${JSON.stringify(value)}: the mode ${mode} has no palette colour ${name} (its palette: ${Object.keys(modes[mode]).join(", ") || "none"})`);
    return { $type: "color", $value: srgb(modes[mode][name]) };
  }
  return fail(`[${table}] ${path} = ${JSON.stringify(value)} is not a palette colour (palette: ${Object.keys(palette).join(", ") || "none"}), a hex, a px or rem length, or a number`);
};

/** A DTCG 2025.10 resolver document. */
export interface ResolverDocument {
  version: "2025.10";
  name: string;
  sets: Record<string, { sources: TokenTree[] }>;
  /** `mode`, when the theme has more than one: a context per mode, each the whole stack as set references (§4.1.5). */
  modifiers?: Record<string, { contexts: Record<string, { $ref: string }[]>; default?: string; $extensions?: Record<string, unknown> }>;
  resolutionOrder: { $ref: string }[];
}

// Every input of the project, run before the bases, with what it returned. An input's name is its set's name, so it
// cannot take the theme's or a base's.
export const loadInputs = async (inputs: InputPart[], resultOf: (input: InputPart) => ReturnType<InputPart["load"]>) => {
  const loaded: { name: string; result: InputResult }[] = [];
  for (const input of inputs) {
    if (input.name === "theme") fail('an input cannot be named "theme"; the theme\'s own set has that name');
    const result = await resultOf(input);
    if (!isTable(result)) throw new Error(`input ${input.name}: load() must return { palette?, tokens? }`);
    for (const [key, hex] of Object.entries(result.palette ?? {})) {
      if (!NAME.test(key) || typeof hex !== "string" || !HEX.test(hex)) throw new Error(`input ${input.name}: palette ${JSON.stringify(key)} must be a name and a hex like #rrggbb`);
    }
    if (result.tokens !== undefined && !isTable(result.tokens)) throw new Error(`input ${input.name}: tokens must be a token tree`);
    loaded.push({ name: input.name, result });
  }
  return loaded;
};

// A base's tree gives each core role it sets the role's type. Its mapping table, when it returns one, holds core
// roles and the base's own paths, each with a source that matches the tree: a kept core role is not set, and every
// other row is. Two rows never name the same platform token, so each platform token stands for one role.
const checkBase = (base: string, tree: TokenTree, mapping: Mapping | undefined) => {
  for (const role of ROLES) {
    const found = lookup(tree, role.path);
    if (found?.type !== undefined && found.type !== role.type) throw new Error(`base ${base}: ${role.path} is a ${role.type} role, not a ${found.type}`);
  }
  for (const token of componentTokens()) {
    const found = lookup(tree, token.path);
    const type = PROPERTIES[token.property]!.type;
    if (found?.type !== undefined && found.type !== type) throw new Error(`base ${base}: ${token.path} is a ${type} component token, not a ${found.type}`);
  }
  if (mapping === undefined) return;
  if (!isTable(mapping)) throw new Error(`base ${base}: mapping must map role paths to rows`);
  const tokens = new Map<string, string>();
  for (const [path, row] of Object.entries(mapping)) {
    if (!SOURCES.includes(row?.source)) throw new Error(`base ${base}: its mapping gives ${path} the source ${JSON.stringify(row?.source)} (expected ${SOURCES.join(", ")})`);
    const sets = lookup(tree, path) !== undefined;
    if (!roleAt(path) && !sets) throw new Error(`base ${base}: its mapping names ${path}, which is neither a core role nor one of the base's tokens`);
    if ((row.source === "kept") === sets) throw new Error(`base ${base}: its mapping says ${path} is ${row.source}, but the base ${sets ? "sets" : "does not set"} it`);
    if (row.token === undefined) continue;
    if (tokens.has(row.token)) throw new Error(`base ${base}: its mapping gives ${tokens.get(row.token)} and ${path} the same token ${row.token}; alias one role to the other instead`);
    tokens.set(row.token, path);
  }
};

// The core role a base's own token aliases, such as color.surface.default for md.sys.color.surface.
const aliasedRole = (tree: TokenTree, path: string) => {
  const value = path.split(".").reduce<unknown>((node, part) => isTable(node) ? node[part] : undefined, tree);
  const target = isTable(value) && typeof value.$value === "string" ? value.$value.match(/^\{(.+)\}$/)?.[1] : undefined;
  return target !== undefined && roleAt(target) ? target : undefined;
};

/** The theme's modes, the default first: its own, each with the scheme it states or the chain's declaration gives, else the chain's. */
export const modesOf = (theme: Theme, chained: BasePart[]): ThemeMode[] => {
  const declared = chained.findLast((base) => base.modes)?.modes;
  const known = Object.keys(declared ?? {});
  for (const name of known) if (/^\d+$/.test(name)) fail(`the base ${chained.findLast((base) => base.modes)!.name} declares a mode named "${name}", a whole number; name a mode with a letter`);
  if (!theme.modes) {
    if (!declared || !known.length) fail(`no base in the chain ${chained.map((base) => base.name).join(" → ")} declares its modes, and theme.toml has no [modes]`);
    // A mode the chain declares carries the query of its scheme, so an output can select it.
    return known.map((name, at) => ({ name, scheme: declared![name], ...(at > 0 && { media: `(prefers-color-scheme: ${declared![name]})` }) }));
  }
  return Object.entries(theme.modes).map(([name, tables]) => {
    const scheme = tables.scheme ?? declared?.[name];
    if (!scheme) fail(`the mode "${name}" has no scheme: give it scheme = "light" or "dark", or name one of the modes the base chain declares (theme modes: ${Object.keys(theme.modes!).join(", ")}; chain modes: ${known.join(", ") || "none"})`);
    return { name, scheme: scheme!, ...(tables.media && { media: tables.media }) };
  });
};

/** The base chain built for every mode of the theme. */
export interface LoadedBases {
  modes: ThemeMode[];
  /** Each mode's trees, the chain root first. */
  byMode: Record<string, { name: string; tree: TokenTree }[]>;
}

// Each base in the theme's chain, root first, with the tree it returns for each mode. Together they give every core role a value.
export const loadBases = async (theme: Theme, bases: BasePart[], tokensOf: (base: BasePart, mode: ThemeMode) => ReturnType<BasePart["tokens"]>): Promise<LoadedBases> => {
  const chained = chain(theme.base, bases);
  const modes = modesOf(theme, chained);
  const byMode: LoadedBases["byMode"] = {};
  for (const mode of modes) {
    const loaded: { name: string; tree: TokenTree }[] = [];
    for (const base of chained) {
      if (base.name === "theme") fail('a base cannot be named "theme"; the theme\'s own set has that name');
      const result = await tokensOf(base, mode);
      if (!isTable(result) || !isTable(result.tokens)) throw new Error(`base ${base.name}: tokens() must return { tokens }`);
      checkBase(base.name, result.tokens, result.mapping);
      loaded.push({ name: base.name, tree: result.tokens });
    }
    const missing = ROLES.filter((role) => !loaded.some(({ tree }) => lookup(tree, role.path))).map((role) => role.path);
    if (missing.length) throw new Error(`the base chain ${loaded.map(({ name }) => name).join(" → ")} gives no value to ${missing.join(", ")} in the mode ${mode.name}`);
    byMode[mode.name] = loaded;
  }
  return { modes, byMode };
};

// The theme over its loaded base chain. A [roles] path must be a core role, and a [platform.<name>.roles] path one
// that base <name>, in the chain, has of its own; each value must have the role's type. So a misspelled role, a
// platform's role set as a core one, or a colour given to a corner fails here.
// Each input's tokens are a set after the bases, and its palette sits under the theme's own.
//
// One document, with the modes as one modifier (DTCG 2025.10 resolver §4.1.5): a context per mode, each the whole stack
// as references to sets, so the precedence is the same in every mode: the bases root first, the inputs, the theme's own
// tables, then the mode's. A base whose tokens are the same in every mode is one set; otherwise it is one set per mode.
// A theme with one mode has no modifier, since a modifier needs two contexts (§4.1.5.1).
export const compile = (theme: Theme, loaded: LoadedBases, inputs: { name: string; result: InputResult }[] = []): ResolverDocument => {
  const { modes, byMode } = loaded;
  const first = modes[0].name;
  const sets: ResolverDocument["sets"] = {};
  // A set's name is its part's name, or the part's with a mode (`material.dark`), or the theme's (`theme`, `theme.day`), or `comp`: none may take another's.
  const add = (name: string, tokens: TokenTree) => {
    if (sets[name]) fail(`two parts of the build make a set named "${name}": a base, an input and a mode share the names \`<part>\`, \`<part>.<mode>\`, \`theme\` and \`theme.<mode>\`; rename the part`);
    sets[name] = { sources: [tokens] };
  };
  // The component tokens come first in every stack, so a base, an input or the theme overrides any of them.
  for (const { name } of [...byMode[first], ...inputs]) if (name === COMP) fail(`a base or input named "${COMP}" takes the component tokens' set name`);
  add(COMP, componentTree());
  const stack = (mode: string): string[] => [
    COMP,
    ...byMode[first].map(({ name }) => (sets[`${name}.${mode}`] ? `${name}.${mode}` : name)),
    ...inputs.filter(({ result }) => result.tokens).map(({ name }) => name),
    "theme", ...(mode === first ? [] : [`theme.${mode}`]),
  ];
  for (const [at, { name }] of byMode[first].entries()) {
    const trees = modes.map((mode) => byMode[mode.name][at].tree);
    if (trees.every((tree) => JSON.stringify(tree) === JSON.stringify(trees[0]))) add(name, trees[0]);
    else for (const [i, mode] of modes.entries()) add(`${name}.${mode.name}`, trees[i]);
  }
  for (const { name, result } of inputs) {
    if (sets[name]) fail(`input "${name}" has the name of a base; a part's name is unique`);
    if (result.tokens) add(name, result.tokens);
  }
  // Each mode's palette: the inputs', the theme's, then its own. A role can name a colour of any mode as `<mode>.<name>`.
  const given = Object.assign({}, ...inputs.map(({ result }) => result.palette), theme.palette) as Record<string, string>;
  const palettes = Object.fromEntries(modes.map(({ name }) => [name, { ...given, ...theme.modes?.[name]?.palette }]));
  // One layer of tables over a mode's bases: the theme's own for the first mode, a mode's additions for the others.
  const layer = (mode: string, own: { palette: Record<string, string>; roles: Theme["roles"]; platform: Theme["platform"]; components?: Theme["roles"]; platformComponents?: Theme["platform"] }, at: string) => {
    const bases = byMode[mode];
    const roles: TokenTree = {};
    const set = (table: string, path: string, value: string | number, type: unknown) => {
      const token = roleToken(table, path, value, palettes[mode], palettes);
      if (type !== undefined && token.$type !== type) fail(`[${table}] ${path} is a ${type}, not a ${token.$type}`);
      put(roles, path, token);
    };
    for (const [path, value] of Object.entries(own.roles)) {
      const role = roleAt(path);
      if (!role && path.startsWith(`${COMP}.`)) fail(`[${at}roles] ${path} is a component token; set it under [${at}components]`);
      if (!role) {
        const owner = bases.findLast(({ tree }) => lookup(tree, path));
        const core = owner && aliasedRole(owner.tree, path);
        fail(core
          ? `[${at}roles] ${path} is base ${owner!.name}'s name for the core role ${core}; set ${core} instead`
          : owner
            ? `[${at}roles] ${path} is not a core role; it is base ${owner.name}'s own, so set it under [${at}platform.${owner.name}.roles]`
            : `[${at}roles] ${path} is not a role (docs/core.md lists the core roles)`);
      }
      set(`${at}roles`, path, value, role!.type);
    }
    for (const [name, platformRoles] of Object.entries(own.platform)) {
      const base = bases.find((each) => each.name === name);
      // shortcut: a platform is a base in the theme's chain, so any other platform base fails; allow one when the dial layers it in (task 13).
      if (!base) fail(`[${at}platform.${name}] names a base this theme does not start from (its chain: ${bases.map((each) => each.name).join(" → ")})`);
      for (const [path, value] of Object.entries(platformRoles)) {
        if (roleAt(path)) fail(`[${at}platform.${name}.roles] ${path} is a core role; set it under [${at}roles]`);
        if (path.startsWith(`${COMP}.`)) fail(`[${at}platform.${name}.roles] ${path} is a component token; set it under [${at}platform.${name}.components]`);
        const known = lookup(base!.tree, path);
        if (!known) fail(`[${at}platform.${name}.roles] ${path} is not a role base ${name} has`);
        const core = aliasedRole(base!.tree, path);
        if (core) fail(`[${at}platform.${name}.roles] ${path} is base ${name}'s name for the core role ${core}; set ${core} under [${at}roles]`);
        set(`${at}platform.${name}.roles`, path, value, known!.type);
      }
    }
    // A component token takes a role or another token by path, else a value as [roles] does, which includes `<mode>.<name>`, another mode's palette colour.
    const typeAt = (path: string) => roleAt(path)?.type
      // The mode's own palette is not a set yet: its colours are tokens at `palette.<name>`.
      ?? (path.startsWith("palette.") && Object.hasOwn(palettes[mode], path.slice("palette.".length)) ? "color" : undefined)
      ?? Object.values(sets).map(({ sources: [tree] }) => lookup(tree!, path)?.type).find(Boolean);
    const component = (table: string, path: string, value: string | number, type: unknown) => {
      if (typeof value === "string" && value.includes(".") && !LENGTH.test(value) && !Object.hasOwn(palettes[mode], value)) {
        const target = typeAt(value);
        if (target) {
          if (target !== type) fail(`[${table}] ${path} is a ${type}, but ${value} is a ${target}`);
          return void put(roles, path, { $type: type, $value: `{${value}}` });
        }
      }
      set(table, path, value, type);
    };
    const spec = new Map(componentTokens().map((token) => [token.path, PROPERTIES[token.property]!.type]));
    for (const [path, value] of Object.entries(own.components ?? {})) {
      if (!spec.has(path)) fail(`[${at}components] ${path} is not a component token (docs/core.md, Components, gives the paths)`);
      component(`${at}components`, path, value, spec.get(path));
    }
    for (const [name, table] of Object.entries(own.platformComponents ?? {})) {
      const base = bases.find((each) => each.name === name);
      if (!base && Object.keys(table).length) fail(`[${at}platform.${name}] names a base this theme does not start from (its chain: ${bases.map((each) => each.name).join(" → ")})`);
      for (const [path, value] of Object.entries(table)) {
        if (spec.has(path)) fail(`[${at}platform.${name}.components] ${path} is in the component spec; set it under [${at}components]`);
        const known = path.startsWith(`${COMP}.`) ? lookup(base!.tree, path) : undefined;
        if (!known) fail(`[${at}platform.${name}.components] ${path} is not a component token base ${name} has`);
        component(`${at}platform.${name}.components`, path, value, known!.type);
      }
    }
    const palette = Object.fromEntries(Object.entries(own.palette).map(([key, hex]) => [key, { $value: srgb(hex) }]));
    return { ...(Object.keys(palette).length && { palette: { $type: "color", ...palette } }), ...roles };
  };
  add("theme", layer(first, { palette: { ...given }, roles: theme.roles, platform: theme.platform, components: theme.components, platformComponents: theme.platformComponents }, ""));
  for (const mode of modes.slice(1)) {
    add(`theme.${mode.name}`, layer(mode.name, theme.modes?.[mode.name] ?? { palette: {}, roles: {}, platform: {} }, `modes.${mode.name}.`));
  }
  const ref = (name: string) => ({ $ref: `#/sets/${name}` });
  if (modes.length === 1) return { version: "2025.10", name: theme.name, sets, resolutionOrder: stack(first).map(ref) };
  return {
    version: "2025.10", name: theme.name, sets,
    modifiers: {
      mode: {
        contexts: Object.fromEntries(modes.map(({ name }) => [name, stack(name).map(ref)])),
        default: first,
        $extensions: { [EXTENSION]: {
          scheme: Object.fromEntries(modes.map(({ name, scheme }) => [name, scheme])),
          media: Object.fromEntries(modes.filter(({ media }) => media).map(({ name, media }) => [name, media])),
        } },
      },
    },
    resolutionOrder: [{ $ref: "#/modifiers/mode" }],
  };
};

// The document's permutations: one per context of its mode modifier, the default first, or one with no input when it
// has none. Each is the sources of its sets merged in resolution order.
// shortcut: reads only references to its own sets and modifiers with inline sources, which is all compile() writes;
// read file references and more modifiers when the dial lands.
export const apply = (document: ResolverDocument): Permutation[] => {
  const layersOf = (refs: { $ref: string }[]) => refs.flatMap(({ $ref }) => {
    const name = $ref.match(/^#\/sets\/([^/]+)$/)?.[1];
    const set = name === undefined ? undefined : document.sets[name];
    if (!set) throw new Error(`resolver: ${$ref} is not one of this document's sets`);
    return set.sources.map((tree) => ({ tree, file: `set ${name}` }));
  });
  // The tokens of one resolution, the component tokens apart, held to the contrast the spec's drawn pairs need.
  const permutationOf = (input: Record<string, string>, layers: { tree: TokenTree; file: string }[]): Permutation => {
    const tokens = resolve(layers).map(({ path, segments, type, raw, alias, description, extensions }) =>
      ({ path, segments, type, value: raw, ...(alias && { alias }), ...(description && { description }), ...(extensions && { extensions }) }) as Token);
    const permutation = { input, tokens: tokens.filter((token) => !isComponentToken(token)), components: tokens.filter(isComponentToken) };
    const unreadable = contrastProblems(permutation.tokens, permutation.components);
    if (unreadable.length) throw new Error(`the component tokens break a contrast pair${Object.keys(input).length ? ` in ${Object.entries(input).map(([key, value]) => `${key} ${value}`).join(", ")}` : ""}:\n${unreadable.join("\n")}`);
    return permutation;
  };
  const modifier = document.resolutionOrder.length === 1 ? document.resolutionOrder[0].$ref.match(/^#\/modifiers\/([^/]+)$/)?.[1] : undefined;
  if (modifier === undefined) return [permutationOf({}, layersOf(document.resolutionOrder))];
  const contexts = document.modifiers?.[modifier]?.contexts;
  if (!contexts) throw new Error(`resolver: ${document.resolutionOrder[0].$ref} is not one of this document's modifiers`);
  return Object.entries(contexts).map(([context, refs]) => permutationOf({ [modifier]: context }, layersOf(refs)));
};
