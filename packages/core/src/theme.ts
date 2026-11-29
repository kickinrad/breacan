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
import type { BasePart, InputPart, InputResult, Mapping, Permutation, PlatformResolution, Scheme, ThemeMode, Token, TokenTree } from "./addon.ts";
import { contrast, luminance, srgb } from "./color.mjs";
import { componentTokens, componentTree, contrastProblems, hexOf, isComponentToken, PROPERTIES } from "./components.ts";
import { resolve } from "./resolve.mjs";
import { ROLES, roleAt } from "./roles.ts";

export const THEME = "theme.toml";
export const DEFAULT_BASE = "neutral";
const KEYS = ["name", "base", "modes", "palette", "roles", "components", "tokens", "platform"];
const MODE_KEYS = ["media", "scheme", "palette", "roles", "components", "tokens", "platform"];
const SCHEMES = ["light", "dark"];
/** The key of the resolver extension that carries each mode's scheme and media query. */
export const EXTENSION = "com.kickinrad.breacan";
const PLATFORM_KEYS = ["roles", "components"];
const COMP = "comp";
const SOURCES = ["published", "derived", "judged", "kept"];
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const LENGTH = /^(-?\d*\.?\d+)(px|rem)$/;
const DURATION = /^(-?\d*\.?\d+)(ms|s)$/;
const TOKEN_FIELDS = ["value", "type", "description", "why"];
const ALIAS_VALUE = /^\{[^{}]+\}$/;
// Token types whose value is a plain string a theme may write as it is, with the type stated.
const LITERAL_TYPES = ["fontFamily", "string", "fontWeight"];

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
  /** The theme's own tokens, by path: a kit's spacing, radii, motion. They join the resolution, in every output. */
  tokens?: Record<string, TokenSpec>;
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
  tokens?: Record<string, TokenSpec>;
  platformComponents?: Record<string, Record<string, string | number>>;
}
/** A `[tokens]` entry: a value, or a table with the value and what the value alone cannot say. */
export type TokenSpec = string | number | { value: unknown; type?: string; description?: string };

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
    components: readRoles("components", toml.components), tokens: readTokens("tokens", toml.tokens), platformComponents: platforms.components, ...(modes && { modes }),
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

// A tokens table: a path to a value, or to a table holding `value` and optionally `type` and `description` (`why` is read as one).
const readTokens = (table: string, value: unknown) => {
  if (value !== undefined && !isTable(value)) fail(`[${table}] must be a table`);
  const tokens: Record<string, TokenSpec> = {};
  const walk = (node: Record<string, unknown>, at: string[]) => {
    for (const [key, each] of Object.entries(node)) {
      const path = [...at, key].join(".");
      // A table with a `value` is a token spec when it has nothing but a spec's keys. With other keys it is a group whose child
      // is named `value` only when that child is itself a table (`value = { value = "4px" }`); otherwise it is a misspelt spec.
      const withValue = isTable(each) && Object.hasOwn(each, "value");
      const stray = withValue ? Object.keys(each).filter((field) => !TOKEN_FIELDS.includes(field)) : [];
      if (withValue && stray.length && !isTable(each.value)) fail(`[${table}] ${path} has a value and the key ${stray.map((field) => JSON.stringify(field)).join(", ")}; a token takes only value, type and description (a group with a child named value writes it as a table: value = { value = ... })`);
      const isSpec = withValue && !stray.length;
      if (isTable(each) && !isSpec) walk(each, [...at, key]);
      else if (isTable(each)) {
        if (each.type !== undefined && typeof each.type !== "string") fail(`[${table}] ${path} type must be a string`);
        const description = each.description ?? each.why;
        if (description !== undefined && typeof description !== "string") fail(`[${table}] ${path} description must be a string`);
        tokens[path] = { value: each.value, ...(each.type !== undefined && { type: each.type as string }), ...(description !== undefined && { description: description as string }) };
      } else if (typeof each === "string" || typeof each === "number") tokens[path] = each;
      else fail(`[${table}] ${path} must be a value, or a table with a value`);
    }
  };
  walk((value ?? {}) as Record<string, unknown>, []);
  return tokens;
};

