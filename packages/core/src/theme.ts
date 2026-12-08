// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// theme.toml in, resolved tokens out, through one DTCG 2025.10 resolver document
// (https://www.designtokens.org/tr/2025.10/resolver/). The theme starts from a base, and a base may start from
// another; each base in the chain is one set, the theme's palette and roles the last. The resolution order is the
// chain root first, then the theme, so each layer overrides the one before it. [roles] sets core roles
// (roles.ts); [system.<name>.roles] sets the roles base <name> has of its own, such as Material's md.sys.*.
// The component spec's tokens (components.ts) are the set `comp`, first in every mode's stack, so a base, an input or
// the theme overrides them. [components] sets them, and [system.<name>.components] sets the component tokens base
// <name> has of its own; a mode's tables hold both too. [fonts] sets the faces, [derived] computes colours that join
// each mode's palette, and [contrast] names the exceptions to a role pair's floor. A theme may start from a kit, another
// theme.toml, whose tables lie under its own.
import { existsSync, realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve as resolvePath } from "node:path";
import { leaves } from "./paths.mjs";
import { LENGTH } from "./css.ts";
import type { BasePart, ContrastException, ContrastPair, InputPart, InputResult, Mapping, OptionsOf, OptionsSchema, Permutation, Problem, Scheme, SystemResolution, Source, ThemeMode, Token, TokenTree } from "./addon.ts";
import { contrast, luminance, mix, srgb, textSafe } from "./color.mjs";
import { Hct, argbFromHex, hexFromArgb } from "@material/material-color-utilities";
import { componentTokens, componentTree, contrastProblems, type FoundProblem, hexOf, isComponentToken, type Measured, PROPERTIES } from "./components.ts";
import { resolve } from "./resolve.mjs";
import { ROLES, roleAt } from "./roles.ts";

export const THEME = "theme.toml";
/** The built-in design system: the foundation of a theme whose chain holds no platform base, and the base that roots every chain. */
export const TARTAN = "tartan";
/** The seeded Tartan base, which a project with the scheme addon builds its foundation on instead of `tartan`. */
const SEEDED_BASE = "scheme";
/** The foundation names Tartan had before, each refused with the line to write instead. */
const RETIRED_FOUNDATIONS = ["breacan", "neutral"];
const KEYS = ["name", "foundation", "theme", "modes", "palette", "roles", "fonts", "components", "tokens", "derived", "contrast", "system"];
const MODE_KEYS = ["media", "scheme", "palette", "roles", "components", "tokens", "derived", "system"];
// [fonts]: each face and the role it sets. A face is a family or a list of them, the fallbacks after it.
const FONTS: Record<string, string> = { body: "font.body", display: "font.display", mono: "font.mono", icon: "icon.set" };
const CONTRAST_KEYS = ["fg", "bg", "min", "why"];
const CONTRAST_TABLES = ["exceptions", "pairs"];
const SCHEMES = ["light", "dark"];
/** The key of the resolver extension that carries each mode's scheme and media query. */
export const EXTENSION = "com.kickinrad.breacan";
const SYSTEM_KEYS = ["roles", "components"];
const COMP = "comp";
const SOURCES = ["published", "derived", "judged", "kept"];
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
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
  /** Whether theme.toml states its `name`; `name` is `theme` when it does not. */
  named?: boolean;
  /** `foundation`, as this file states it: "tartan" or a base part's name. A kit's lies in its own file. */
  foundation?: string;
  /** A foundation the kits it starts from declare, other than "tartan": the one that stands when the theme names none and its chain holds no platform base. */
  inherited?: string;
  /** The base parts the theme starts from, in order, later over earlier: its foundation's, then each theme's (a kit's) own. */
  base: string | string[];
  /** Named raw colours, as #rrggbb. */
  palette: Record<string, string>;
  /** Role paths to the values theme.toml gives them. */
  roles: Record<string, string | number>;
  /** Each [system.<name>.roles]: a base's own role paths to their values, by base name. */
  platform: Record<string, Record<string, string | number>>;
  /** Component token paths to the values theme.toml gives them. */
  components?: Record<string, string | number>;
  /** The theme's own tokens, by path: a kit's spacing, radii, motion. They join the resolution, in every output. */
  tokens?: Record<string, TokenSpec>;
  /** Each [system.<name>.components]: a base's own component token paths to their values, by base name. */
  platformComponents?: Record<string, Record<string, string | number>>;
  /** [fonts]: each face (body, display, mono) as its families, fallbacks last, and icon, the icon set's name. */
  fonts?: Record<string, string | string[]>;
  /** [derived]: colours computed from the palette or the theme's roles, by name, in the order they are computed. */
  derived?: Record<string, DerivedRule>;
  /** [contrast.exceptions]: each named exception to a role pair's floor. One with no `why` is pending and lowers nothing. */
  contrast?: Record<string, HeldException>;
  /** [[contrast.pairs]]: the colour pairs the theme requires, beside the roles' own. */
  pairs?: ContrastPair[];
  /** The kit exceptions this file drops (`drop = true`): read, then applied by the kit merge. */
  drops?: string[];
  /** The kit each exception came from, by name, when a kit gave it. */
  exceptionKits?: Record<string, string>;
  /** Each kit pair the theme lowers, with the kit's min and the theme's why. */
  lowered?: LoweredPair[];
  /** The kits the theme starts from, nearest first: each one's theme.toml, from the root. */
  kits?: string[];
  /** The same kits in the order their tables lie, each over the ones before: each after the kits it starts from, and a later entry after an earlier one. */
  layers?: string[];
  /** Each kit's `name`, by its theme.toml's path from the root. */
  kitNames?: Record<string, string>;
  /** Each token path the theme's tables set, to the theme.toml that set it: the plain tables under "", each mode's under its name. */
  origins?: Origins;
  /**
   * The theme's modes, the default first; unset for a theme that takes its base chain's. The default mode's own
   * palette, roles and platform roles are the theme's plain tables, so its entry holds only what a mode states.
   */
  modes?: Record<string, ModeTables>;
}
/** By mode ("" for the plain tables), each token path a theme.toml sets, to that file's path from the root. */
export type Origins = Record<string, Record<string, string>>;
/** A kit's required pair that a theme lowers: the kit's min (`from`), the theme's, the kit, and why. */
export interface LoweredPair { fg: string; bg: string; min: number; from: number; kit: string; why: string }
/**
 * A [derived] colour: another colour by name (an alias), or one computed from colours. Each colour it reads is a palette
 * name, an earlier derived name, `<mode>.<name>`, a hex, or a role the theme sets in [roles] or [system.<name>.roles].
 */
export type DerivedRule =
  | string
  | { tint: string; over: string; amount: number }
  | { best: string[]; on: string[] }
  | { text: string; toward: string; on: string[]; ratio?: number };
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
  /** What the mode computes otherwise: a [derived] entry here replaces the default mode's of that name in this mode. */
  derived?: Record<string, DerivedRule>;
}
/** A `[tokens]` entry: a value, or a table with the value and what the value alone cannot say. */
export type TokenSpec = string | number | { value: unknown; type?: string; description?: string };

const isTable = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
/** An error in what theme.toml says, as distinct from a failure of the code that reads it. */
export class ThemeError extends Error {}
const fail: (message: string) => never = (message) => { throw new ThemeError(`theme.toml: ${message}`); };

// TOML nests a dotted key (color.surface.default = …) into tables; a role is the path down to a value.
const flatten = (table: Record<string, unknown>, at: string[] = []): [string, unknown][] => Object.entries(table).flatMap(([key, value]) =>
  isTable(value) ? flatten(value, [...at, key]) : [[[...at, key].join("."), value] as [string, unknown]]);

/**
 * A project's theme.toml, with each kit it starts from. `foundation` names a base part, and `theme` names a kit: a
 * theme.toml by its path from this file (`../design/theme.toml`), or an installed package that exports one
 * (`<package>/theme.toml`). A kit's tables lie under the theme's own, and its own foundation continues the chain.
 * `bases` are the project's base parts.
 */
export const readTheme = async (root: string, file: string, bases?: string[], seen: string[] = [], scope = projectScope(root), reads: ThemeReads = new Map()): Promise<Theme> => {
  const { theme: own, entries, first } = await readThemeFile(root, file, bases, scope, reads);
  if (!entries.some((entry) => entry.kit)) {
    if (own.drops?.length) fail(`the ${own.drops[0]} exception is dropped, but the theme starts from no kit`);
    return own;
  }
  // Each entry in order, later over earlier: the foundation's base part joins the chain; a kit joins its own base parts
  // and lays its tables over the kits before it.
  const parts: string[] = [];
  const files: string[] = [];
  const layers: string[] = [];
  const names: Record<string, string> = {};
  let under: Theme | undefined;
  let last = "";
  for (const { name, kit } of entries) {
    if (!kit) { parts.push(name); continue; }
    if ([file, ...seen].includes(kit.path)) fail(`the kit ${kit.path} starts from itself (${[...seen, file, kit.path].join(" → ")})`);
    let read: Theme;
    try { read = await readTheme(root, kit.path, bases, [...seen, file], kit.scope, reads); }
    catch (error) { throw new Error(`the kit ${kit.path}: ${(error as Error).message.replace(/^theme\.toml: /, "")}`, { cause: error }); }
    parts.push(...[read.base].flat());
    files.push(kit.path, ...(read.kits ?? []));
    layers.push(...(read.layers ?? []), kit.path);
    Object.assign(names, { [kit.path]: read.name }, read.kitNames);
    const [before, now] = [under?.modes && Object.keys(under.modes)[0], read.modes && Object.keys(read.modes)[0]];
    if (before && now && before !== now) fail(`the kit ${kit.path} describes the default mode "${now}", but the kit ${last} before it describes "${before}"; a later kit keeps the default mode`);
    under = under ? overKit(under, read, read.modes && Object.keys(read.modes)[0], kit.path) : read;
    last = kit.path;
  }
  const unique = [...new Set(parts)];
  return { ...overKit(under!, own, first, last), kits: [...new Set(files)], layers: [...new Set(layers)], kitNames: names, base: unique.length === 1 ? unique[0]! : unique };
};

// Whether `path` is `dir` or inside it.
const inside = (path: string, dir: string) => {
  const at = relative(dir, path);
  return at === "" || !leaves(at);
};

// Where a kit named by path may lie, as real paths: the project and the git repository that holds it.
const projectScope = (root: string): string[] => {
  const real = realpathSync(root);
  for (let dir = real; ; dir = dirname(dir)) {
    if (existsSync(join(dir, ".git"))) return [real, dir];
    if (dirname(dir) === dir) return [real];
  }
};

/**
 * The kit a theme's `theme` names, as its theme.toml's path from the root, with the folders a kit it names by path may
 * lie in. A path kit lies, by its real path, inside `scope`: the project or its git
 * repository for the project's own files, the package for a package's. A package kit resolves from the folder of the
 * file that names it, as Node and Bun resolve an import, so a package's own theme is that package's dependency.
 */
const kitOf = (root: string, file: string, base: string, scope: string[], bases?: string[]): { path: string; scope: string[] } => {
  const fromRoot = (path: string) => relative(root, path).split("\\").join("/");
  const from = dirname(resolvePath(root, file));
  if (isAbsolute(base)) fail(`theme names the kit ${base} by an absolute path; name it from this file, such as "../design/theme.toml"`);
  if (/^\.{1,2}\//.test(base) || base.endsWith(".toml")) {
    const path = resolvePath(from, base);
    if (!existsSync(path)) fail(`theme names the kit ${base}, which is not there (${fromRoot(path)})`);
    if (!scope.some((dir) => inside(realpathSync(path), dir))) fail(`theme names the kit ${base}, which lies outside ${scope.length > 1 ? "the project and its git repository" : "its package"} (${realpathSync(path)}); a kit from elsewhere is an installed package`);
    return { path: fromRoot(path), scope };
  }
  if (bases?.includes(base)) fail(`theme names "${base}", which is a foundation, not a kit: write foundation = "${base}", and name a kit with theme = "../design/theme.toml"`);
  let path: string;
  try { path = Bun.resolveSync(`${base}/theme.toml`, from); }
  catch { return fail(`theme "${base}" is not a kit this project has: name a kit by its theme.toml's path, such as "../design/theme.toml", or by an installed package that exports "./theme.toml"`); }
  // The package's folder: the nearest one up from its theme.toml with a package.json.
  let pkg = dirname(path);
  while (!existsSync(join(pkg, "package.json")) && dirname(pkg) !== pkg) pkg = dirname(pkg);
  return { path: fromRoot(path), scope: [realpathSync(pkg)] };
};

