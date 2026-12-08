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

/**
 * The output that draws `platform` in studio, following `follows`: the renderer of the system's own addon that names the
 * platform in `draws`, else the core's web renderer (`breacan/web`'s `web` output). It fails when neither is installed.
 */
export const drawerOf = (addons: Addon[], platform: Platform, follows: string): string => {
  const draws = (part: Addon["parts"][number]): part is OutputPart => part.kind === "output" && typeof part.render === "function";
  const owner = addons.find((addon) => addon.parts.some((part) => part.kind === "base" && part.name === follows && part.system));
  const own = owner?.parts.find((part) => draws(part) && part.draws?.includes(platform));
  if (own) return own.name;
  if (addons.some((addon) => addon.parts.some((part) => draws(part) && part.name === "web"))) return "web";
  throw new Error(`nothing draws ${platform}: ${follows} has no renderer for it, and the web renderer is not installed; add breacan/web to addons in ${CONFIG}`);
};