// A mode's platform roles, its own components and its platform components, as the fields of its tables.
const tablesOf = (platforms: ReturnType<typeof readPlatforms>, table: string, t: Record<string, unknown>) =>
  ({ platform: platforms.roles, components: readRoles(`${table}.components`, t.components), tokens: readTokens(`${table}.tokens`, t.tokens), platformComponents: platforms.components });

// Whether `query` has the shape of a media query list (CSS Media Queries 4): comma-separated queries, each a media
// type with optional `and (feature)` conditions, or conditions joined by `and`, `or` or led by `not`. It checks the
// shape, not that each feature exists. A comma separates queries and is never inside a feature. The test suite holds
// it to lightningcss, a strict CSS parser: whatever that rejects, this rejects.
const MEDIA_TYPE = /^(?:(?:not|only)\s+)?[a-z][a-z-]*(?:\s+and\s+\(\))*$/i;
const MEDIA_CONDITION = /^(?:not\s+)?\(\)(?:\s+(?:and|or)\s+\(\))*$/i;
const VALUE = String.raw`[^()\s;{},<>=][^();{},]*`;
const FEATURE = new RegExp(`^\\(\\s*(?:not\\s+)?[a-z-]+\\s*(?::\\s*${VALUE}|[<>]=?\\s*${VALUE}|=\\s*${VALUE})?\\s*\\)$|^\\(\\s*${VALUE}\\s*[<>]=?\\s*[a-z-]+\\s*(?:[<>]=?\\s*${VALUE})?\\)$`, "i");
export const isMediaQueryList = (text: string): boolean => {
  // Each parenthesised group becomes `()`, after a check that it is a feature or a nested condition.
  let flat = "";
  for (let i = 0, depth = 0, start = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "(") { if (depth++ === 0) start = i; }
    else if (char === ")") {
      if (--depth < 0) return false;
      if (depth === 0) {
        const group = text.slice(start, i + 1);
        if (!FEATURE.test(group) && !(group.slice(1, -1).includes("(") && isMediaQueryList(group.slice(1, -1)))) return false;
        flat += "()";
      }
    } else if (depth === 0) flat += char;
    if (i === text.length - 1 && depth !== 0) return false;
  }
  const queries = flat.split(",").map((each) => each.trim());
  return queries.length > 0 && queries.every((each) => MEDIA_TYPE.test(each) || MEDIA_CONDITION.test(each));
};

// Top-level token groups a mode name cannot take, since `<mode>.<name>` would read as a token path: the core roles'
// groups, the palette, the component tokens and `scheme`. A base's own groups (such as Material's `md`) are checked
// once the bases are loaded.
const GROUPS = new Set([...ROLES.map((role) => role.path.split(".")[0]), "palette", COMP, "scheme"]);