// A theme over the kit it starts from: the kit's tables under the theme's own, table by table and mode by mode, and the
// kit's base as the theme's. The theme keeps its own name and file.
const overKit = (kit: Theme, own: Theme, first: string | undefined, path: string): Theme => {
  const merge = <T>(under: Record<string, T> = {}, over: Record<string, T> = {}) => ({ ...under, ...over });
  const byPlatform = (under: Theme["platform"] = {}, over: Theme["platform"] = {}) =>
    Object.fromEntries([...new Set([...Object.keys(under), ...Object.keys(over)])].map((name) => [name, merge(under[name], over[name])]));
  let modes: Theme["modes"];
  if (own.modes && !kit.modes) {
    // The kit has no modes, so the theme's own must stand alone: a default, and each other mode's query.
    if (first === undefined) fail(NO_DEFAULT);
    for (const [name, tables] of Object.entries(own.modes)) if (name !== first && !tables.media) fail(needsMedia(name));
    modes = own.modes;
  } else if (kit.modes && own.modes) {
    const kitDefault = Object.keys(kit.modes)[0];
    if (first !== undefined && first !== kitDefault) fail(`the default mode is "${first}", but the kit ${path} describes the mode "${kitDefault}" with its own tables; a theme on a kit keeps its default mode`);
    for (const name of Object.keys(own.modes)) {
      if (name === kitDefault && first === undefined) fail(`the mode ${name} is the kit's default mode; its tables are the theme's plain palette and roles`);
      if (!Object.hasOwn(kit.modes, name) && !own.modes[name].media) fail(needsMedia(name));
    }
    modes = {};
    for (const name of [...new Set([...Object.keys(kit.modes), ...Object.keys(own.modes)])]) {
      const [under, over] = [kit.modes[name], own.modes[name]];
      if (!under || !over) { modes[name] = (under ?? over)!; continue; }
      modes[name] = {
        ...under, ...(over.media && { media: over.media }), ...(over.scheme && { scheme: over.scheme }),
        palette: merge(under.palette, over.palette), roles: merge(under.roles, over.roles), platform: byPlatform(under.platform, over.platform),
        components: merge(under.components, over.components), tokens: merge(under.tokens, over.tokens),
        platformComponents: byPlatform(under.platformComponents, over.platformComponents), derived: merge(under.derived, over.derived),
      };
    }
  } else modes = kit.modes;
  const inherited = [own.foundation, own.inherited, kit.foundation, kit.inherited].find((each) => each !== undefined && each !== TARTAN);
  return {
    file: own.file, name: own.name, ...(own.named && { named: true }), base: kit.base, ...(own.foundation !== undefined && { foundation: own.foundation }), ...(inherited !== undefined && { inherited }),
    palette: merge(kit.palette, own.palette), roles: merge(kit.roles, own.roles), platform: byPlatform(kit.platform, own.platform),
    components: merge(kit.components, own.components), tokens: merge(kit.tokens, own.tokens), platformComponents: byPlatform(kit.platformComponents, own.platformComponents),
    fonts: merge(kit.fonts, own.fonts), derived: merge(kit.derived, own.derived), ...contrastOver(kit, own, path),
    kits: [path, ...(kit.kits ?? [])], ...(modes && { modes }),
    origins: Object.fromEntries([...new Set([...Object.keys(kit.origins ?? {}), ...Object.keys(own.origins ?? {})])].map((mode) => [mode, merge(kit.origins?.[mode], own.origins?.[mode])])),
  };
};

// The kit's contrast tables under the theme's: an exception of the theme's replaces the kit's of that name, or drops it
// with `drop = true`, and a pair of the theme's replaces the kit's of the same fg and bg.
// A theme may raise a kit's pair freely; lowering one needs a why, and the build lists it as it lists an exception.
const contrastOver = (kit: Theme, own: Theme, path: string) => {
  const exceptions = { ...kit.contrast };
  const exceptionKits: Record<string, string> = Object.fromEntries(Object.keys(exceptions).map((name) => [name, kit.exceptionKits?.[name] ?? path]));
  for (const name of own.drops ?? []) {
    if (!Object.hasOwn(exceptions, name)) fail(`the ${name} exception is dropped, but the kit ${path} does not have it (its exceptions: ${Object.keys(exceptions).join(", ") || "none"})`);
    delete exceptions[name];
    delete exceptionKits[name];
  }
  for (const name of Object.keys(own.contrast ?? {})) delete exceptionKits[name];
  Object.assign(exceptions, own.contrast);
  const ownPairs = own.pairs ?? [];
  const lowered = (kit.lowered ?? []).filter((pair) => !ownPairs.some((each) => each.fg === pair.fg && each.bg === pair.bg));
  for (const pair of ownPairs) {
    const under = kit.pairs?.find((each) => each.fg === pair.fg && each.bg === pair.bg);
    if (!under || pair.min >= under.min) continue;
    if (!pair.why) fail(`the required pair ${pair.fg} on ${pair.bg} lowers the kit ${path}'s ${under.min}:1 to ${pair.min}:1, so it needs why`);
    lowered.push({ fg: pair.fg, bg: pair.bg, min: pair.min, from: under.min, kit: path, why: pair.why! });
  }
  const pairs = [...(kit.pairs ?? []).filter((pair) => !ownPairs.some((each) => each.fg === pair.fg && each.bg === pair.bg)), ...ownPairs];
  return { contrast: exceptions, pairs, exceptionKits, lowered };
};

// How to be rid of an exception that excepts nothing: drop a kit's, remove the theme's own.
const removeHint = (theme: Theme, name: string) => {
  const kit = theme.exceptionKits?.[name];
  return kit ? `it is the kit ${kit}'s, so drop it with drop = true in the ${name} exception` : "remove it";
};

/** The bytes of each theme.toml a read took, by its path from the root, so a caller parses, and hashes, what it read. */
export type ThemeReads = Map<string, Buffer>;

/** A theme.toml's text: the bytes `reads` holds for it, else read once from disk and kept there. */
export const themeText = async (root: string, file: string, reads: ThemeReads): Promise<string> => {
  if (!reads.has(file)) {
    try { reads.set(file, await readFile(join(root, file))); }
    catch (error) { throw new Error(`${file}: ${(error as NodeJS.ErrnoException).code === "ENOENT" ? "not found; run breacan init" : (error as Error).message}`, { cause: error }); }
  }
  return reads.get(file)!.toString("utf8");
};

// One theme.toml, read and checked, with the kit its base names, if any. A theme on a kit may leave out what the kit's
// modes state; `first` is the default mode it names.
const readThemeFile = async (root: string, file: string, bases: string[] | undefined, scope: string[], reads: ThemeReads): Promise<{ theme: Theme; entries: { name: string; kit?: { path: string; scope: string[] } }[]; first?: string }> => {
  const text = await themeText(root, file, reads);
  let toml: unknown;
  try { toml = Bun.TOML.parse(text); }
  catch (error) { return fail(`not valid TOML (${(error as Error).message})`); }
  if (!isTable(toml)) return fail("not a table");
  if (toml.base !== undefined) fail('base is gone: name the foundation with foundation = "tartan", "material" or another base the project has, and the kit with theme = "../design/theme.toml" (a list layers several)');
  refuseOldTable("", toml.platform);
  for (const key of Object.keys(toml)) if (!KEYS.includes(key)) fail(`unknown key "${key}" (expected ${KEYS.join(", ")})`);
  const name = toml.name ?? "theme";
  if (typeof name !== "string" || !NAME.test(name)) fail(`name ${JSON.stringify(name)} must be letters, digits, "-" or "_"`);
  const foundation = readFoundation(toml.foundation, bases);
  // The foundation's base part roots the chain, and each theme (a kit) lies over it. A project that seeds its colours
  // (the scheme addon) lays the seeded base over its foundation, as Tartan or a platform's.
  const parts = [...(foundation !== undefined && foundation !== TARTAN ? [foundation] : []), ...(bases?.includes(SEEDED_BASE) ? [SEEDED_BASE] : [])];
  if (!parts.length) parts.push(TARTAN);
  const given = toml.theme;
  const stated = given === undefined ? [] : Array.isArray(given) ? given : [given];
  if (given !== undefined && (!stated.length || stated.some((each) => typeof each !== "string" || !each))) fail('theme must name a kit by its theme.toml\'s path or an installed package, or list them in order, such as ["../brand/theme.toml", "../app/theme.toml"]');
  const base = parts.length === 1 ? parts[0]! : parts;
  const entries = [...parts.map((name) => ({ name, kit: undefined as { path: string; scope: string[] } | undefined })), ...(stated as string[]).map((name) => ({ name, kit: kitOf(root, file, name, scope, bases) }))];
  const read = readModes(toml.modes, entries.some((entry) => entry.kit));
  const modes = read?.modes;
  const systems = readSystems("system", toml.system);
  const theme: Theme = {
    file, name: name as string, ...(toml.name !== undefined && { named: true }), base, ...(foundation !== undefined && { foundation }), palette: readPalette("palette", toml.palette), roles: readRoles("roles", toml.roles), platform: systems.roles,
    components: readRoles("components", toml.components), tokens: readTokens("tokens", toml.tokens), platformComponents: systems.components,
    fonts: readFonts(toml.fonts), derived: readDerived("derived", toml.derived), ...readContrast(toml.contrast), ...(modes && { modes }),
  };
  theme.origins = originsOf(theme);
  return { theme, entries, ...(read?.first !== undefined && { first: read.first }) };
};

// `foundation`: "tartan", or the name of a base part. Whether that part is a platform base is checked once the parts
// are known (foundationOf), since a theme read without them takes any name that is not a path as a base part.
const readFoundation = (value: unknown, bases?: string[]) => {
  if (value === undefined) return undefined;
  if (typeof value !== "string" || !value) fail(`foundation must name one, "${TARTAN}" or a base such as "material", not ${JSON.stringify(value)}`);
  if (RETIRED_FOUNDATIONS.includes(value)) fail(`foundation "${value}" is gone: the built-in design system is Tartan now; write foundation = "${TARTAN}"`);
  if (value === SEEDED_BASE) fail(`foundation "${value}" is Tartan's seeded base, not a foundation; write foundation = "${TARTAN}"`);
  if (value !== TARTAN && bases && !bases.includes(value as string)) fail(`foundation "${value}" is not one this project has; name "${TARTAN}", or add the addon that gives "${value}"`);
  return value as string;
};

// Each token path one theme.toml's tables set, to that file: a palette or [derived] colour as palette.<name>, a face
// of [fonts] as its role, a text style's field as <style>.<field>, and every other table's paths as they are, a
// platform base's own included, since the theme's family has them when that base is in its chain.
const originsOf = (theme: Theme): Origins => {
  const pathsOf = (tables: Pick<ModeTables, "palette" | "roles" | "platform" | "components" | "tokens" | "platformComponents" | "derived">) => [
    ...[...Object.keys(tables.palette), ...Object.keys(tables.derived ?? {})].map((name) => `palette.${name}`),
    ...Object.keys(tables.roles), ...Object.keys(tables.components ?? {}), ...Object.keys(tables.tokens ?? {}),
    ...[...Object.values(tables.platform), ...Object.values(tables.platformComponents ?? {})].flatMap((table) => Object.keys(table)),
  ];
  const own = (paths: string[]) => Object.fromEntries(paths.map((path) => [path, theme.file]));
  return {
    "": own([...pathsOf(theme), ...Object.keys(theme.fonts ?? {}).map((key) => FONTS[key]!)]),
    ...Object.fromEntries(Object.entries(theme.modes ?? {}).map(([mode, tables]) => [mode, own(pathsOf(tables))])),
  };
};

// [fonts]: body, display and mono are each a family or a list of families, the fallbacks after it; icon is the icon set's name.
const readFonts = (value: unknown) => {
  if (value !== undefined && !isTable(value)) fail('the fonts setting must be a table, such as body = ["Inter", "sans-serif"]');
  const fonts: Record<string, string | string[]> = {};
  for (const [key, face] of Object.entries((value ?? {}) as Record<string, unknown>)) {
    if (!Object.hasOwn(FONTS, key)) fail(`the fonts setting has an unknown key "${key}" (expected ${Object.keys(FONTS).join(", ")})`);
    const families = key === "icon" ? [face] : Array.isArray(face) ? face : [face];
    if (!families.length || families.some((each) => typeof each !== "string" || !each.trim())) {
      fail(key === "icon" ? `the fonts setting icon must be the icon set's name, such as "Material Symbols Outlined"` : `the fonts setting ${key} must be a family or a list of families, such as ["Inter", "sans-serif"]`);
    }
    fonts[key] = face as string | string[];
  }
  return fonts;
};

