// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The platforms: where an app runs (web, ios, android). A platform is on when an installed output runs on it
// (`OutputPart.platforms`) or the config's `platforms` map names it. Each one that is on follows one design system, its default when that is
// installed (`BasePart.defaultFor`) and else the foundation, and has one blend: how far it follows that system. The
// config's `platforms` map holds the blend, switches a platform off with `false`, and names the system it follows when
// that is not its default (docs/blend.md).
import { PLATFORMS, type Addon, type BasePart, type Config, type OutputFile, type OutputPart, type Platform, type PlatformState } from "./addon.ts";
import { BLEND_DEFAULT } from "./blend.ts";
import { chain, TARTAN } from "./theme.ts";
import { CONFIG } from "./wire.ts";

// `bunx breacan` runs the CLI from its own copy of the core while the config imports the project's, so an error class
// the build throws is not the class an output checks against. Each error carries a brand from the global symbol
// registry, which every copy shares, and `instanceof` reads the brand.
const branded = (key: string) => {
  const brand = Symbol.for(`breacan.${key}`);
  return class extends Error {
    readonly [brand] = true;
    static [Symbol.hasInstance](value: unknown) { return typeof value === "object" && value !== null && (value as Record<symbol, unknown>)[brand] === true; }
  };
};

/** What `layer(platform)` throws for a platform that is off, so a built-in output that writes a platform's files only
 * where it is on (the DTCG output, Web's) tells it from a layer that fails. */
export class PlatformOff extends branded("platform-off") {}

// The mark on the empty list `output(name, { ifPresent: true })` gives for a lacking output, so a reader such as
// readWeb learns absence from the lookup itself, not from an error that a writer the lookup ran might throw. A
// registered symbol, so an addon's own copy of the core reads the build's mark.
const absent = Symbol.for("breacan.output-absent");
/** The files `output(name, { ifPresent: true })` gives for an output the project lacks: none, marked so. */
export const absentFiles = (): OutputFile[] => Object.defineProperty([], absent, { value: true });
/** Whether `files` is what `output(name, { ifPresent: true })` gave for an output the project lacks. */
export const isAbsent = (files: readonly unknown[]) => (files as unknown as Record<symbol, unknown>)[absent] === true;

/**
 * The addon of each platform's own design system, which `breacan add` offers to install for an output that runs on
 * several platforms, before either addon is installed to read, with the name of its base. Once installed, the base's `defaultFor` is what the build
 * reads; tests/own-systems.test.ts holds the two to each other.
 */
export const OWN_SYSTEM: Partial<Record<Platform, { addon: string; base: string }>> = { ios: { addon: "@breacan/apple", base: "apple" }, android: { addon: "@breacan/material", base: "material" } };

// A plain record, as an object literal makes: not a list, a Map or another class.
const isTable = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(value));

/** Each platform an output runs on, in the order of PLATFORMS. */
export const appearing = (outputs: Pick<OutputPart, "platforms">[]): Platform[] => PLATFORMS.filter((platform) => outputs.some((output) => output.platforms?.includes(platform)));

/** The outputs that run: each with no platforms, and each with at least one platform the config does not switch off. */
export const outputsOn = <O extends Pick<OutputPart, "platforms">>(config: Config, outputs: O[]): O[] =>
  outputs.filter((output) => !output.platforms?.length || output.platforms.some((platform) => config.platforms?.[platform] !== false));

/**
 * Checks the config's `platforms` map: each key a platform, whether or not an output here runs on it, and
 * each value a blend, `false`, or `{ follows, blend }` whose `follows` is a design system here. A bad
 * entry fails, naming it. A blend's own words are read when the build applies it.
 */
