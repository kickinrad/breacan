// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The platforms: where an app runs (web, ios, android). A platform is never added: it appears when an installed output
// runs on it (`OutputPart.platforms`). Each one that is on follows one design system, its default when that is
// installed (`BasePart.defaultFor`) and else the foundation, and has one setting: how far it follows that system. The
// config's `platforms` map holds the setting, switches a platform off with `false`, and names the system it follows when
// that is not its default (docs/settings.md).
import { PLATFORMS, type Addon, type BasePart, type Config, type OutputPart, type Platform, type PlatformState } from "./addon.ts";
import { LOOK_DEFAULT } from "./look.ts";
import { TARTAN } from "./theme.ts";
import { CONFIG } from "./wire.ts";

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
 * Checks the config's `platforms` map against the project's parts: each key a platform an output here runs on, and
 * each value a setting, `false`, or `{ follows, setting }` whose `follows` is a design system here. A bad
 * entry fails, naming it. A setting's own words are read when the build applies it.
 */
export const checkPlatforms = (config: Config, outputs: OutputPart[], bases: BasePart[]) => {
  const given = config.platforms;
  if (given === undefined) return;
  if (!isTable(given)) throw new Error(`${CONFIG}: platforms must map each platform (${PLATFORMS.join(", ")}) to its setting, such as { web: "branded" }`);
  const here = appearing(outputs);
  const systems = bases.filter((base) => base.system).map((base) => base.name);
  for (const [platform, value] of Object.entries(given)) {
    const at = `${CONFIG}: platforms.${platform}`;
    if (!(PLATFORMS as readonly string[]).includes(platform)) throw new Error(`${CONFIG}: platforms names "${platform}", which is not a platform (platforms: ${PLATFORMS.join(", ")})`);
    if (!here.includes(platform as Platform)) throw new Error(`${at}: no output here runs on ${platform} (platforms here: ${here.join(", ") || "none"}); remove it`);
    if (value === false) continue;
    if (typeof value === "string") { if (!value.trim()) throw new Error(`${at} is empty; give a setting such as "theme" or "branded"`); continue; }
    if (!isTable(value) || typeof value.follows !== "string" || (value.setting !== undefined && (typeof value.setting !== "string" || !value.setting.trim())) || Object.keys(value).some((key) => key !== "follows" && key !== "setting")) {
      throw new Error(`${at} must be a setting such as "branded", false to switch ${platform} off, or { follows: "<system>", setting: "<setting>" }, not ${JSON.stringify(value)}`);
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
 * Each platform that is on, in the order of PLATFORMS, with the system it follows and its setting: the system the
 * config names, else its default system when installed, else `foundation`; and the config's setting, else "theme".
 */
export const platformStates = (config: Config, outputs: OutputPart[], bases: BasePart[], foundation: string): Partial<Record<Platform, PlatformState>> =>
  Object.fromEntries(appearing(outputs).flatMap((platform) => {
    const given = config.platforms?.[platform];
    if (given === false) return [];
    const follows = (isTable(given) ? given.follows : undefined) ?? defaultSystem(platform, bases) ?? foundation;
    const setting = (typeof given === "string" ? given : given?.setting) ?? LOOK_DEFAULT;
    return [[platform, { follows, setting }]];
  }));

/** Whether a base is a design system's: one marked `system: true`, or `tartan`, the core's own, which every system starts from. */
export const isDesignSystem = (base: BasePart): boolean => base.system === true || base.name === TARTAN;

/**
 * The bases of a system's chain, nearest first: the system's own base, then the one each names in `base`, down to the
 * root. A name no base has ends the walk; a chain that comes back to a base fails, naming it.
 */
export const systemChain = (bases: BasePart[], system: string): BasePart[] => {
  const found: BasePart[] = [];
  for (let name: string | undefined = system; name !== undefined;) {
    const base = bases.find((each) => each.name === name);
    if (!base) break;
    if (found.includes(base)) throw new Error(`the base ${base.name} starts from itself through ${found.map((each) => each.name).join(" → ")}`);
    found.push(base);
    name = base.base;
  }
  return found;
};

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