// [derived]: each name a colour, or a table that computes one. `on` takes a colour or a list of them.
const DERIVED_KINDS: Record<string, string[]> = { tint: ["tint", "over", "amount"], best: ["best", "on"], text: ["text", "toward", "on", "ratio"] };
const readDerived = (table: string, value: unknown) => {
  if (value !== undefined && !isTable(value)) fail(`${table} must be a table`);
  const derived: Record<string, DerivedRule> = {};
  const colour = (where: string, each: unknown) => { if (typeof each !== "string" || !each) fail(`${table} ${where} must name a colour`); return each as string; };
  const colours = (where: string, each: unknown) => {
    const list = Array.isArray(each) ? each : [each];
    if (!list.length) fail(`${table} ${where} must name a colour or a list of colours`);
    return list.map((one, at) => colour(`${where}[${at}]`, one));
  };
  for (const [name, rule] of Object.entries((value ?? {}) as Record<string, unknown>)) {
    if (!NAME.test(name)) fail(`${table} "${name}" is not a valid name`);
    if (typeof rule === "string") { derived[name] = colour(name, rule); continue; }
    if (!isTable(rule)) fail(`${table} ${name} must be a colour, or a table with tint, best or text`);
    const kinds = Object.keys(DERIVED_KINDS).filter((kind) => Object.hasOwn(rule as object, kind));
    if (kinds.length !== 1) fail(`${table} ${name} needs one of tint (a colour over another), best (the colour that reads best on a fill) or text (a colour mixed until it reads)`);
    const [kind] = kinds;
    for (const key of Object.keys(rule as object)) if (!DERIVED_KINDS[kind].includes(key)) fail(`${table} ${name} has an unknown key "${key}" (a ${kind} takes ${DERIVED_KINDS[kind].join(", ")})`);
    const r = rule as Record<string, unknown>;
    if (kind === "tint") {
      if (typeof r.amount !== "number" || !(r.amount > 0 && r.amount < 1)) fail(`${table} ${name} amount must be a fraction between 0 and 1, the share of tint over the colour`);
      derived[name] = { tint: colour(`${name}.tint`, r.tint), over: colour(`${name}.over`, r.over), amount: r.amount as number };
    } else if (kind === "best") {
      if (!Array.isArray(r.best) || !r.best.length) fail(`${table} ${name} best must list the colours to choose from`);
      derived[name] = { best: colours(`${name}.best`, r.best), on: colours(`${name}.on`, r.on) };
    } else {
      if (r.ratio !== undefined && (typeof r.ratio !== "number" || !(r.ratio >= 1))) fail(`${table} ${name} ratio must be a contrast ratio, 1 or more`);
      derived[name] = { text: colour(`${name}.text`, r.text), toward: colour(`${name}.toward`, r.toward), on: colours(`${name}.on`, r.on), ...(r.ratio !== undefined && { ratio: r.ratio as number }) };
    }
  }
  return derived;
};

// [contrast]: each [contrast.exceptions.<name>] lowers one role pair's floor, fg on bg, to min, and says why, or drops a
// kit's exception of that name; each [[contrast.pairs]] entry is a pair the theme requires to read at min.
const readContrast = (value: unknown) => {
  if (value === undefined) return {};
  if (!isTable(value)) fail("the contrast setting must be a table, with named exceptions and required pairs");
  for (const key of Object.keys(value as object)) {
    if (!CONTRAST_TABLES.includes(key)) fail(`the contrast setting has an unknown key "${key}" (expected ${CONTRAST_TABLES.join(", ")}): an exception is named under exceptions, a required pair is listed under pairs`);
  }
  const { exceptions: given = {}, pairs: listed = [] } = value as Record<string, unknown>;
  if (!isTable(given)) fail("the contrast exceptions must be a table of named exceptions, such as teal-label");
  if (!Array.isArray(listed)) fail("the contrast pairs must be a list of tables");
  const ratio = (where: string, min: unknown, what: string) => { if (typeof min !== "number" || !(min >= 1)) fail(`${where} min must be ${what}, 1 or more`); };
  const exceptions: Record<string, HeldException> = {};
  const drops: string[] = [];
  for (const [name, each] of Object.entries(given as Record<string, unknown>)) {
    const where = `the ${name} exception`;
    if (!NAME.test(name)) fail(`${where} is not a valid name`);
    if (!isTable(each)) fail(`${where} must be a table with fg, bg, min and why`);
    if (Object.hasOwn(each as object, "drop")) {
      if ((each as Record<string, unknown>).drop !== true || Object.keys(each as object).length !== 1) fail(`${where} drop = true drops the kit's exception of that name, and takes no other key`);
      drops.push(name);
      continue;
    }
    for (const key of Object.keys(each as object)) if (!CONTRAST_KEYS.includes(key)) fail(`${where} has an unknown key "${key}" (expected ${CONTRAST_KEYS.join(", ")}, or drop = true alone)`);
    const { fg, bg, min, why } = each as Record<string, unknown>;
    if (typeof fg !== "string" || typeof bg !== "string") fail(`${where} needs fg and bg, the role pair, such as fg = "color.on-accent-2.default" and bg = "color.accent-2.default"`);
    ratio(where, min, "the ratio the pair may drop to");
    // An exception with no reason is pending: it is read, so review can list it, and lowers nothing.
    if (why !== undefined && typeof why !== "string") fail(`${where} why must say why the exception is safe`);
    exceptions[name] = { name, fg: fg as string, bg: bg as string, min: min as number, ...(typeof why === "string" && why.trim() && { why }) };
  }
  const pairs = listed.map((each, at): ContrastPair => {
    const where = `required pair ${at + 1}`;
    if (!isTable(each)) fail(`${where} must be a table with fg, bg and min`);
    for (const key of Object.keys(each as object)) if (!CONTRAST_KEYS.includes(key)) fail(`${where} has an unknown key "${key}" (expected ${CONTRAST_KEYS.join(", ")})`);
    const { fg, bg, min, why } = each as Record<string, unknown>;
    if (typeof fg !== "string" || typeof bg !== "string") fail(`${where} needs fg and bg, two colour tokens, such as fg = "color.status.success.default" and bg = "color.surface.default"`);
    ratio(where, min, "the ratio the pair must read at");
    if (why !== undefined && (typeof why !== "string" || !why.trim())) fail(`${where} why must say why the pair is required`);
    return { fg: fg as string, bg: bg as string, min: min as number, ...(why !== undefined && { why: why as string }) };
  });
  for (const [at, pair] of pairs.entries()) {
    const twin = pairs.findIndex((each) => each.fg === pair.fg && each.bg === pair.bg);
    if (twin !== at) fail(`required pairs ${twin + 1} and ${at + 1} both require ${pair.fg} on ${pair.bg}; keep one`);
  }
  return { contrast: exceptions, pairs, ...(drops.length && { drops }) };
};

/** A [contrast.exceptions] entry as theme.toml holds it: with no `why`, it waits for a person's reason and lowers nothing. */
type HeldException = Omit<ContrastException, "why"> & { why?: string };
/** The exceptions a person has approved: each one with a reason. */
const approved = (theme: Theme) => Object.values(theme.contrast ?? {}).filter((each): each is ContrastException => each.why !== undefined);

// A palette table's colours by name.
const readPalette = (table: string, value: unknown) => {
  if (value !== undefined && !isTable(value)) fail(`${table} must be a table`);
  const palette: Record<string, string> = {};
  for (const [key, hex] of Object.entries((value ?? {}) as Record<string, unknown>)) {
    if (!NAME.test(key)) fail(`${table} "${key}" is not a valid name`);
    if (typeof hex !== "string" || !HEX.test(hex)) fail(`${table} ${key} must be a hex like #rrggbb, not ${JSON.stringify(hex)}`);
    palette[key] = hex as string;
  }
  return palette;
};

// A system table's roles and components, by base name: [system.<name>.roles] and [system.<name>.components].
const readSystems = (table: string, value: unknown) => {
  if (value !== undefined && !isTable(value)) fail(`${table} must be a table of design systems, such as ${table}.material.roles`);
  const roles: Theme["platform"] = {};
  const components: Record<string, Record<string, string | number>> = {};
  for (const [each, tables] of Object.entries((value ?? {}) as Record<string, unknown>)) {
    if (!isTable(tables)) fail(`${table}.${each} must be a table`);
    for (const key of Object.keys(tables as object)) if (!SYSTEM_KEYS.includes(key)) fail(`${table}.${each} has an unknown key "${key}" (expected ${SYSTEM_KEYS.join(", ")})`);
    roles[each] = readRoles(`${table}.${each}.roles`, (tables as Record<string, unknown>).roles);
    components[each] = readRoles(`${table}.${each}.components`, (tables as Record<string, unknown>).components);
  }
  return { roles, components };
};

// The `platform` table is the old name of [system.<name>] (a platform is now Web, iOS or Android). It fails, naming itself and
// its replacement; `at` is "" or `modes.<mode>.`.
const refuseOldTable = (at: string, value: unknown) => {
  if (value === undefined) return;
  const [name, tables] = (isTable(value) && Object.entries(value)[0]) || [];
  const group = isTable(tables) ? Object.keys(tables)[0] : undefined;
  const rest = [name, group].filter((each) => each !== undefined).map((each) => `.${each}`).join("");
  fail(renamed(at, rest));
};
const renamed = (at: string, rest: string) => `[${at}platform${rest}] is now [${at}system${rest}]; rename every platform table to system`;

/** Refuses a key that would write the old table into theme.toml, in the words the reader refuses the table with. */
export const refuseOldKey = (key: string) => {
  const [, at = "", path] = key.match(/^(modes\.[^.]+\.)?platform\.(.+)$/) ?? [];
  if (path === undefined) return;
  const rest = path.split(".").slice(0, 2).map((each) => `.${each}`).join("");
  throw new ThemeError(`review: ${renamed(at, rest)}. Hand over ${at}system.${path}, not ${key}`);
};

// A tokens table: a path to a value, or to a table holding `value` and optionally `type` and `description` (`why` is read as one).
const readTokens = (table: string, value: unknown) => {
  if (value !== undefined && !isTable(value)) fail(`${table} must be a table`);
  const tokens: Record<string, TokenSpec> = {};
  const walk = (node: Record<string, unknown>, at: string[]) => {
    for (const [key, each] of Object.entries(node)) {
      const path = [...at, key].join(".");
      // A table with a `value` is a token spec when it has nothing but a spec's keys. With other keys it is a group whose child
      // is named `value` only when that child is itself a table (`value = { value = "4px" }`); otherwise it is a misspelt spec.
      const withValue = isTable(each) && Object.hasOwn(each, "value");
      const stray = withValue ? Object.keys(each).filter((field) => !TOKEN_FIELDS.includes(field)) : [];
      if (withValue && stray.length && !isTable(each.value)) fail(`${table} ${path} has a value and the key ${stray.map((field) => JSON.stringify(field)).join(", ")}; a token takes only value, type and description (a group with a child named value writes it as a table: value = { value = ... })`);
      const isSpec = withValue && !stray.length;
      if ((isSpec || !isTable(each)) && Object.hasOwn(tokens, path)) fail(`${table} ${path} is given twice, as a quoted key and as dotted keys; keep one`);
      if (isTable(each) && !isSpec) walk(each, [...at, key]);
      else if (isTable(each)) {
        if (each.type !== undefined && typeof each.type !== "string") fail(`${table} ${path} type must be a string`);
        const description = each.description ?? each.why;
        if (description !== undefined && typeof description !== "string") fail(`${table} ${path} description must be a string`);
        tokens[path] = { value: each.value, ...(each.type !== undefined && { type: each.type as string }), ...(description !== undefined && { description: description as string }) };
      } else if (typeof each === "string" || typeof each === "number") tokens[path] = each;
      else fail(`${table} ${path} must be a value, or a table with a value`);
    }
  };
  walk((value ?? {}) as Record<string, unknown>, []);
  return tokens;
};