export const checkPlatforms = (config: Config, bases: BasePart[]) => {
  const given = config.platforms;
  if (given === undefined) return;
  if (!isTable(given)) throw new Error(`${CONFIG}: platforms must map each platform (${PLATFORMS.join(", ")}) to its blend, such as { web: "branded" }`);
  // Tartan is a design system too, the core's own, so any platform may follow it by name.
  const systems = bases.filter(isDesignSystem).map((base) => base.name);
  for (const [platform, value] of Object.entries(given)) {
    const at = `${CONFIG}: platforms.${platform}`;
    if (!(PLATFORMS as readonly string[]).includes(platform)) throw new Error(`${CONFIG}: platforms names "${platform}", which is not a platform (platforms: ${PLATFORMS.join(", ")})`);
    if (value === false) continue;
    if (typeof value === "string") { if (!value.trim()) throw new Error(`${at} is empty; give a blend such as "theme" or "branded"`); continue; }
    // `setting` was the blend's old key: the entry fails with the line to write in its place.
    if (isTable(value) && Object.hasOwn(value, "setting")) {
      const line = Object.entries(value).map(([key, each]) => `${key === "setting" ? "blend" : key}: ${JSON.stringify(each)}`).join(", ");
      throw new Error(`${at}: the key "setting" is gone, renamed to blend; write ${platform}: { ${line} }`);
    }
    if (!isTable(value) || typeof value.follows !== "string" || (value.blend !== undefined && (typeof value.blend !== "string" || !value.blend.trim())) || Object.keys(value).some((key) => key !== "follows" && key !== "blend")) {
      throw new Error(`${at} must be a blend such as "branded", false to switch ${platform} off, or { follows: "<system>", blend: "<blend>" }, not ${JSON.stringify(value)}`);
    }
    if (!systems.includes(value.follows)) throw new Error(`${at} follows "${value.follows}", which is not a design system here (systems: ${systems.join(", ") || "none"})`);
  }
};

// The installed system a platform follows by default, if any: the one base that names it in `defaultFor`.
const defaultSystem = (platform: Platform, bases: BasePart[]) => {
  const claims = bases.filter((base) => base.system && base.defaultFor?.includes(platform)).map((base) => base.name);
  if (claims.length > 1) throw new Error(`${claims.join(" and ")} are each the default system for ${platform}; say which one it follows with platforms: { ${platform}: { follows: "${claims[0]}" } } in ${CONFIG}`);
  return claims[0];
};

/**
 * Each platform that is on (an output runs on it or the config names it, and not with `false`), in the order of
 * PLATFORMS, with the system it follows and its blend: the system the
 * config names, else its default system when installed, else `foundation`; and the config's blend, else "theme".
 */
export const platformStates = (config: Config, outputs: OutputPart[], bases: BasePart[], foundation: string): Partial<Record<Platform, PlatformState>> =>
  Object.fromEntries(PLATFORMS.filter((platform) => config.platforms?.[platform] !== undefined || appearing(outputs).includes(platform)).flatMap((platform) => {
    const given = config.platforms?.[platform];
    if (given === false) return [];
    const follows = (isTable(given) ? given.follows : undefined) ?? defaultSystem(platform, bases) ?? foundation;
    const blend = (typeof given === "string" ? given : given?.blend) ?? BLEND_DEFAULT;
    return [[platform, { follows, blend }]];
  }));

/** Whether a base is a design system's: one marked `system: true`, or `tartan`, the core's own, which every system starts from. */
export const isDesignSystem = (base: BasePart): boolean => base.system === true || base.name === TARTAN;

/**
 * The bases of a system's chain, nearest first: the system's own base, then the one each names in `base`, down to the
 * root. It is the theme's own chain walk (`chain` in theme.ts), so a name no base has, or a chain that comes back to a
 * base, fails, naming the base.
 */
export const systemChain = (bases: BasePart[], system: string): BasePart[] => chain(system, bases).reverse();

/**
 * The renderer that draws `platform` in studio, following the system `follows`: walking the system's chain from the
 * system down to `tartan`, and `tartan` after a chain that does not hold it, the first base whose own renderer names
 * the platform in `draws`, or whose addon has an output renderer that does. `tartan`'s renderer draws every platform,
 * so only a list of addons without the core's has no drawer, and that fails, naming the system.
 */
export const drawerOf = (addons: Addon[], platform: Platform, follows: string): string => {
  const bases = addons.flatMap((addon) => addon.parts.filter((part): part is BasePart => part.kind === "base"));
  // The system's chain, then Tartan when the chain does not hold it: Tartan's renderer is the root of every one.
  const chained = systemChain(bases, follows);
  for (const base of [...chained, ...bases.filter((each) => each.name === TARTAN && !chained.includes(each))]) {
    if (!isDesignSystem(base)) continue;
    if (typeof base.render === "function" && base.draws?.includes(platform)) return base.name;
    const owner = addons.find((addon) => addon.parts.includes(base))!;
    const own = owner.parts.find((part): part is OutputPart => part.kind === "output" && typeof part.render === "function" && part.draws?.includes(platform) === true);
    if (own) return own.name;
  }
  throw new Error(`nothing draws ${platform}: no design system in ${follows}'s chain (${chained.map((base) => base.name).join(" → ") || "none"}) has a renderer for it, and ${TARTAN} is not installed`);
};