// [modes]: `default` names the default mode, which the theme's plain tables describe, and `scheme` is its scheme when
// the base chain does not give one. Every other key is a mode, a table of its own with the media query that selects it.
const readModes = (value: unknown): Theme["modes"] => {
  if (value === undefined) return undefined;
  if (!isTable(value)) return fail('[modes] must be a table, such as default = "night"');
  const { default: first, scheme: firstScheme, ...others } = value;
  if (isTable(firstScheme)) fail('[modes.scheme] is not a mode: a mode is never named "scheme". scheme = "light" or "dark" under [modes] states the default mode\'s scheme');
  if (isTable(first)) fail('[modes.default] is not a mode: a mode is never named "default". Name the default mode with default = "<name>" and give the others tables of their own');
  if (typeof first !== "string" || !NAME.test(first) || first === "default") fail('[modes] needs default = "<mode name>", the mode the theme\'s own tables describe; "default" itself is not a mode name');
  for (const mode of [first, ...Object.keys(others)]) if (GROUPS.has(mode as string)) fail(`the mode name "${mode}" is a token group ([modes.${mode}] would read as a token path in \`<mode>.<name>\`); name the mode otherwise`);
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
    if (!isMediaQueryList(t.media as string)) fail(`[modes.${mode}] media ${JSON.stringify(t.media)} is not a media query list, such as "(prefers-color-scheme: light)" or "screen and (min-width: 40rem)"`);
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

/**
 * The chain a platform's resolution builds on: the platform base's own chain first, then the theme's chain over it,
 * so the theme's colours (and a kit base's) override what the platform fills in, and the platform keeps the tokens
 * only it has. Every other platform base in the theme's chain is left out: a theme that starts from `material` gets
 * none of Material's values in Apple's family. A theme whose chain holds only the platform is unchanged.
 */
export const chainFor = (name: string, bases: BasePart[], platform?: string): BasePart[] => {
  const own = chain(name, bases);
  if (platform === undefined) return own;
  const under = chain(platform, bases);
  return [...under, ...own.filter((base) => !under.includes(base) && !base.platform)];
};

// A platform base the project has: a base marked `platform`.
const platformBase = (name: string, bases: BasePart[], where: string) => {
  const found = bases.find((base) => base.name === name);
  if (!found) fail(`${where} names no base this project has (bases: ${bases.map((base) => base.name).join(", ")})`);
  if (!found!.platform) fail(`${where} names a base that is not a platform base (platform bases: ${bases.filter((base) => base.platform).map((base) => base.name).join(", ") || "none"})`);
};

/** The platforms a theme declares, in the order its tables first name them, each a base the project has. */
export const platformsOf = (theme: Theme, bases: BasePart[]): string[] => {
  const names = [theme.platform, theme.platformComponents ?? {}, ...Object.values(theme.modes ?? {}).flatMap((mode) => [mode.platform, mode.platformComponents ?? {}])]
    .flatMap((table) => Object.keys(table));
  const declared = [...new Set(names)];
  for (const name of declared) platformBase(name, bases, `[platform.${name}]`);
  return declared;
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
  const parts = value.split(".");
  const [mode, name] = parts;
  if (parts.length > 2 && Object.hasOwn(modes, mode)) fail(`[${table}] ${path} = ${JSON.stringify(value)}: a colour of another mode is \`<mode>.<name>\`, two parts`);
  if (parts.length === 2 && Object.hasOwn(modes, mode)) {
    if (!Object.hasOwn(modes[mode], name)) fail(`[${table}] ${path} = ${JSON.stringify(value)}: the mode ${mode} has no palette colour ${name} (its palette: ${Object.keys(modes[mode]).join(", ") || "none"})`);
    return { $type: "color", $value: srgb(modes[mode][name]) };
  }
  return fail(`[${table}] ${path} = ${JSON.stringify(value)} is not a palette colour (palette: ${Object.keys(palette).join(", ") || "none"}), a hex, a px or rem length, or a number`);
};

/** A DTCG 2025.10 resolver document. */
export interface ResolverDocument {
  version: "2025.10";
  name: string;
  sets: Record<string, { sources: TokenTree[]; $extensions?: Record<string, unknown> }>;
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
    if (row.resolved !== undefined && (row.resolved !== true || row.source !== "published" || !row.note)) {
      throw new Error(`base ${base}: its mapping gives ${path} resolved, which is \`resolved: true\` on a published row with a note saying what the platform resolves it to`);
    }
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
export const modesOf = (theme: Theme, chained: BasePart[], optionsOf: (base: BasePart) => Record<string, unknown> = () => ({})): ThemeMode[] => {
  const declaring = chained.findLast((base) => base.modes);
  const declared = typeof declaring?.modes === "function" ? declaring.modes(optionsOf(declaring)) : declaring?.modes;
  const known = Object.keys(declared ?? {});
  for (const name of known) {
    const owner = chained.findLast((base) => base.modes)!.name;
    if (/^\d+$/.test(name)) fail(`the base ${owner} declares a mode named "${name}", a whole number; name a mode with a letter`);
    if (GROUPS.has(name)) fail(`the base ${owner} declares a mode named "${name}", which is a token group; name the mode otherwise`);
  }
  if (!theme.modes) {
    if (!declared || !known.length) fail(`no base in the chain ${chained.map((base) => base.name).join(" → ")} declares its modes, and theme.toml has no [modes]`);
    // A mode the chain declares carries the query of its scheme, so an output can select it.
    return known.map((name, at) => ({ name, scheme: declared![name], ...(at > 0 && { media: `(prefers-color-scheme: ${declared![name]})` }) }));
  }
  return Object.entries(theme.modes).map(([name, tables]) => {
    const scheme = tables.scheme ?? (declared && Object.hasOwn(declared, name) ? declared[name] : undefined);
    if (!scheme) fail(`the mode "${name}" has no scheme: give it scheme = "light" or "dark", or name one of the modes the base chain declares (theme modes: ${Object.keys(theme.modes!).join(", ")}; chain modes: ${known.join(", ") || "none"})`);
    return { name, scheme: scheme!, ...(tables.media && { media: tables.media }) };
  });
};

/** The base chain built for every mode of the theme. */
export interface LoadedBases {
  modes: ThemeMode[];
  /** Each mode's trees, the chain root first. */
  byMode: Record<string, { name: string; tree: TokenTree }[]>;
  /** The bases whose tokens differ between modes, so the document holds a set of theirs for each mode. */
  split: Set<string>;
  /** Each base's mapping table, by base name, as it returned it for the default mode. */
  mappings: Record<string, Mapping>;
}

// Each base in the theme's chain, root first, with the tree it returns for each mode. Together they give every core role a value.
export const loadBases = async (
  theme: Theme, bases: BasePart[], tokensOf: (base: BasePart, mode: ThemeMode) => ReturnType<BasePart["tokens"]>,
  optionsOf: (base: BasePart) => Record<string, unknown> = () => ({}),
  platform?: string,
): Promise<LoadedBases> => {
  const chained = chainFor(theme.base, bases, platform);
  // The theme's modes, whatever the platform: a platform base is asked for each by its scheme only.
  const modes = modesOf(theme, chain(theme.base, bases), optionsOf);
  const byMode: LoadedBases["byMode"] = {};
  const mappings: LoadedBases["mappings"] = {};
  for (const mode of modes) {
    const loaded: { name: string; tree: TokenTree }[] = [];
    for (const base of chained) {
      if (base.name === "theme") fail('a base cannot be named "theme"; the theme\'s own set has that name');
      const result = await tokensOf(base, mode);
      if (!isTable(result) || !isTable(result.tokens)) throw new Error(`base ${base.name}: tokens() must return { tokens }`);
      checkBase(base.name, result.tokens, result.mapping);
      if (result.mapping && mode === modes[0]) mappings[base.name] = result.mapping;
      loaded.push({ name: base.name, tree: result.tokens });
    }
    const missing = ROLES.filter((role) => !loaded.some(({ tree }) => lookup(tree, role.path))).map((role) => role.path);
    if (missing.length) throw new Error(`the base chain ${loaded.map(({ name }) => name).join(" → ")} gives no value to ${missing.join(", ")} in the mode ${mode.name}`);
    for (const { name, tree } of loaded) if (Object.hasOwn(tree, mode.name)) fail(`the mode name "${mode.name}" is a token group the base ${name} sets; name the mode otherwise`);
    byMode[mode.name] = loaded;
  }
  const split = new Set(byMode[modes[0].name].flatMap(({ name }, at) => {
    const trees = modes.map((mode) => JSON.stringify(byMode[mode.name][at].tree));
    return trees.every((tree) => tree === trees[0]) ? [] : [name];
  }));
  return { modes, byMode, split, mappings };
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
  const add = (name: string, tokens: TokenTree, setBy: "theme" | "base" | "input" = "base") => {
    if (Object.hasOwn(sets, name)) fail(`two parts of the build make a set named "${name}": a base, an input and a mode share the names \`<part>\`, \`<part>.<mode>\`, \`theme\` and \`theme.<mode>\`; rename the part`);
    sets[name] = { sources: [tokens], $extensions: { [EXTENSION]: { setBy } } };
  };
  // The component tokens come first in every stack, so a base, an input or the theme overrides any of them.
  for (const { name } of [...byMode[first], ...inputs]) if (name === COMP) fail(`a base or input named "${COMP}" takes the component tokens' set name`);
  add(COMP, componentTree());
  const stack = (mode: string): string[] => [
    COMP,
    ...byMode[first].map(({ name }) => (loaded.split.has(name) ? `${name}.${mode}` : name)),
    ...inputs.filter(({ result }) => result.tokens).map(({ name }) => name),
    "theme", ...(mode === first ? [] : [`theme.${mode}`]),
  ];
  for (const [at, { name }] of byMode[first].entries()) {
    if (!loaded.split.has(name)) add(name, byMode[first][at].tree);
    else for (const mode of modes) add(`${name}.${mode.name}`, byMode[mode.name][at].tree);
  }
  for (const { name, result } of inputs) {
    if (Object.hasOwn(sets, name)) fail(`input "${name}" has the name of a base; a part's name is unique`);
    if (result.tokens) add(name, result.tokens, "input");
  }
  // Each mode's palette: the inputs', the theme's, then its own. A role can name a colour of any mode as `<mode>.<name>`.
  const given = Object.assign({}, ...inputs.map(({ result }) => result.palette), theme.palette) as Record<string, string>;
  const palettes = Object.fromEntries(modes.map(({ name }) => [name, { ...given, ...(theme.modes && Object.hasOwn(theme.modes, name) ? theme.modes[name].palette : {}) }]));
  // One layer of tables over a mode's bases: the theme's own for the first mode, a mode's additions for the others.
  const layer = (mode: string, own: { palette: Record<string, string>; roles: Theme["roles"]; platform: Theme["platform"]; components?: Theme["roles"]; tokens?: Theme["tokens"]; platformComponents?: Theme["platform"] }, at: string) => {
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
    // The theme's own tokens (a kit's spacing, radii, motion): a value is read as a role's is, or a duration, an alias, or
    // a table with a type for what a plain value cannot say. They cannot take a core role's path or the component or palette groups.
    for (const [path, spec] of Object.entries(own.tokens ?? {})) {
      const table = `${at}tokens`;
      if (roleAt(path)) fail(`[${table}] ${path} is a core role; set it under [${at}roles]`);
      if (path === COMP || path.startsWith(`${COMP}.`)) fail(`[${table}] ${path} is a component token; set it under [${at}components]`);
      if (path === "palette" || path.startsWith("palette.")) fail(`[${table}] ${path} is in the palette group, which [${at}palette] makes`);
      const { value, type, description } = typeof spec === "object" ? spec : { value: spec, type: undefined, description: undefined };
      let made: Record<string, unknown>;
      if (typeof value === "string" && ALIAS_VALUE.test(value)) made = { ...(type && { $type: type }), $value: value };
      else if (typeof value === "string" && type !== undefined && LITERAL_TYPES.includes(type)) made = { $type: type, $value: value };
      else if (typeof value === "string" && DURATION.test(value)) {
        const [, amount, unit] = value.match(DURATION)!;
        made = { $type: "duration", $value: { value: Number(amount), unit } };
      } else if (typeof value === "string" || typeof value === "number") made = roleToken(table, path, value, palettes[mode], palettes);
      else if (type === undefined) return fail(`[${table}] ${path} needs a type, since its value is not a string or a number`);
      else made = { $type: type, $value: value };
      if (type !== undefined && made.$type !== undefined && made.$type !== type) fail(`[${table}] ${path} is a ${type}, but its value reads as a ${made.$type}`);
      // A token a base already sets keeps its type: the theme changes the value, not what the value means.
      const held = bases.map(({ name, tree }) => ({ name, found: lookup(tree, path) })).findLast(({ found }) => found?.type !== undefined);
      if (made.$type !== undefined && held && held.found!.type !== made.$type) fail(`[${table}] ${path} is a ${made.$type}, but the base ${held.name} sets it as a ${held.found!.type}`);
      put(roles, path, description ? { ...made, $description: description } : made);
    }
    for (const [name, platformRoles] of Object.entries(own.platform)) {
      const base = bases.find((each) => each.name === name);
      // A platform's tables apply in the resolution that has its base: the platform's own, or a theme that starts from it.
      if (!base) continue;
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
      if (!base) continue;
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
  add("theme", layer(first, { palette: { ...given }, roles: theme.roles, platform: theme.platform, components: theme.components, tokens: theme.tokens, platformComponents: theme.platformComponents }, ""), "theme");
  for (const mode of modes.slice(1)) {
    add(`theme.${mode.name}`, layer(mode.name, theme.modes && Object.hasOwn(theme.modes, mode.name) ? theme.modes[mode.name] : { palette: {}, roles: {}, platform: {} }, `modes.${mode.name}.`), "theme");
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

// What a mode's resolved tokens must be: a scheme that matches the colours, and every contrast pair the roles and the
// drawn components need. A mode that breaks either fails, naming it, the pair and the ratio.
const problemsIn = (mode: ThemeMode, tokens: Token[], components: Token[]): string[] => {
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  const problems: string[] = [];
  // A colour the checks read must be opaque and in a shape with a hex; one that is not cannot be held to a ratio, so it fails.
  const measured = (path: string) => {
    const hex = hexOf(byPath.get(path));
    if (!hex) problems.push(`${path} is not an opaque colour, so no ratio can be measured for it`);
    return hex;
  };
  const [surface, text] = [measured("color.surface.default"), measured("color.text.default")];
  if (surface && text) {
    const actual: Scheme = luminance(surface) < luminance(text) ? "dark" : "light";
    if (actual !== mode.scheme) {
      problems.push(`its scheme is ${mode.scheme}, but color.surface.default (${surface}) is ${actual === "dark" ? "darker" : "lighter"} than color.text.default (${text}); state scheme = "${actual}" for it: under [modes] beside default = "<name>" for the default mode, or in [modes.${mode.name}] for another`);
    }
  }
  const seen = new Set(["color.surface.default", "color.text.default"]);
  for (const role of ROLES) {
    if (!role.contrast) continue;
    const fg = seen.has(role.path) ? hexOf(byPath.get(role.path)) : (seen.add(role.path), measured(role.path));
    for (const on of role.contrast.on) {
      const bg = seen.has(on) ? hexOf(byPath.get(on)) : (seen.add(on), measured(on));
      const reads = fg && bg ? contrast(fg, bg) : undefined;
      if (reads !== undefined && reads < role.contrast.ratio) problems.push(`${role.path} (${fg}) reads ${reads.toFixed(2)}:1 on ${on} (${bg}), below the ${role.contrast.ratio}:1 it needs`);
    }
  }
  return [...problems, ...contrastProblems(tokens, components)];
};

// The document's permutations: one per context of its mode modifier, the default first, or one with no input when it
// has none, each with its mode (`modes` says which, by name). Each is the sources of its sets merged in resolution order.
// shortcut: reads only references to its own sets and modifiers with inline sources, which is all compile() writes;
// read file references and more modifiers when the dial lands (task 13).
export const apply = (document: ResolverDocument, modes: ThemeMode[], platform?: string): Permutation[] => {
  const layersOf = (refs: { $ref: string }[]) => refs.flatMap(({ $ref }) => {
    const name = $ref.match(/^#\/sets\/([^/]+)$/)?.[1];
    const set = name === undefined || !Object.hasOwn(document.sets, name) ? undefined : document.sets[name];
    if (!set) throw new Error(`resolver: ${$ref} is not one of this document's sets`);
    const kind = (set.$extensions?.[EXTENSION] as { setBy?: string } | undefined)?.setBy;
    return set.sources.map((tree) => ({ tree, file: `set ${name}`, kind, set: name }));
  });
  const permutationOf = (input: Record<string, string>, mode: ThemeMode | undefined, layers: { tree: TokenTree; file: string; kind?: string; set?: string }[]): Permutation => {
    if (!mode) throw new Error(`resolver: the mode ${JSON.stringify(input.mode)} is not one of the theme's modes (${modes.map((each) => each.name).join(", ")})`);
    const tokens = resolve(layers).map(({ path, segments, type, raw, alias, description, extensions, setBy, set }) =>
      ({ path, segments, type, value: raw, ...(alias && { alias }), ...(description && { description }), ...(extensions && { extensions }), setBy, set }) as Token);
    const permutation = { input, mode, tokens: tokens.filter((token) => !isComponentToken(token)), components: tokens.filter(isComponentToken) };
    const broken = problemsIn(mode, permutation.tokens, permutation.components);
    if (broken.length) throw new Error(`the mode "${mode.name}"${platform ? ` of the platform ${platform}` : ""} does not hold:\n${broken.join("\n")}`);
    return permutation;
  };
  const modifier = document.resolutionOrder.length === 1 ? document.resolutionOrder[0].$ref.match(/^#\/modifiers\/([^/]+)$/)?.[1] : undefined;
  if (modifier === undefined) return [permutationOf({}, modes[0], layersOf(document.resolutionOrder))];
  const contexts = document.modifiers && Object.hasOwn(document.modifiers, modifier) ? document.modifiers[modifier].contexts : undefined;
  if (!contexts) throw new Error(`resolver: ${document.resolutionOrder[0].$ref} is not one of this document's modifiers`);
  return Object.entries(contexts).map(([context, refs]) => permutationOf({ [modifier]: context }, modes.find((each) => each.name === context), layersOf(refs)));
};

/** The theme's resolutions: its document applied to its modes. */
export const permutationsOf = (theme: Theme, loaded: LoadedBases, inputs: { name: string; result: InputResult }[] = [], platform?: string): Permutation[] => {
  try { return apply(compile(theme, loaded, inputs), loaded.modes, platform).map((each) => (platform ? { ...each, platform } : each)); }
  catch (error) { throw inPlatform(error, platform); }
};

// An error inside a platform's family says which platform, unless it already does.
const inPlatform = (error: unknown, platform: string | undefined) => {
  const message = (error as Error).message;
  if (platform === undefined || message.includes(`the platform ${platform}`)) return error;
  return new Error(`in the platform ${platform}: ${message}`, { cause: error });
};

/** What a build resolves: the theme's own resolutions, and one family for each platform it declares or an output needs. */
export interface Resolved {
  modes: ThemeMode[];
  permutations: Permutation[];
  platforms: Record<string, PlatformResolution>;
}

// Every [tokens] path of the theme, by the table it is in.
const tokenPaths = (theme: Theme): [string, string][] => [
  ...Object.keys(theme.tokens ?? {}).map((path): [string, string] => ["tokens", path]),
  ...Object.entries(theme.modes ?? {}).flatMap(([mode, tables]) => Object.keys(tables.tokens ?? {}).map((path): [string, string] => [`modes.${mode}.tokens`, path])),
];

/**
 * Every resolution of the theme. The theme's own is the platform-free family (the chain it starts from). Each platform
 * its tables declare, and each an output part needs (`platform`), is a family of its own: the theme's modes, each with the
 * platform's base under the theme's chain and the theme's tables over both, and that platform's own tables
 * (`[platform.<name>.*]`, a mode's too) applied to it alone. Platforms are separate documents, not a second modifier: a
 * modifier cannot read another's contexts (§4.1.5.1), and a platform base's values depend on the mode's scheme, which it
 * is asked for and nothing else. The dial (task 13) is alias-only over them.
 */
export const resolveAll = async (
  theme: Theme, bases: BasePart[], tokensOf: (base: BasePart, mode: ThemeMode) => ReturnType<BasePart["tokens"]>,
  optionsOf: (base: BasePart) => Record<string, unknown>, inputs: { name: string; result: InputResult }[], needed: { output: string; platform: string }[] = [],
): Promise<Resolved> => {
  const platforms = platformsOf(theme, bases);
  for (const { output, platform } of needed) {
    platformBase(platform, bases, `the output ${output} needs the platform ${platform}, which`);
    if (!platforms.includes(platform)) platforms.push(platform);
  }
  const own = await loadBases(theme, bases, tokensOf, optionsOf);
  const resolved: Resolved = { modes: own.modes, permutations: permutationsOf(theme, own, inputs), platforms: {} };
  for (const name of platforms) {
    const loaded = await loadBases(theme, bases, tokensOf, optionsOf, name).catch((error) => { throw inPlatform(error, name); });
    // A path the platform's base sets is the platform's to set, in its own tables: [tokens] is for the theme's own tokens.
    const held = loaded.modes.map((mode) => loaded.byMode[mode.name].find((each) => each.name === name)).filter((each) => each !== undefined);
    for (const [table, path] of tokenPaths(theme)) {
      if (held.some((each) => lookup(each!.tree, path))) fail(`[${table}] ${path} is a token of the platform base ${name}; set it under [${table.replace(/tokens$/, "")}platform.${name}.roles]`);
    }
    resolved.platforms[name] = { permutations: permutationsOf(theme, loaded, inputs, name), mapping: loaded.mappings[name] ?? {} };
  }
  return resolved;
};