// A mode's platform roles, its own components and its platform components, as the fields of its tables.
const tablesOf = (systems: ReturnType<typeof readSystems>, table: string, t: Record<string, unknown>) =>
  ({
    platform: systems.roles, components: readRoles(`${table}.components`, t.components), tokens: readTokens(`${table}.tokens`, t.tokens),
    platformComponents: systems.components, derived: readDerived(`${table}.derived`, t.derived),
  });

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
// A theme on a kit may leave out `default` and each mode's `media`, which the kit states (`partial`); the modes then
// hold only the modes it gives tables, and its default, when it names one, comes back as `first`.
const readModes = (value: unknown, partial = false): { first?: string; modes: Record<string, ModeTables> } | undefined => {
  if (value === undefined) return undefined;
  if (!isTable(value)) return fail('the modes setting must be a table, such as default = "night"');
  const { default: first, scheme: firstScheme, ...others } = value;
  if (isTable(firstScheme)) fail('the modes setting has a table named scheme, which is not a mode: a mode is never named "scheme". scheme = "light" or "dark" beside default states the default mode\'s scheme');
  if (isTable(first)) fail('the modes setting has a table named default, which is not a mode: a mode is never named "default". Name the default mode with default = "<name>" and give the others tables of their own');
  if (!(partial && first === undefined) && (typeof first !== "string" || !NAME.test(first) || first === "default")) fail(NO_DEFAULT);
  if (first === undefined && firstScheme !== undefined) fail('the modes setting states a scheme for the default mode, so it needs default = "<mode name>" beside it');
  for (const mode of [...(first === undefined ? [] : [first]), ...Object.keys(others)]) if (GROUPS.has(mode as string)) fail(`the mode name "${mode}" is a token group (the mode ${mode} would read as a token path in \`<mode>.<name>\`); name the mode otherwise`);
  // An object lists whole-number keys first, which would put a mode before the default.
  for (const mode of [...(first === undefined ? [] : [first]), ...Object.keys(others)]) if (/^\d+$/.test(mode as string)) fail(`the mode name "${mode}" is a whole number; name a mode with a letter, such as "m${mode}"`);
  const readScheme = (table: string, scheme: unknown) => {
    if (scheme !== undefined && !SCHEMES.includes(scheme as string)) fail(`${table} scheme must be "light" or "dark", not ${JSON.stringify(scheme)}`);
    return scheme as Scheme | undefined;
  };
  const modes: NonNullable<Theme["modes"]> = first === undefined ? {} : { [first as string]: { ...(firstScheme !== undefined && { scheme: readScheme("modes", firstScheme) }), palette: {}, roles: {}, platform: {}, components: {}, platformComponents: {} } };
  for (const [mode, table] of Object.entries(others)) {
    if (!NAME.test(mode)) fail(`${mode} is not a valid mode name`);
    if (mode === first) fail(`${mode} is the default mode; its tables are the theme's plain palette and roles`);
    if (!isTable(table)) fail(`the mode ${mode} must be a table, with media = "(prefers-color-scheme: light)" for example`);
    refuseOldTable(`modes.${mode}.`, (table as Record<string, unknown>).platform);
    for (const key of Object.keys(table as object)) if (!MODE_KEYS.includes(key)) fail(`the mode ${mode} has an unknown key "${key}" (expected ${MODE_KEYS.join(", ")})`);
    const t = table as Record<string, unknown>;
    if (!(partial && t.media === undefined) && (typeof t.media !== "string" || !t.media)) fail(needsMedia(mode));
    if (t.media !== undefined && !isMediaQueryList(t.media as string)) fail(`the mode ${mode} media ${JSON.stringify(t.media)} is not a media query list, such as "(prefers-color-scheme: light)" or "screen and (min-width: 40rem)"`);
    modes[mode] = {
      ...(t.media !== undefined && { media: t.media as string }), ...(t.scheme !== undefined && { scheme: readScheme(`modes.${mode}`, t.scheme) }),
      palette: readPalette(`modes.${mode}.palette`, t.palette), roles: readRoles(`modes.${mode}.roles`, t.roles), ...tablesOf(readSystems(`modes.${mode}.system`, t.system), `modes.${mode}`, t),
    };
  }
  return { ...(first !== undefined && { first: first as string }), modes };
};
const NO_DEFAULT = 'the modes setting needs default = "<mode name>", the mode the theme\'s own tables describe; "default" itself is not a mode name';
const needsMedia = (mode: string) => `the mode ${mode} needs media, the query that selects it, such as "(prefers-color-scheme: light)"`;

// A roles table's values by role path: each a palette name, a hex, a length or a number.
const readRoles = (table: string, value: unknown) => {
  if (value !== undefined && !isTable(value)) fail(`${table} must be a table`);
  const roles: Record<string, string | number> = {};
  for (const [path, each] of flatten((value ?? {}) as Record<string, unknown>)) {
    // A list of strings is a text style's family; any other list, or a value of another kind, is no role value.
    const family = Array.isArray(each) && each.length > 0 && each.every((one) => typeof one === "string");
    if (typeof each !== "string" && typeof each !== "number" && !family) fail(`${table} ${path} must be a palette name, a hex, a length or a number`);
    if (Object.hasOwn(roles, path)) fail(`${table} ${path} is given twice, as a quoted key and as dotted keys; keep one`);
    roles[path] = each as string | number;
  }
  return roles;
};

// The base chain from the theme's base down to its root, returned root first.
export const chain = (name: string | string[], bases: BasePart[]): BasePart[] => {
  // A list chains each name's chain in order, later over earlier, each base once at its first place: tartan roots them all.
  if (Array.isArray(name)) return [...new Set(name.flatMap((each) => chain(each, bases)))];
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
export const chainFor = (name: string | string[], bases: BasePart[], platform?: string): BasePart[] => {
  const own = chain(name, bases);
  if (platform === undefined) return own;
  const under = chain(platform, bases);
  return [...under, ...own.filter((base) => !under.includes(base) && !base.system)];
};

/**
 * The theme's foundation: the platform base in its chain, kits' chains included, else the `foundation` it names, or
 * "tartan" when there is none. A chain with two design systems fails, as does a `foundation` the chain does not have.
 */
export const foundationOf = (theme: Theme, bases: BasePart[]): string => {
  const platforms = chain(theme.base, bases).filter((base) => base.system).map((base) => base.name);
  const through = theme.kits?.length ? ` (the themes it starts from included: ${theme.kits.join(", ")})` : "";
  if (platforms.length > 1) fail(`the theme starts from the design systems ${platforms.join(" and ")}${through}, but a theme has one foundation; keep one`);
  const found = platforms[0] ?? theme.foundation ?? theme.inherited ?? TARTAN;
  if (theme.foundation !== undefined && theme.foundation !== found) fail(`foundation is "${theme.foundation}", but the theme starts from the design system ${found}${through}; a theme has one foundation`);
  return found;
};

// The DTCG typography fields by the names theme.toml gives them.
const STYLE_NAMES: Record<string, string> = { fontFamily: "family", fontSize: "size", fontWeight: "weight", lineHeight: "line-height", letterSpacing: "tracking" };

/**
 * The source of each value the theme's own family resolves to, by mode and path: the layer that supplied it, found by
 * following each alias and palette name to the last table that writes a value. A value from the theme.toml the project
 * names is "theme", as is one from an input; one from another theme.toml is that kit's; the rest is the foundation's,
 * and has no entry. A text style is split into its fields (`type.body.size`), since each may come from another layer.
 * It reads the resolver document, so a mode that fails its checks still has its sources.
 */
export const sourcesOf = (theme: Theme, document: ResolverDocument, modes: ThemeMode[]): Record<string, Record<string, Source>> => {
  const contexts = document.modifiers?.mode?.contexts;
  const stacks: [string, string[]][] = contexts
    ? Object.entries(contexts).map(([mode, refs]) => [mode, refs.map((ref) => ref.$ref.replace("#/sets/", ""))])
    : [[modes[0]!.name, document.resolutionOrder.map((ref) => ref.$ref.replace("#/sets/", ""))]];
  const nodeAt = (tree: TokenTree, path: string) => {
    const node = path.split(".").reduce<unknown>((at, part) => (isTable(at) ? at[part] : undefined), tree);
    return isTable(node) && "$value" in node ? node : undefined;
  };
  // A mode whose values cannot be traced (an alias that refers to itself) is left out, unless every mode is.
  const failed: unknown[] = [];
  const traced = stacks.flatMap(([mode, refs]) => {
    try { return [traceMode(mode, refs)]; } catch (error) { if (!(error instanceof ThemeError)) throw error; failed.push(error); return []; }
  });
  if (!traced.length && failed.length) throw failed[0];
  return Object.fromEntries(traced);
  function traceMode(mode: string, refs: string[]): [string, Record<string, Source>] {
    // The theme's own sets read their origins: `theme` the plain tables', `theme.<mode>` that mode's.
    const originIn = (set: string, path: string) => {
      const table = set === "theme" ? "" : set.slice("theme.".length);
      const found = theme.origins?.[table]?.[path];
      // display follows body when the theme sets body alone (compile's layer), so it is body's.
      if (found === undefined && table === "" && path === FONTS.display && theme.fonts?.display === undefined && theme.fonts?.body !== undefined) return theme.origins?.[""]?.[FONTS.body];
      return found;
    };
    // The source of a value, or undefined for the foundation's.
    const supplier = (path: string, field: string | undefined, seen: string[]): Source | undefined => {
      const at = field ? `${path}.${STYLE_NAMES[field]}` : path;
      if (seen.includes(at)) fail(`${[...seen, at].join(" → ")} refers to itself`);
      for (const set of [...refs].reverse()) {
        const node = nodeAt(document.sets[set]!.sources[0]!, path);
        if (!node) continue;
        const setBy = (document.sets[set]!.$extensions?.[EXTENSION] as { setBy?: string } | undefined)?.setBy;
        // A text style in the theme's set carries the fields under it too, so only a field the theme writes is its own.
        if (setBy === "theme" && field && originIn(set, at) === undefined) continue;
        const whole = node.$value;
        if (field && typeof whole === "string" && ALIAS_VALUE.test(whole)) return supplier(whole.slice(1, -1), field, [...seen, at]);
        const value = field ? (isTable(whole) ? whole[field] : undefined) : whole;
        if (field && value === undefined) continue;
        if (typeof value === "string" && ALIAS_VALUE.test(value)) return supplier(value.slice(1, -1), undefined, [...seen, at]);
        if (setBy !== "theme") return setBy === "input" ? { source: "theme" } : undefined;
        // A palette colour in the theme's set with no origin is an input's.
        const origin = originIn(set, at);
        return origin === undefined || origin === theme.file ? { source: "theme" } : { source: "kit", kit: origin };
      }
      return undefined;
    };
    // Every token the stack holds, with the $type its groups pass down.
    const types = new Map<string, unknown>();
    const walk = (tree: unknown, at: string[], type: unknown) => {
      if (!isTable(tree)) return;
      if ("$value" in tree) { types.set(at.join("."), tree.$type ?? type); return; }
      for (const [key, child] of Object.entries(tree)) if (!key.startsWith("$")) walk(child, [...at, key], tree.$type ?? type);
    };
    for (const set of refs) walk(document.sets[set]!.sources[0], [], undefined);
    const entries = [...types].flatMap(([path, type]) => {
      const fields = type === "typography" ? Object.entries(STYLE_NAMES).map(([field, name]) => [`${path}.${name}`, field] as const) : [[path, undefined] as const];
      return fields.flatMap(([at, field]) => {
        const source = supplier(path, field, []);
        return source ? [[at, source] as const] : [];
      });
    });
    return [mode, Object.fromEntries(entries)];
  }
};

/** The sources of the theme's own family (sourcesOf), from its bases and inputs, with no check run. A mode whose own
 * tables fail to compile is left out, so the other modes keep theirs; when the default mode's fail, nothing compiles. */
export const sourcesFor = async (
  theme: Theme, bases: BasePart[], tokensOf: (base: BasePart, mode: ThemeMode) => ReturnType<BasePart["tokens"]>,
  optionsOf: (base: BasePart) => Record<string, unknown>, inputs: { name: string; result: InputResult }[],
) => {
  const own = await loadBases(theme, bases, tokensOf, optionsOf);
  return sourcesOf(theme, compile(theme, own, inputs, true), own.modes);
};

// A design system the project has: a base marked `system`.
const platformBase = (name: string, bases: BasePart[], where: string) => {
  const found = bases.find((base) => base.name === name);
  if (!found) fail(`${where} names no base this project has (bases: ${bases.map((base) => base.name).join(", ")})`);
  if (!found!.system) fail(`${where} names a base that is not a design system (systems: ${bases.filter((base) => base.system).map((base) => base.name).join(", ") || "none"})`);
};

/** A system the build must resolve, and who needs it, such as "the output apple" or "the platform ios". */
export interface Needed { by: string; system: string }

/** The systems a build resolves: the theme's own, then each one an output or a platform needs (`needed`) that the theme does not declare. */
export const platformsFor = (theme: Theme, bases: BasePart[], needed: Needed[] = []): string[] => {
  const platforms = platformsOf(theme, bases);
  for (const { by, system } of needed) {
    // Tartan is the core's own design system: a platform may follow it with no `system` mark.
    if (system !== TARTAN) platformBase(system, bases, `${by} needs the system ${system}, which`);
    if (!platforms.includes(system)) platforms.push(system);
  }
  return platforms;
};

/** The platforms a theme declares, in the order its tables first name them, each a base the project has. */
export const platformsOf = (theme: Theme, bases: BasePart[]): string[] => {
  const names = [theme.platform, theme.platformComponents ?? {}, ...Object.values(theme.modes ?? {}).flatMap((mode) => [mode.platform, mode.platformComponents ?? {}])]
    .flatMap((table) => Object.keys(table));
  const declared = [...new Set(names)];
  for (const name of declared) platformBase(name, bases, `the system ${name}`);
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
  if (typeof value === "number") {
    if (!Number.isFinite(value)) fail(`${table} ${path} must be a finite number, not ${value}`);
    return { $type: "number", $value: value };
  }
  if (Object.hasOwn(palette, value)) return { $type: "color", $value: `{palette.${value}}` };
  if (HEX.test(value)) return { $type: "color", $value: srgb(value) };
  const length = value.match(LENGTH);
  if (length) return { $type: "dimension", $value: { value: Number(length[1]), unit: length[2] } };
  const parts = value.split(".");
  const [mode, name] = parts;
  if (parts.length > 2 && Object.hasOwn(modes, mode)) fail(`${table} ${path} = ${JSON.stringify(value)}: a colour of another mode is \`<mode>.<name>\`, two parts`);
  if (parts.length === 2 && Object.hasOwn(modes, mode)) {
    if (!Object.hasOwn(modes[mode], name)) fail(`${table} ${path} = ${JSON.stringify(value)}: the mode ${mode} has no palette colour ${name} (its palette: ${Object.keys(modes[mode]).join(", ") || "none"})`);
    return { $type: "color", $value: srgb(modes[mode][name]) };
  }
  return fail(`${table} ${path} = ${JSON.stringify(value)} is not a palette colour (palette: ${Object.keys(palette).join(", ") || "none"}), a hex, a px or rem length, or a number`);
};

/**
 * Each mode's [derived] colours, by name, each with what computed it: entries in the order the table lists them, each one
 * for every mode before the next, so an entry reads an earlier one in any mode (`day.primary-container`). A mode's own
 * [modes.<mode>.derived] entry replaces the default mode's of that name there. Each colour joins its mode's palette.
 */
const deriveColours = (theme: Theme, modes: ThemeMode[], palettes: Record<string, Record<string, string>>) => {
  const first = modes[0].name;
  const own = theme.derived ?? {};
  const result: Record<string, Record<string, { hex: string; description: string }>> = Object.fromEntries(modes.map(({ name }) => [name, {}]));
  const tablesOf = (mode: string) => (mode !== first && theme.modes && Object.hasOwn(theme.modes, mode) ? theme.modes[mode] : undefined);
  for (const { name: mode } of modes.slice(1)) {
    for (const name of Object.keys(tablesOf(mode)?.derived ?? {})) {
      if (!Object.hasOwn(own, name)) fail(`modes.${mode}.derived ${name} replaces the default mode's ${name}, which derived lacks; give it there first`);
    }
  }
  for (const name of Object.keys(own)) {
    for (const { name: mode } of modes) if (Object.hasOwn(palettes[mode], name)) fail(`derived ${name} is a palette colour already; a derived colour takes a name of its own`);
  }
  // A colour a rule reads, as a hex, in one mode.
  const colourIn = (mode: string, ref: string, where: string, depth = 0): string => {
    if (depth > 8) fail(`${where} ${ref} names roles that name each other`);
    if (HEX.test(ref)) return ref.toLowerCase();
    if (Object.hasOwn(palettes[mode], ref)) return palettes[mode][ref];
    const [other, colourName, ...rest] = ref.split(".");
    if (!rest.length && colourName !== undefined && Object.hasOwn(palettes, other)) {
      if (Object.hasOwn(palettes[other], colourName)) return palettes[other][colourName];
      fail(`${where} reads ${ref}, but the mode ${other} has no colour ${colourName}`);
    }
    // A role the theme sets, as the mode sets it: its own tables over the theme's.
    const tables = [tablesOf(mode), theme].filter((each) => each !== undefined);
    const value = tables.map((each) => each.roles[ref]).find((each) => each !== undefined)
      ?? tables.flatMap((each) => Object.values(each.platform)).map((roles) => roles[ref]).find((each) => each !== undefined);
    if (typeof value === "string") return colourIn(mode, value, where, depth + 1);
    return fail(`${where} reads ${JSON.stringify(ref)}, which is not a palette colour, a derived one, \`<mode>.<name>\`, a hex, or a colour role the theme sets in roles or a system's roles`);
  };
  // The derived names a colour reference reaches: itself, `<mode>.<name>`, or through a role's value in any mode's tables.
  const everyTables = [theme, ...modes.slice(1).map(({ name }) => tablesOf(name)).filter((each) => each !== undefined)];
  const reaches = (ref: string, seen = new Set<string>()): string[] => {
    if (seen.has(ref)) return [];
    seen.add(ref);
    if (Object.hasOwn(own, ref)) return [ref];
    const [other, colourName, ...rest] = ref.split(".");
    if (!rest.length && colourName !== undefined && Object.hasOwn(palettes, other)) return Object.hasOwn(own, colourName) ? [colourName] : [];
    const values = everyTables.flatMap((each) => [each.roles[ref], ...Object.values(each.platform).map((roles) => roles[ref])]);
    return values.flatMap((value) => (typeof value === "string" ? reaches(value, seen) : []));
  };
  const refsOf = (rule: DerivedRule): string[] => (typeof rule === "string" ? [rule]
    : "tint" in rule ? [rule.tint, rule.over] : "best" in rule ? [...rule.best, ...rule.on] : [rule.text, rule.toward, ...rule.on]);
  // The entries in an order where each comes after every entry it reads, the table's order otherwise; a cycle fails.
  const order: string[] = [];
  const visiting: string[] = [];
  const visit = (name: string) => {
    if (order.includes(name)) return;
    if (visiting.includes(name)) fail(`derived ${[...visiting.slice(visiting.indexOf(name)), name].join(" → ")} read each other; one of them must read a colour of its own`);
    visiting.push(name);
    const rules = [own[name], ...modes.slice(1).map(({ name: mode }) => tablesOf(mode)?.derived?.[name])].filter((each) => each !== undefined);
    for (const ref of rules.flatMap(refsOf)) for (const needed of reaches(ref)) visit(needed);
    visiting.pop();
    order.push(name);
  };
  for (const name of Object.keys(own)) visit(name);
  const percent = (amount: number) => Math.round(amount * 1e4) / 100;
  for (const [name, fallback] of order.map((each) => [each, own[each]] as const)) {
    for (const { name: mode } of modes) {
      const rule = tablesOf(mode)?.derived?.[name] ?? fallback;
      const where = `${tablesOf(mode)?.derived?.[name] ? `modes.${mode}.` : ""}derived ${name}`;
      const read = (ref: string) => colourIn(mode, ref, where);
      let made: { hex: string; description: string };
      if (typeof rule === "string") made = { hex: read(rule), description: `Derived: ${rule}.` };
      else if ("tint" in rule) made = { hex: mix(read(rule.over), read(rule.tint), percent(rule.amount)), description: `Derived: ${rule.tint} at ${percent(rule.amount)}% over ${rule.over}.` };
      else if ("best" in rule) {
        const on = rule.on.map(read);
        const [hex, ratio] = rule.best.map(read).map((each) => [each, Math.min(...on.map((bg) => contrast(each, bg)))] as const).reduce((best, each) => (each[1] > best[1] ? each : best));
        made = { hex, description: `Derived: the one of ${rule.best.join(", ")} that reads best on ${rule.on.join(" and ")}, ${ratio.toFixed(2)}:1.` };
      } else {
        const ratio = rule.ratio ?? 4.5;
        // Each colour is read first, so one the rule cannot read fails as unknown, not as a mix that never reads.
        const [text, toward, on] = [read(rule.text), read(rule.toward), rule.on.map(read)];
        let safe;
        try { safe = textSafe(text, toward, on, ratio); }
        catch { return fail(`${where}: ${rule.text} never reads at ${ratio}:1 on ${rule.on.join(", ")} in the mode ${mode}, however far it mixes toward ${rule.toward}`); }
        made = { hex: safe.value, description: `Derived: ${rule.text}${safe.pct ? ` mixed ${safe.pct}% toward ${rule.toward}` : ""}, ${safe.worst.toFixed(2)}:1 on ${rule.on.join(" and ")}.` };
      }
      result[mode][name] = made;
    }
    // Every mode's value is known before the next entry, which may read any mode's.
    for (const { name: mode } of modes) palettes[mode][name] = result[mode][name].hex;
  }
  return result;
};

// A face as a token value: a face of [fonts] (`body`, `display`, `mono`) aliases its font role, so it follows [fonts];
// a family or a list of families is the value itself.
const FACES = ["body", "display", "mono"];
const faceValue = (where: string, given: unknown) => {
  if (typeof given === "string" && FACES.includes(given)) return `{font.${given}}`;
  if ((typeof given === "string" && given.trim()) || (Array.isArray(given) && given.length && given.every((each) => typeof each === "string" && each.trim()))) return given;
  return fail(`${where} must be a face of the fonts setting (${FACES.join(", ")}), a family, or a list of families`);
};

// The style a core role carries that a path is a part of, by the base's mapping: md.sys.typescale.body-large.size is
// part of md.sys.typescale.body-large, which type.body carries.
const carriedStyle = (mapping: Mapping | undefined, path: string) => {
  const style = path.slice(0, path.lastIndexOf("."));
  const found = Object.entries(mapping ?? {}).find(([role, row]) => roleAt(role) && row.token === style);
  return found && { role: found[0], token: style };
};

// A text style's fields in theme.toml and the DTCG typography fields they set.
const STYLE_FIELDS = ["family", "size", "weight", "line-height", "tracking"];

// A table's entries, with each text style's fields gathered by the style's path: `isStyle` says which paths are styles.
const gatherStyles = (table: string, entries: Record<string, string | number>, isStyle: (path: string) => boolean) => {
  const plain: [string, string | number][] = [];
  const styles = new Map<string, Record<string, unknown>>();
  for (const [path, value] of Object.entries(entries)) {
    const at = path.lastIndexOf(".");
    const [style, field] = [path.slice(0, at), path.slice(at + 1)];
    if (at > 0 && isStyle(style)) {
      if (!STYLE_FIELDS.includes(field)) fail(`${table} ${style} has an unknown field "${field}" (a text style takes ${STYLE_FIELDS.join(", ")})`);
      styles.set(style, { ...styles.get(style), [field]: value });
    } else plain.push([path, value]);
  }
  return { plain, styles };
};

// The value the base chain gives a path in a mode: the last base that sets it.
const baseValue = (bases: { tree: TokenTree }[], path: string): unknown => {
  for (const { tree } of [...bases].reverse()) {
    const node = path.split(".").reduce<unknown>((at, part) => (isTable(at) ? at[part] : undefined), tree);
    if (isTable(node) && "$value" in node) return node.$value;
  }
  return undefined;
};

// A text style from its fields over the value the base chain gives it. `family` is a face of [fonts] (`body`, `display`,
// `mono`), which the style then follows, or a family or a list of them; a length line height becomes DTCG's ratio to the size.
const styleToken = (table: string, path: string, fields: Record<string, unknown>, under: unknown) => {
  const where = `${table} ${path}`;
  const value: Record<string, unknown> = isTable(under) ? { ...under } : {};
  // A size and a line height are above 0; a tracking may be 0 or below.
  const length = (field: string, given: unknown, positive = false) => {
    const match = typeof given === "string" ? given.match(LENGTH) : undefined;
    if (!match && !(given === 0 && !positive)) return fail(`${where} ${field} must be a px or rem length${positive ? " above 0" : ""}, such as "1rem", not ${JSON.stringify(given)}`);
    const made = match ? { value: Number(match[1]), unit: match[2]! } : { value: 0, unit: "px" };
    if (positive && !(made.value > 0)) fail(`${where} ${field} must be a px or rem length above 0, not ${JSON.stringify(given)}`);
    return made;
  };
  if (fields.family !== undefined) value.fontFamily = faceValue(`${where} family`, fields.family);
  if (fields.size !== undefined) value.fontSize = length("size", fields.size, true);
  if (fields.weight !== undefined) {
    if (typeof fields.weight !== "number" || !(fields.weight >= 1 && fields.weight <= 1000)) fail(`${where} weight must be a number from 1 to 1000, not ${JSON.stringify(fields.weight)}`);
    value.fontWeight = fields.weight;
  }
  if (fields.tracking !== undefined) value.letterSpacing = length("tracking", fields.tracking);
  if (fields["line-height"] !== undefined) {
    const given = fields["line-height"];
    if (typeof given === "number") {
      if (!(given > 0 && Number.isFinite(given))) fail(`${where} line-height must be a ratio above 0, such as 1.5, or a length above 0, not ${given}`);
      value.lineHeight = given;
    } else {
      const height = length("line-height", given, true);
      const size = value.fontSize as { value: number; unit: string } | undefined;
      if (!isTable(size) || size.unit !== height.unit) fail(`${where} line-height ${JSON.stringify(given)} is a length, so its size must be in the same unit (size is ${isTable(size) ? `${size.value}${size.unit}` : "unset"}); give it as a ratio, such as 1.5`);
      // Eight places keep a length's round trip exact (1.0625rem on 1rem is 1.0625), without float noise.
      value.lineHeight = Math.round(height.value / size!.value * 1e8) / 1e8;
    }
  }
  const missing = [["family", "fontFamily"], ["size", "fontSize"], ["weight", "fontWeight"], ["line-height", "lineHeight"], ["tracking", "letterSpacing"]].filter(([, key]) => value[key!] === undefined).map(([field]) => field);
  if (missing.length) fail(`${where} needs ${missing.join(", ")}, which the base chain does not give it`);
  return { $type: "typography", $value: value };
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
      throw new Error(`base ${base}: its mapping gives ${path} resolved, which is \`resolved: true\` on a published row with a note saying what the system resolves it to`);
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
  const declared = typeof declaring?.modes === "function" ? declaring.modes(optionsOf(declaring) as OptionsOf<OptionsSchema>) : declaring?.modes;
  const known = Object.keys(declared ?? {});
  for (const name of known) {
    const owner = chained.findLast((base) => base.modes)!.name;
    if (/^\d+$/.test(name)) fail(`the base ${owner} declares a mode named "${name}", a whole number; name a mode with a letter`);
    if (GROUPS.has(name)) fail(`the base ${owner} declares a mode named "${name}", which is a token group; name the mode otherwise`);
  }
  if (!theme.modes) {
    if (!declared || !known.length) fail(`no base in the chain ${chained.map((base) => base.name).join(" → ")} declares its modes, and the theme states no modes`);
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
    if (missing.length) throw new Error(`no value for ${missing.join(", ")} in the mode ${mode.name}: ${loaded.map(({ name }) => name).join(", ")} set none`);
    for (const { name, tree } of loaded) if (Object.hasOwn(tree, mode.name)) fail(`the mode name "${mode.name}" is a token group the base ${name} sets; name the mode otherwise`);
    byMode[mode.name] = loaded;
  }
  const split = new Set(byMode[modes[0].name].flatMap(({ name }, at) => {
    const trees = modes.map((mode) => JSON.stringify(byMode[mode.name][at].tree));
    return trees.every((tree) => tree === trees[0]) ? [] : [name];
  }));
  return { modes, byMode, split, mappings };
};

// The theme over its loaded base chain. A [roles] path must be a core role, and a [system.<name>.roles] path one
// that base <name>, in the chain, has of its own; each value must have the role's type. So a misspelled role, a
// platform's role set as a core one, or a colour given to a corner fails here.
// Each input's tokens are a set after the bases, and its palette sits under the theme's own.
//
// One document, with the modes as one modifier (DTCG 2025.10 resolver §4.1.5): a context per mode, each the whole stack
// as references to sets, so the precedence is the same in every mode: the bases root first, the inputs, the theme's own
// tables, then the mode's. A base whose tokens are the same in every mode is one set; otherwise it is one set per mode.
// A theme with one mode has no modifier, since a modifier needs two contexts (§4.1.5.1).
export const compile = (theme: Theme, loaded: LoadedBases, inputs: { name: string; result: InputResult }[] = [], partial = false): ResolverDocument => {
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
  // [derived] joins each mode's palette, so every table names a derived colour as it names a palette one.
  const derived = deriveColours(theme, modes, palettes);
  // One layer of tables over a mode's bases: the theme's own for the first mode, a mode's additions for the others.
  // The default mode's text styles, so a mode's fields add to them rather than to the base's alone.
  const firstStyles = new Map<string, Record<string, unknown>>();
  const layer = (mode: string, own: { palette: Record<string, string>; roles: Theme["roles"]; platform: Theme["platform"]; components?: Theme["roles"]; tokens?: Theme["tokens"]; platformComponents?: Theme["platform"] }, at: string) => {
    const bases = byMode[mode];
    const roles: TokenTree = {};
    const set = (table: string, path: string, value: string | number, type: unknown) => {
      // A face takes a face of [fonts], a family or a list of them; a weight takes a number.
      if (type === "fontFamily") return void put(roles, path, { $type: "fontFamily", $value: faceValue(`${table} ${path}`, value) });
      if (type === "fontWeight") {
        if (typeof value !== "number" || !(value >= 1 && value <= 1000)) fail(`${table} ${path} is a font weight, a number from 1 to 1000, not ${JSON.stringify(value)}`);
        return void put(roles, path, { $type: "fontWeight", $value: value });
      }
      if (Array.isArray(value)) fail(`${table} ${path} takes a palette name, a hex, a length or a number, not a list; a list is a face's families`);
      const token = roleToken(table, path, value, palettes[mode], palettes);
      if (type !== undefined && token.$type !== type) fail(`${table} ${path} is a ${type}, not a ${token.$type}`);
      // A text style's size or line height, as a platform names its parts, is above 0.
      const part = path.split(".").at(-1)!;
      if (token.$type === "dimension" && ["size", "line-height"].includes(part) && !((token.$value as { value: number }).value > 0)) fail(`${table} ${path} must be a px or rem length above 0, not ${JSON.stringify(value)}`);
      put(roles, path, token);
    };
    // A text style's fields (`type.body.size`, or `type.body = { size = ... }`) gather into one typography value.
    const { plain: plainRoles, styles } = gatherStyles(`${at}roles`, own.roles, (path) => roleAt(path)?.type === "typography");
    for (const [path, fields] of styles) put(roles, path, styleToken(`${at}roles`, path, { ...firstStyles.get(path), ...fields }, baseValue(bases, path)));
    if (mode === first) for (const [path, fields] of styles) firstStyles.set(path, fields);
    for (const [path, value] of plainRoles) {
      const role = roleAt(path);
      if (!role && path.startsWith(`${COMP}.`)) fail(`${at}roles ${path} is a component token; set it under ${at}components`);
      const face = Object.entries(FONTS).find(([, each]) => each === path)?.[0];
      if (face) fail(`${at}roles ${path} is a face; set it under fonts as ${face} = ${face === "icon" ? '"<icon set>"' : '["<family>", "<fallback>"]'}`);
      if (role?.type === "typography") fail(`${at}roles ${path} is a text style; give its fields, such as ${path} = { size = "1rem", weight = 400 } (${STYLE_FIELDS.join(", ")})`);
      if (!role) {
        const owner = bases.findLast(({ tree }) => lookup(tree, path));
        const core = owner && aliasedRole(owner.tree, path);
        fail(core
          ? `${at}roles ${path} is base ${owner!.name}'s name for the core role ${core}; set ${core} instead`
          : owner
            ? `${at}roles ${path} is not a core role; it is base ${owner.name}'s own, so set it under ${at}system.${owner.name}.roles`
            : `${at}roles ${path} is not a role (docs/theme.md lists the core roles)`);
      }
      set(`${at}roles`, path, value, role!.type);
    }
    // The theme's own tokens (a kit's spacing, radii, motion): a value is read as a role's is, or a duration, an alias, or
    // a table with a type for what a plain value cannot say. They cannot take a core role's path or the component or palette groups.
    for (const [path, spec] of Object.entries(own.tokens ?? {})) {
      const table = `${at}tokens`;
      if (Object.values(FONTS).includes(path)) fail(`${table} ${path} is a face; set it under fonts`);
      if (roleAt(path)) fail(`${table} ${path} is a core role; set it under ${at}roles`);
      if (path === COMP || path.startsWith(`${COMP}.`)) fail(`${table} ${path} is a component token; set it under ${at}components`);
      if (path === "palette" || path.startsWith("palette.")) fail(`${table} ${path} is in the palette group, which ${at}palette makes`);
      const { value, type, description } = typeof spec === "object" ? spec : { value: spec, type: undefined, description: undefined };
      let made: Record<string, unknown>;
      if (typeof value === "string" && ALIAS_VALUE.test(value)) made = { ...(type && { $type: type }), $value: value };
      else if (typeof value === "string" && type !== undefined && LITERAL_TYPES.includes(type)) made = { $type: type, $value: value };
      else if (typeof value === "string" && DURATION.test(value)) {
        const [, amount, unit] = value.match(DURATION)!;
        made = { $type: "duration", $value: { value: Number(amount), unit } };
      } else if (typeof value === "string" || typeof value === "number") made = roleToken(table, path, value, palettes[mode], palettes);
      else if (type === undefined) return fail(`${table} ${path} needs a type, since its value is not a string or a number`);
      else made = { $type: type, $value: value };
      if (type !== undefined && made.$type !== undefined && made.$type !== type) fail(`${table} ${path} is a ${type}, but its value reads as a ${made.$type}`);
      // A token a base already sets keeps its type: the theme changes the value, not what the value means.
      const held = bases.map(({ name, tree }) => ({ name, found: lookup(tree, path) })).findLast(({ found }) => found?.type !== undefined);
      if (made.$type !== undefined && held && held.found!.type !== made.$type) fail(`${table} ${path} is a ${made.$type}, but the base ${held.name} sets it as a ${held.found!.type}`);
      put(roles, path, description ? { ...made, $description: description } : made);
    }
    for (const [name, platformRoles] of Object.entries(own.platform)) {
      const base = bases.find((each) => each.name === name);
      // A platform's tables apply in the resolution that has its base: the platform's own, or a theme that starts from it.
      if (!base) continue;
      const table = `${at}system.${name}.roles`;
      for (const [path, value] of Object.entries(platformRoles)) {
        if (roleAt(path)) fail(`${at}system.${name}.roles ${path} is a core role; set it under ${at}roles`);
        if (path.startsWith(`${COMP}.`)) fail(`${at}system.${name}.roles ${path} is a component token; set it under ${at}system.${name}.components`);
        const known = lookup(base!.tree, path);
        if (!known) {
          // A part of a style a core role carries, such as md.sys.typescale.body-large.size, is that role's to set.
          const carrier = carriedStyle(loaded.mappings[name], path);
          fail(carrier
            ? `${table} ${path} is part of ${carrier.token}, which the core role ${carrier.role} carries; set ${carrier.role}.${({ font: "family" } as Record<string, string>)[path.split(".").at(-1)!] ?? path.split(".").at(-1)} under ${at}roles`
            : `${table} ${path} is not a role base ${name} has`);
        }
        // A name that stands for a core role is the role's to set; one with a mapping row of its own (a style's face that
        // follows a font role by default) is the platform's.
        const core = loaded.mappings[name]?.[path] ? undefined : aliasedRole(base!.tree, path);
        if (core) fail(`${at}system.${name}.roles ${path} is base ${name}'s name for the core role ${core}; set ${core} under ${at}roles`);
        set(table, path, value, known!.type);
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
          if (target !== type) fail(`${table} ${path} is a ${type}, but ${value} is a ${target}`);
          return void put(roles, path, { $type: type, $value: `{${value}}` });
        }
      }
      set(table, path, value, type);
    };
    const spec = new Map(componentTokens().map((token) => [token.path, PROPERTIES[token.property]!.type]));
    for (const [path, value] of Object.entries(own.components ?? {})) {
      if (!spec.has(path)) fail(`${at}components ${path} is not a component token (docs/components.md gives the paths)`);
      component(`${at}components`, path, value, spec.get(path));
    }
    for (const [name, table] of Object.entries(own.platformComponents ?? {})) {
      const base = bases.find((each) => each.name === name);
      if (!base) continue;
      for (const [path, value] of Object.entries(table)) {
        if (spec.has(path)) fail(`${at}system.${name}.components ${path} is in the component spec; set it under ${at}components`);
        const known = path.startsWith(`${COMP}.`) ? lookup(base!.tree, path) : undefined;
        if (!known) fail(`${at}system.${name}.components ${path} is not a component token base ${name} has`);
        component(`${at}system.${name}.components`, path, value, known!.type);
      }
    }
    // The theme's faces, in the theme's own set: every mode and every platform family has them.
    if (mode === first && at === "") {
      for (const [key, face] of Object.entries(theme.fonts ?? {})) put(roles, FONTS[key], { $type: key === "icon" ? "string" : "fontFamily", $value: face });
      // One face for everything: display follows body when the theme sets body alone, as the type roles' faces do.
      if (theme.fonts?.body !== undefined && theme.fonts.display === undefined) put(roles, FONTS.display, { $type: "fontFamily", $value: `{${FONTS.body}}` });
    }
    const palette = Object.fromEntries([
      ...Object.entries(own.palette).map(([key, hex]) => [key, { $value: srgb(hex) }]),
      ...Object.entries(derived[mode]).map(([key, { hex, description }]) => [key, { $value: srgb(hex), $description: description }]),
    ]);
    return { ...(Object.keys(palette).length && { palette: { $type: "color", ...palette } }), ...roles };
  };
  add("theme", layer(first, { palette: { ...given }, roles: theme.roles, platform: theme.platform, components: theme.components, tokens: theme.tokens, platformComponents: theme.platformComponents }, ""), "theme");
  // A partial document leaves out a mode whose own tables fail, so the other modes still compile.
  const kept = [modes[0]!];
  for (const mode of modes.slice(1)) {
    try { add(`theme.${mode.name}`, layer(mode.name, theme.modes && Object.hasOwn(theme.modes, mode.name) ? theme.modes[mode.name] : { palette: {}, roles: {}, platform: {} }, `modes.${mode.name}.`), "theme"); }
    catch (error) { if (!partial || !(error instanceof ThemeError)) throw error; continue; }
    kept.push(mode);
  }
  const ref = (name: string) => ({ $ref: `#/sets/${name}` });
  if (modes.length === 1) return { version: "2025.10", name: theme.name, sets, resolutionOrder: stack(first).map(ref) };
  return {
    version: "2025.10", name: theme.name, sets,
    modifiers: {
      mode: {
        contexts: Object.fromEntries(kept.map(({ name }) => [name, stack(name).map(ref)])),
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

/** The ratio a role pair must read at, and the [contrast] exception that set it, if one did. */
type Floor = (fg: string, bg: string, ratio: number) => [number, string?];
/** What a theme holds its resolutions to beyond the roles' own floors: its exceptions, the pairs it requires, the
 * exception for a pair, pending or not, and the default mode, whose values sit in the plain tables. */
interface Checks { floor: Floor; pairs: ContrastPair[]; exceptionFor: (fg: string, bg: string) => HeldException | undefined; first?: string }

// A theme's checks: each role pair's own ratio, or the min its approved exception gives, and its required pairs.
const checksOf = (theme: Theme, first: string): Checks => ({
  floor: (fg, bg, ratio) => {
    const excepted = approved(theme).find((each) => each.fg === fg && each.bg === bg);
    return excepted ? [excepted.min, excepted.name] : [ratio];
  },
  pairs: theme.pairs ?? [],
  exceptionFor: (fg, bg) => Object.values(theme.contrast ?? {}).find((each) => each.fg === fg && each.bg === bg),
  first,
});
const NO_CHECKS: Checks = { floor: (_fg, _bg, ratio) => [ratio], pairs: [], exceptionFor: () => undefined };

// Each exception names a pair the build checks, fg a role whose contrast lists bg, lowers its floor, and is the only
// exception for its pair, whichever file gave it.
const checkExceptions = (theme: Theme) => {
  const exceptions = Object.values(theme.contrast ?? {});
  for (const { name, fg, bg, min } of exceptions) {
    const where = `the ${name} exception`;
    const role = roleAt(fg);
    if (!role?.contrast) fail(`${where} fg ${fg} is not a role the build holds to a ratio (those are the roles docs/theme.md's contrast table lists); a pair of other tokens is a required pair`);
    if (!role!.contrast!.on.includes(bg)) fail(`${where} ${fg} on ${bg} is not a pair the build checks; ${fg} reads on ${role!.contrast!.on.join(", ")}`);
    if (min >= role!.contrast!.ratio) fail(`${where} min ${min} is not below the ${role!.contrast!.ratio}:1 floor of ${fg}, so it excepts nothing; ${removeHint(theme, name)}`);
    const twin = exceptions.find((each) => each.name !== name && each.fg === fg && each.bg === bg);
    if (twin) fail(`the ${twin.name} exception and ${where} both except ${fg} on ${bg}; keep one (a theme drops a kit's with drop = true)`);
  }
};

/** A problem as a check found it, placed: its id given, its approval not yet. */
type Placed = FoundProblem & { id: string };
/** Modes that do not hold, or addon checks that fail: the error, with each problem as data. `found` keeps a mode's
 * problems as placed, so that the approvals of every mode and family are gathered at once. */
export class Unheld extends Error {
  constructor(message: string, readonly problems: Problem[], readonly found: Placed[] = []) { super(message); }
}
// Every failure of a set of modes as one error, each mode's block in turn. An approval spans every mode and family, so
// the problems it covers are gathered across all of them; a new exception's name is free among the theme's `exceptions`.
const unheld = (errors: Unheld[], exceptions?: Theme["contrast"]) => {
  const found = errors.flatMap((each) => each.found);
  return new Unheld(errors.map((each) => each.message).join("\n"), covering(found, exceptions), found);
};

/** A problem's id: its kind, the check that found it, where it is (the platform and mode, or the file), the token and
 * the background, so the same problem in the same place has the same id on every run. The default mode is `default`,
 * which no mode is named, so a theme that gains [modes] keeps its ids. */
export const problemId = ({ kind, check, platform, mode, token, file, bg }: Omit<Problem, "id">, first?: string) => {
  const place = mode === undefined ? undefined : `${platform ? `${platform}/` : ""}${mode === first ? "default" : mode}`;
  return [kind, check, place, token ?? file, bg].filter((part) => part !== undefined).join(":");
};

// An exception's name for a role pair: the paths without `color.` and `.default`, as `on-accent-2-on-accent-2`.
const nameFor = ({ fg, bg }: { fg: string; bg: string }) => [fg, bg].map((path) => path.replace(/^color\./, "").replace(/\.default$/, "").replaceAll(".", "-")).join("-on-");

/**
 * Each problem an approval can cover, with that approval whole: the exception lowers its role pair in every mode and
 * family, so it lists every problem of the pair it clears and the lowest ratio among them, the `min` it records. It
 * is the pair's own exception, or a new one whose name no exception of another pair has, the kits' included, so it
 * replaces none.
 */
export const covering = (problems: Placed[], exceptions: Theme["contrast"] = {}): Problem[] => {
  const key = ({ fg, bg }: { fg: string; bg: string }) => `pair:${fg}:${bg}`;
  const pairs = new Map<string, { covers: string[]; min: number }>();
  for (const { id, pair, reads } of problems) {
    if (!pair || reads === undefined) continue;
    const found = pairs.get(key(pair)) ?? pairs.set(key(pair), { covers: [], min: reads }).get(key(pair))!;
    found.covers.push(id);
    found.min = Math.min(found.min, reads);
  }
  const named = (pair: { fg: string; bg: string }, exception: string | undefined) => {
    if (exception !== undefined) return exception;
    let name = nameFor(pair);
    for (let n = 2; Object.hasOwn(exceptions, name); n++) name = `${nameFor(pair)}-${n}`;
    return name;
  };
  return problems.map(({ pair, exception, pending, ...problem }): Problem => {
    if (!pair) return problem;
    const { covers, min } = pairs.get(key(pair))!;
    return { ...problem, approve: { id: key(pair), state: pending ? "pending" : "open", key: `contrast.exceptions.${named(pair, exception)}`, record: { fg: pair.fg, bg: pair.bg, min }, covers } };
  });
};

// A fix key: the mode it is under, if not the default, the table and the path.
const FIX_KEY = /^(?:modes\.([^.]+)\.)?(roles|components|palette|system\.([^.]+)\.(?:roles|components))\.(.+)$/;
// The tables a fix key names, in a theme or one of its modes.
const tablesAt = (theme: Theme | ModeTables, table: string, create: boolean): Record<string, string | number> | undefined => {
  const system = table.match(/^system\.([^.]+)\.(roles|components)$/);
  if (system) {
    const group = system[2] === "roles" ? "platform" : "platformComponents";
    const tables = (theme[group] ??= {}) as Record<string, Record<string, string | number>>;
    return create ? (tables[system[1]!] ??= {}) : tables[system[1]!];
  }
  const field = table as "roles" | "components" | "palette";
  return create ? (theme[field] ??= {}) : theme[field];
};

/** The theme with one value set at a fix key, as theme.toml would read with that line written. */
export const withValue = (theme: Theme, key: string, value: string): Theme => {
  const [, mode, table, , path] = key.match(FIX_KEY) ?? fail(`${key} is not a key a fix sets`);
  const copy = structuredClone(theme);
  const at = mode === undefined ? copy : ((copy.modes ??= {})[mode] ??= { palette: {}, roles: {}, platform: {} });
  tablesAt(at, table!, true)![path!] = value;
  return copy;
};

/**
 * Where a fix for a colour goes: the key itself while the theme sets the value as a hex or not at all, the palette
 * entry the value names when it names one, or undefined when it names something else, such as a derived colour or
 * another token, whose own value is not one a fix sets.
 */
/**
 * What else a palette fix moves: each table key whose value names the entry, in the plain tables and every mode's, and
 * each [derived] colour that reads it. A mode whose own palette has the name keeps its own colour for a plain-table fix.
 */
export const movedBy = (theme: Theme, key: string): string[] => {
  const [, mode, table, , name] = key.match(FIX_KEY) ?? [];
  if (table !== "palette") return [];
  const users = (tables: Theme | ModeTables, at: string) => [
    ...["roles", "components"].flatMap((each) => Object.entries(tablesAt(tables, each, false) ?? {}).filter(([, value]) => value === name).map(([path]) => `${at}${each}.${path}`)),
    ...Object.entries({ ...tables.platform }).flatMap(([platform, values]) => Object.entries(values).filter(([, value]) => value === name).map(([path]) => `${at}system.${platform}.roles.${path}`)),
    ...Object.entries(tables.derived ?? {}).filter(([, rule]) => JSON.stringify(rule).includes(JSON.stringify(name))).map(([derived]) => `${at}derived.${derived}`),
  ];
  const modes = Object.entries(theme.modes ?? {}).filter(([each, tables]) => (mode === undefined ? !Object.hasOwn(tables.palette ?? {}, name!) : each === mode));
  // The plain tables reach every mode, so a mode's palette entry moves the plain roles that name it there too.
  return [...users(theme, ""), ...modes.flatMap(([each, tables]) => users(tables, `modes.${each}.`))];
};

export const fixTarget = (theme: Theme, key: string): string | undefined => {
  const [, mode, table, , path] = key.match(FIX_KEY) ?? [];
  if (table === undefined || table === "palette") return key;
  const own = mode === undefined ? undefined : theme.modes?.[mode];
  const value = (own && tablesAt(own, table, false)?.[path!]) ?? tablesAt(theme, table, false)?.[path!];
  if (value === undefined || (typeof value === "string" && HEX.test(value))) return key;
  if (typeof value !== "string") return undefined;
  if (own && Object.hasOwn(own.palette ?? {}, value)) return `modes.${mode}.palette.${value}`;
  if (Object.hasOwn(theme.palette, value)) return `palette.${value}`;
  return undefined;
};

// The colour nearest `hex` that reads at every ratio given on its backgrounds: the same hue and chroma, at the HCT tone
// closest to its own, or undefined when no tone does.
const nearestPassing = (hex: string, pairs: Measured[]) => {
  const { hue, chroma, tone } = Hct.fromInt(argbFromHex(hex));
  const passes = (candidate: string) => pairs.every(({ bgHex, needs }) => contrast(candidate, bgHex) >= needs);
  for (let step = 0.5; step <= 100; step += 0.5) {
    for (const at of [tone - step, tone + step]) {
      if (at < 0 || at > 100) continue;
      const candidate = hexFromArgb(Hct.from(hue, chroma, at).toInt());
      if (passes(candidate)) return candidate;
    }
  }
  return undefined;
};

// The theme.toml table a token's value sits in for a mode: a core role's in [roles], a spec component token's in
// [components], and in a platform's family any other in [system.<name>.roles] or, for a component token, its
// [system.<name>.components]; each under [modes.<mode>] for a mode that is not the default. A fix is a candidate
// until a full resolve with it set adds no problem (build.ts).
const fixKey = (path: string, mode: string, first: string | undefined, platform: string | undefined) => {
  const table = roleAt(path) ? "roles"
    : componentTokens().some((token) => token.path === path) ? "components"
      : platform === undefined ? undefined
        : `system.${platform}.${path.startsWith(`${COMP}.`) ? "components" : "roles"}`;
  if (table === undefined || first === undefined) return undefined;
  return `${mode === first ? "" : `modes.${mode}.`}${table}.${path}`;
};

// What a mode's resolved tokens must be: a scheme that matches the colours, and every contrast pair the roles and the
// drawn components need. A mode that breaks either fails, naming it, the pair and the ratio. Each contrast problem
// carries the nearest value that passes every pair the colour it sets is measured in, in this mode.
export const problemsIn = (mode: ThemeMode, tokens: Token[], components: Token[], { floor, pairs, exceptionFor, first }: Checks, platform?: string): FoundProblem[] => {
  const byPath = new Map(tokens.map((token) => [token.path, token]));
  const problems: FoundProblem[] = [];
  const measuredPairs: Measured[] = [];
  // A colour the checks read must be opaque and in a shape with a hex; one that is not cannot be held to a ratio, so it fails.
  const measured = (path: string) => {
    const hex = hexOf(byPath.get(path));
    if (!hex) problems.push({ kind: "opaque", check: "role", token: path, message: `${path} is not an opaque colour, so no ratio can be measured for it` });
    return hex;
  };
  const [surface, text] = [measured("color.surface.default"), measured("color.text.default")];
  if (surface && text) {
    const actual: Scheme = luminance(surface) < luminance(text) ? "dark" : "light";
    if (actual !== mode.scheme) {
      problems.push({ kind: "scheme", token: "color.surface.default", message: `its scheme is ${mode.scheme}, but color.surface.default (${surface}) is ${actual === "dark" ? "darker" : "lighter"} than color.text.default (${text}); state scheme = "${actual}" for it: in the modes setting beside default = "<name>" for the default mode, or in the mode ${mode.name} for another` });
    }
  }
  const seen = new Set(["color.surface.default", "color.text.default"]);
  for (const role of ROLES) {
    if (!role.contrast) continue;
    const fg = seen.has(role.path) ? hexOf(byPath.get(role.path)) : (seen.add(role.path), measured(role.path));
    for (const on of role.contrast.on) {
      const bg = seen.has(on) ? hexOf(byPath.get(on)) : (seen.add(on), measured(on));
      if (!fg || !bg) continue;
      const reads = contrast(fg, bg);
      const [needs, excepted] = floor(role.path, on, role.contrast.ratio);
      measuredPairs.push({ fg: role.path, fgHex: fg, bgHex: bg, needs });
      if (reads >= needs) continue;
      const exception = exceptionFor(role.path, on);
      const waiting = exception?.why === undefined ? exception?.name : undefined;
      problems.push({
        kind: "contrast", check: "role", token: role.path, bg: on, reads: Math.floor(reads * 100) / 100, needs, pair: { fg: role.path, bg: on },
        ...(exception && { exception: exception.name, ...(waiting && { pending: true }) }),
        message: `${role.path} (${fg}) reads ${reads.toFixed(2)}:1 on ${on} (${bg}), below the ${needs}:1 it needs${excepted ? ` with the ${excepted} exception` : ""}${waiting ? `; approval pending: add a reason for the ${waiting} exception, which lowers nothing until a person gives one` : ""}`,
      });
    }
  }
  // The theme's required pairs, where this resolution has both tokens: a platform's own token is in its family alone.
  const every = new Map([...tokens, ...components].map((token) => [token.path, token]));
  for (const { fg, bg, min } of pairs) {
    if (!every.has(fg) || !every.has(bg)) continue;
    const [fore, back] = [fg, bg].map((path) => hexOf(every.get(path)));
    if (!fore || !back) { problems.push({ kind: "opaque", check: "required", token: fg, bg, message: `the required pair ${fg} on ${bg} is not an opaque pair, so no ratio can be measured for it` }); continue; }
    const reads = contrast(fore, back);
    measuredPairs.push({ fg, fgHex: fore, bgHex: back, needs: min });
    if (reads < min) problems.push({ kind: "contrast", check: "required", token: fg, bg, reads: Math.floor(reads * 100) / 100, needs: min, message: `${fg} (${fore}) reads ${reads.toFixed(2)}:1 on ${bg} (${back}), below the ${min}:1 that the required pair needs` });
  }
  const all = [...problems, ...contrastProblems(tokens, components, undefined, { floor: (fg, bg, ratio) => floor(fg, bg, ratio)[0], exceptionFor, measured: measuredPairs })];
  // One fix per foreground: the nearest colour that passes every pair it is measured in, the passing ones too.
  const fixes = new Map<string, { key: string; value: string } | undefined>();
  const fixFor = (token: string) => {
    if (!fixes.has(token)) {
      const own = measuredPairs.filter((each) => each.fg === token);
      const key = fixKey(token, mode.name, first, platform);
      const value = key && own.length ? nearestPassing(own[0]!.fgHex, own) : undefined;
      fixes.set(token, key && value ? { key, value } : undefined);
    }
    return fixes.get(token);
  };
  // A drawn pair that draws its roles' own colours is the roles' to fix, so the fix sets the role.
  return all.map((problem) => {
    const fix = problem.kind === "contrast" && problem.token ? fixFor(problem.pair?.fg ?? problem.token) : undefined;
    return fix ? { ...problem, fix } : problem;
  });
};

// The document's permutations: one per context of its mode modifier, the default first, or one with no input when it
// has none, each with its mode (`modes` says which, by name). Each is the sources of its sets merged in resolution order.
// shortcut: reads only references to its own sets and modifiers with inline sources, which is all compile() writes;
// read file references and more modifiers when a project needs them.
export const apply = (document: ResolverDocument, modes: ThemeMode[], platform?: string, checks: Checks = NO_CHECKS): Permutation[] => {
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
    // A pair one check measures twice (a drawn part in two variants) is one problem; two checks keep one each.
    const ids = new Set<string>();
    const broken = problemsIn(mode, permutation.tokens, permutation.components, checks, platform).flatMap((each) => {
      const placed = { ...each, mode: mode.name, ...(platform && { platform }) };
      const id = problemId(placed, checks.first);
      if (ids.has(id)) return [];
      ids.add(id);
      return [{ id, ...placed }];
    });
    if (broken.length) failing.push(new Unheld(`the mode "${mode.name}"${platform ? ` of the system ${platform}` : ""} does not hold:\n${broken.map((each) => each.message).join("\n")}`, covering(broken), broken));
    return permutation;
  };
  // Every mode is checked before any fails, so the error lists each mode's problems.
  const failing: Unheld[] = [];
  const held = (permutations: Permutation[]) => {
    if (failing.length) throw unheld(failing);
    return permutations;
  };
  const modifier = document.resolutionOrder.length === 1 ? document.resolutionOrder[0].$ref.match(/^#\/modifiers\/([^/]+)$/)?.[1] : undefined;
  if (modifier === undefined) return held([permutationOf({}, modes[0], layersOf(document.resolutionOrder))]);
  const contexts = document.modifiers && Object.hasOwn(document.modifiers, modifier) ? document.modifiers[modifier].contexts : undefined;
  if (!contexts) throw new Error(`resolver: ${document.resolutionOrder[0].$ref} is not one of this document's modifiers`);
  return held(Object.entries(contexts).map(([context, refs]) => permutationOf({ [modifier]: context }, modes.find((each) => each.name === context), layersOf(refs))));
};

/** The theme's resolutions: its document applied to its modes. */
export const permutationsOf = (theme: Theme, loaded: LoadedBases, inputs: { name: string; result: InputResult }[] = [], platform?: string): Permutation[] => {
  try { return apply(compile(theme, loaded, inputs), loaded.modes, platform, checksOf(theme, loaded.modes[0]!.name)).map((each) => (platform ? { ...each, platform } : each)); }
  catch (error) { throw inPlatform(error, platform); }
};

// An error inside a platform's family says which platform, unless it already does.
const inPlatform = (error: unknown, platform: string | undefined) => {
  const message = (error as Error).message;
  if (platform === undefined || message.includes(`the system ${platform}`)) return error;
  return new Error(`in the system ${platform}: ${message}`, { cause: error });
};

// The theme with none of its own values: its name, chain and modes only, so it resolves to its bases alone.
const bare = (theme: Theme): Theme => ({
  file: theme.file, name: theme.name, base: theme.base, palette: {}, roles: {}, platform: {},
  ...(theme.modes && { modes: Object.fromEntries(Object.entries(theme.modes).map(([name, { scheme, media }]) => [name, { ...(scheme && { scheme }), ...(media && { media }), palette: {}, roles: {}, platform: {} }])) }),
});

/**
 * The problems of resolutions an output adapted, such as a family with a Look applied, held to the theme's own checks
 * (its approved exceptions and required pairs) as the build holds the theme's own resolutions. Each names its mode.
 */
export const adaptedProblems = (theme: Theme, permutations: Permutation[], platform?: string) => {
  const checks = checksOf(theme, permutations[0]?.mode.name ?? "");
  return permutations.flatMap((each) => problemsIn(each.mode, each.tokens, each.components, checks, platform).map((problem) => ({ ...problem, mode: each.mode.name })));
};

/** What a build resolves: the theme's own resolutions, and one family for each platform it declares or an output needs. */
export interface Resolved {
  modes: ThemeMode[];
  permutations: Permutation[];
  platforms: Record<string, SystemResolution>;
  /** The foundation's base chain alone in the theme's modes, when a platform follows a foundation that is no design system (`foundationLanguage`). */
  language?: Permutation[];
  /** The mapping table of every base in any chain the build loaded, the theme's own and each platform's, by base name, for the default mode. */
  mappings: Record<string, Mapping>;
  /** Each [contrast] exception, with the floor it lowers and the lowest ratio its pair reads, where. */
  contrast: ContrastRead[];
  /** The theme's required pairs, and the kit pairs it lowers. */
  pairs: ContrastPair[];
  lowered: LoweredPair[];
}
/** A [contrast] exception as the build measured it: the pair's own floor, and its lowest ratio across every mode and family. */
export interface ContrastRead extends ContrastException {
  floor: number;
  reads: number;
  mode: string;
  platform?: string;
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
 * (`[system.<name>.*]`, a mode's too) applied to it alone. Platforms are separate documents, not a second modifier: a
 * modifier cannot read another's contexts (§4.1.5.1), and a platform base's values depend on the mode's scheme, which it
 * is asked for and nothing else. A Look applies over them, per mode (look.ts).
 */
export const resolveAll = async (
  theme: Theme, bases: BasePart[], tokensOf: (base: BasePart, mode: ThemeMode) => ReturnType<BasePart["tokens"]>,
  optionsOf: (base: BasePart) => Record<string, unknown>, inputs: { name: string; result: InputResult }[], needed: Needed[] = [], foundationLanguage = false,
): Promise<Resolved> => {
  checkExceptions(theme);
  foundationOf(theme, bases);
  const platforms = platformsFor(theme, bases, needed);
  const own = await loadBases(theme, bases, tokensOf, optionsOf);
  // Every family is checked before any fails, so the error lists every mode that does not hold, in every family.
  const failing: Unheld[] = [];
  const holding = (resolve: () => Permutation[]) => {
    try { return resolve(); }
    catch (error) { if (!(error instanceof Unheld)) throw error; failing.push(error); return []; }
  };
  const resolved: Resolved = { modes: own.modes, permutations: holding(() => permutationsOf(theme, own, inputs)), platforms: {}, mappings: { ...own.mappings }, contrast: [], pairs: theme.pairs ?? [], lowered: theme.lowered ?? [] };
  // A platform that follows a foundation that is no design system takes that foundation's values alone: its base's chain,
  // Tartan's included.
  if (foundationLanguage) {
    const standing = foundationOf(theme, bases);
    const alone = new Set(chain(standing, bases).map((base) => base.name));
    resolved.language = permutationsOf(bare(theme), { ...own, byMode: Object.fromEntries(Object.entries(own.byMode).map(([mode, list]) => [mode, list.filter((each) => alone.has(each.name))])) });
  }
  for (const name of platforms) {
    const loaded = await loadBases(theme, bases, tokensOf, optionsOf, name).catch((error) => { throw inPlatform(error, name); });
    // A path the platform's base sets is the platform's to set, in its own tables: [tokens] is for the theme's own tokens.
    // Tartan has no tables of its own, so the theme's [tokens] reach its family as they reach the theme's own.
    const held = name === TARTAN ? [] : loaded.modes.map((mode) => loaded.byMode[mode.name].find((each) => each.name === name)).filter((each) => each !== undefined);
    for (const [table, path] of tokenPaths(theme)) {
      if (held.some((each) => lookup(each!.tree, path))) fail(`${table} ${path} is a token of the design system ${name}; set it under ${table.replace(/tokens$/, "")}system.${name}.roles`);
    }
    Object.assign(resolved.mappings, loaded.mappings);
    // The language alone: the platform base's own chain, in the theme's modes, with none of the theme's bases or tables.
    const alone = new Set(chain(name, bases).map((base) => base.name));
    const languageBases = { ...loaded, byMode: Object.fromEntries(Object.entries(loaded.byMode).map(([mode, list]) => [mode, list.filter((each) => alone.has(each.name))])) };
    resolved.platforms[name] = { permutations: holding(() => permutationsOf(theme, loaded, inputs, name)), mapping: loaded.mappings[name] ?? {}, language: permutationsOf(bare(theme), languageBases, [], name) };
  }
  if (failing.length) throw unheld(failing, theme.contrast);
  const families: [string | undefined, Permutation[]][] = [[undefined, resolved.permutations], ...Object.entries(resolved.platforms).map(([name, { permutations }]): [string, Permutation[]] => [name, permutations])];
  // Every exception, pending ones too, must except something; only the approved ones lower a floor and reach the outputs.
  const read = Object.values(theme.contrast ?? {}).map((exception) => {
    let worst: { reads: number; mode: string; platform?: string } | undefined;
    for (const [platform, permutations] of families) {
      for (const { mode, tokens } of permutations) {
        const [fg, bg] = [exception.fg, exception.bg].map((path) => hexOf(tokens.find((token) => token.path === path)));
        const reads = fg && bg ? contrast(fg, bg) : undefined;
        if (reads !== undefined && (!worst || reads < worst.reads)) worst = { reads, mode: mode.name, ...(platform && { platform }) };
      }
    }
    // Every mode has both roles as opaque colours, or its contrast check would have failed it.
    const floor = roleAt(exception.fg)!.contrast!.ratio;
    if (worst!.reads >= floor) fail(`the ${exception.name} exception ${exception.fg} on ${exception.bg} reads ${worst!.reads.toFixed(2)}:1 at worst, at or above its ${floor}:1 floor in every mode and family, so it excepts nothing; ${removeHint(theme, exception.name)}`);
    return { ...exception, floor, ...worst!, reads: Math.floor(worst!.reads * 100) / 100 };
  });
  resolved.contrast = read.filter((each): each is ContrastRead => each.why !== undefined);
  // A required pair must name tokens some resolution has, or it checks nothing.
  for (const { fg, bg } of theme.pairs ?? []) {
    const found = families.some(([, permutations]) => permutations.some(({ tokens, components }) => [fg, bg].every((path) => [...tokens, ...components].some((token) => token.path === path))));
    if (!found) fail(`the required pair ${fg} on ${bg} names a token no mode or system's family has, so it checks nothing`);
  }
  return resolved;
};
