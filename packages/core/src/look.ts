// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Look: for an output that draws the theme in a design language (a platform base such as Apple or Material 3),
// which parts of the look take the language's own values and which keep the theme's. Each of the seven parts is a switch,
// and four presets name the common settings. An output declares each Look it has as one of its options (`looks` on
// the output part), and the core hands it the family with the Look applied (`context.looks`). docs/look.md has the model.
import { existsSync } from "node:fs";
import { chmod, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { CommandContext, OutputSummary, Permutation, Token } from "./addon.ts";
import { buildFresh } from "./add.ts";
import { inProject } from "./checks.ts";
import { describeFlags, readFlags } from "./cli.ts";
import { cssValue } from "./css.ts";
import { CONFIG, setOptions } from "./wire.ts";

/** The parts of a Look, each with the token groups it holds. A part's switch moves those groups and nothing else. */
export const LOOK_PARTS = {
  colour: ["color", "state"],
  type: ["type", "font"],
  shape: ["corner"],
  spacing: ["space", "size", "density"],
  motion: ["motion"],
  elevation: ["elevation"],
  icons: ["icon"],
} as const;
export type LookPart = keyof typeof LOOK_PARTS;
const PARTS = Object.keys(LOOK_PARTS) as LookPart[];

// `yours` was the name of the theme's own side of a Look: a preset or a switch value that is exactly it fails and names
// `theme`. Any other word that holds it, such as a platform `brand-yours`, is not it.
const retired = (text: string, where: string) => {
  const old = (each: string) => { const [part, to] = each.split("=").map((one) => one.trim()); return to === undefined ? part === "yours" : to === "yours"; };
  const pieces = text.split(",").map((each) => each.trim());
  if (!pieces.some(old)) return;
  const fixed = pieces.map((each) => (old(each) ? each.replace(/yours$/, "theme") : each)).join(", ");
  throw new Error(`${where}: ${JSON.stringify(text)} says yours, which is now theme: write ${JSON.stringify(fixed)}`);
};

/** For each part, true when it takes the language's values, false when it keeps the theme's. */
export type Look = Record<LookPart, boolean>;

// The presets besides the language's own, which takes every part: each with the parts it takes from the language.
// Tinted keeps your colour, Branded your colour, type and shape, and Theme keeps everything.
const PRESETS: Record<string, LookPart[]> = {
  tinted: PARTS.filter((part) => part !== "colour"),
  branded: ["spacing", "motion", "elevation", "icons"],
  theme: [],
};
/** The preset a Look option takes when the project sets none: every part keeps the theme's. */
export const LOOK_DEFAULT = "theme";

/** The presets of a Look in `language`, in order: the language's own name, then tinted, branded and theme. */
export const lookPresets = (language: string) => [language, ...Object.keys(PRESETS)];

const lookFrom = (taken: readonly LookPart[]): Look => Object.fromEntries(PARTS.map((part) => [part, taken.includes(part)])) as Look;
const presetLook = (name: string, language: string) => lookFrom(name === language ? PARTS : PRESETS[name]!);

/** The part a token path belongs to, by its first segment, or none for a path no part holds (`comp.*`, `md.sys.*`). */
export const lookPartOf = (path: string): LookPart | undefined => PARTS.find((part) => (LOOK_PARTS[part] as readonly string[]).includes(path.split(".")[0]!));

/**
 * A Look with `settings` applied in order, from `look`: each a preset, which sets every part, or `<part>=<language>` or
 * `<part>=theme`, such as `colour=apple`, which sets one. A bad setting fails, naming `where` and what a setting can be.
 */
export const setLook = (look: Look, language: string, settings: string[], where = "look"): Look => {
  let result = { ...look };
  for (const setting of settings) {
    retired(setting, where);
    const [part, to, ...rest] = setting.split("=").map((each) => each.trim());
    if (to === undefined && (part === language || Object.hasOwn(PRESETS, part!))) {
      result = presetLook(part!, language);
      continue;
    }
    if (to === undefined || rest.length || !(PARTS as string[]).includes(part!) || (to !== language && to !== "theme")) {
      throw new Error(`${where}: ${JSON.stringify(setting)} is not a preset (${lookPresets(language).join(", ")}) or a part set to ${language} or theme, such as colour=${language}; the parts are ${PARTS.join(", ")}`);
    }
    result[part as LookPart] = to === language;
  }
  return result;
};

/**
 * A Look option's value read as the parts it takes from `language`: one preset first, then each part that differs
 * from it, once, comma-separated, such as `"branded, colour=apple"`. A bad value fails, naming `where`, such as
 * `output apple, option look`.
 */
export const readLook = (value: string, language: string, where: string): Look => {
  retired(value, where);
  const [first, ...parts] = value.split(",").map((each) => each.trim()).filter(Boolean);
  const shape = `a Look is one preset (${lookPresets(language).join(", ")}), then each part that differs from it, once, such as "branded, colour=${language}"`;
  if (first === undefined) throw new Error(`${where} is empty; ${shape}`);
  if (first !== language && !Object.hasOwn(PRESETS, first)) throw new Error(`${where}: ${JSON.stringify(value)} starts with ${JSON.stringify(first)}, which is not a preset; ${shape}`);
  const seen = new Set<string>();
  for (const each of parts) {
    const part = each.split("=")[0]!.trim();
    if (!each.includes("=")) throw new Error(`${where}: ${JSON.stringify(value)} has ${JSON.stringify(each)} after its preset; ${shape}`);
    if (seen.has(part)) throw new Error(`${where}: ${JSON.stringify(value)} sets ${part} twice; ${shape}`);
    seen.add(part);
  }
  return setLook(presetLook(first, language), language, parts, where);
};

/** A Look as an option's value: the preset nearest to it, the first of a tie, then each part that differs from it. */
export const lookValue = (look: Look, language: string): string => {
  const ways = lookPresets(language).map((name) => {
    const preset = presetLook(name, language);
    return [name, ...PARTS.filter((part) => preset[part] !== look[part]).map((part) => `${part}=${look[part] ? language : "theme"}`)];
  });
  return ways.reduce((best, each) => (each.length < best.length ? each : best)).join(", ");
};

/**
 * A platform family with a Look applied, mode by mode. The family is the theme's: the theme's tables, kits and inputs over
 * the language's base. A token in a part the Look takes from the language gets the language's own value (`language`,
 * the base with none of the theme's), even where the theme set its own; a part that keeps the theme's stays as the family has
 * it. Every token that aliases a moved one follows it (`md.sys.color.primary`, a component token). A composite value,
 * such as a text style, moves whole, since all its fields lie in one part.
 */
export const applyLook = (family: Permutation[], language: Permutation[], look: Look): { permutations: Permutation[]; changes: LookChange[] } => {
  const changes: LookChange[] = [];
  const permutations = family.map((each) => {
    const found = language.find((other) => other.mode.name === each.mode.name);
    if (!found) throw new Error(`the language has no resolution for the mode ${each.mode.name}`);
    const theirs = new Map(found.tokens.map((token) => [token.path, token]));
    const byPath = new Map([...each.tokens, ...each.components].map((token) => [token.path, token]));
    const moved = new Map<string, Token>();
    for (const token of each.tokens) {
      const part = lookPartOf(token.path);
      const source = part && look[part] ? theirs.get(token.path) : undefined;
      if (!source || source.type !== token.type) continue;
      // A text style's CSS value leaves out its tracking, so values are compared whole.
      const same = JSON.stringify(token.value) === JSON.stringify(source.value);
      if (same && !token.alias) continue;
      const { alias: _alias, ...rest } = token;
      // It keeps the language's own alias, so a later step that moves its target (Material's harmonizing) moves it too.
      moved.set(token.path, { ...rest, ...(source.alias && { alias: source.alias }), value: source.value, set: source.set, setBy: source.setBy } as Token);
      if (!same) changes.push({ mode: each.mode.name, path: token.path, from: cssValue(token), to: cssValue(source) });
    }
    // A token that aliases a moved one, directly or through others, takes its new value.
    const follow = (token: Token): Token => {
      if (moved.has(token.path)) return moved.get(token.path)!;
      let at = token.alias;
      while (at && !moved.has(at)) at = byPath.get(at)?.alias;
      return at ? ({ ...token, value: moved.get(at)!.value } as Token) : token;
    };
    return { ...each, tokens: each.tokens.map(follow), components: each.components.map(follow) };
  });
  return { permutations, changes };
};

/** One value a Look took from the language where the family's differs: the mode, the token, and both values as CSS. */
export interface LookChange { mode: string; path: string; from: string; to: string }

const LOOK_FLAGS = {
  language: { type: "string", value: "name", description: "The language of the Look to show or set, such as apple, for an output with more than one." },
} as const;
export const LOOK_HELP = `usage: breacan look [<output>] [<setting>…] [--language <name>]

With no output, lists each output's Looks. With an output, shows its Look part by part: whether each part takes the
language's values or keeps the theme's.

Each setting is a preset (the language's name, such as apple, or tinted, branded or theme), or a part set to the
language or to theme, such as colour=apple or type=theme. The parts are ${PARTS.join(", ")}. The settings apply in
order, the new Look is written to ${CONFIG}, and the project builds; a build that fails puts the config back.

${describeFlags(LOOK_FLAGS)}`;

// The Looks of the outputs, one line each: the output, its option and language, and its value.
const lookLines = (outputs: OutputSummary[]) => outputs.flatMap((output) => Object.entries(output.looks ?? {}).map(([option, language]) =>
  `${output.name}  ${option} (${language}): ${(output.options[option] as string | undefined) ?? "unset"}`));

// Atomic, as studio writes theme.toml: the bytes go to a file beside the real one, with its mode, which then replaces it,
// so a crash or a failed write never leaves the config empty or half written.
const replaceFile = async (real: string, content: string | Uint8Array) => {
  const temporary = join(dirname(real), `.${basename(real)}.${process.pid}.tmp`);
  try {
    await writeFile(temporary, content);
    await chmod(temporary, (await stat(real)).mode & 0o7777);
    await rename(temporary, real);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
};

/**
 * Applies `settings` to the Look `option` of `output` (a preset, or a part set to the language or to theme, as `setLook`
 * reads them), writes the new value to breacan.config.ts, builds in a new process and returns the value written and
 * what the build printed. The CLI and studio both call it. A bad setting or a build that fails changes nothing: the
 * config goes back byte for byte, and a restore that fails says so with the build's own message. `build` is the
 * build to run: the CLI's blocking one by default, `buildFreshAsync` for studio, or a test's that fails.
 */
export const writeLook = async (
  root: string, output: OutputSummary, option: string, settings: string[], build: (root: string) => string | Promise<string> = buildFresh,
): Promise<{ value: string; built: string }> => {
  const language = output.looks?.[option];
  if (language === undefined) throw new Error(`look: the output "${output.name}" has no Look in the option ${option}`);
  const where = `output ${output.name}, option ${option}`;
  const parts = readLook((output.options[option] as string | undefined) ?? LOOK_DEFAULT, language, where);
  const value = lookValue(setLook(parts, language, settings, where), language);
  const file = join(root, CONFIG);
  if (!existsSync(file)) throw new Error(`look: there is no ${CONFIG} to write the Look to`);
  // The config is written where it really is, so a link that leads out of the project is refused before any write.
  await inProject(root, new Set(), "look: the config", CONFIG);
  const before = await readFile(file);
  const real = await realpath(file);
  try {
    await replaceFile(real, setOptions(before.toString("utf8"), output.addon, { [option]: value }));
    return { value, built: await build(root) };
  } catch (error) {
    // The config goes back byte for byte, whether the write or the build failed; a restore that fails keeps the
    // original message, in the text and as the cause.
    try { await replaceFile(real, before); }
    catch (restore) { throw new Error(`look: the build failed (${(error as Error).message}) and ${CONFIG} could not be put back (${(restore as Error).message})`, { cause: error }); }
    throw error;
  }
};

/** `breacan look`: shows the outputs' Looks, or sets one output's and builds. */
export const look = async ({ root, args, outputs }: Pick<CommandContext<unknown>, "root" | "args" | "outputs">) => {
  const { flags, positionals: [name, ...settings] } = readFlags("look", args, LOOK_FLAGS);
  const listed = await outputs();
  if (name === undefined) {
    const lines = lookLines(listed);
    return console.log(lines.length ? lines.join("\n") : "no output here has a Look; an output that draws the theme in a design language, such as apple, has one");
  }
  const output = listed.find((each) => each.name === name);
  if (!output) throw new Error(`look: there is no output "${name}" (outputs: ${listed.map((each) => each.name).join(", ")})`);
  const looks = Object.entries(output.looks ?? {});
  if (!looks.length) throw new Error(`look: the output "${name}" has no Look`);
  // The Look to show or set: the one --language names, the only one, or the one whose language a setting names.
  const named = flags.language ?? (looks.length === 1 ? looks[0]![1] : looks.map(([, language]) => language).find((language) => settings.some((each) => each === language || each.endsWith(`=${language}`))));
  const chosen = looks.find(([, language]) => language === named);
  if (!chosen) throw new Error(`look: the output "${name}" has a Look in ${looks.map(([, language]) => language).join(" and ")}; say which with --language`);
  const [option, language] = chosen;
  const current = output.options[option] as string | undefined;
  const where = `output ${name}, option ${option}`;
  const parts = readLook(current ?? LOOK_DEFAULT, language, where);
  if (!settings.length) {
    console.log(`${name}  ${option} (${language}): ${current ?? `unset; a setting starts from ${LOOK_DEFAULT}`}`);
    return console.log(PARTS.map((part) => `  ${part.padEnd(10)}${parts[part] ? language : "theme"}`).join("\n"));
  }
  const { value, built } = await writeLook(root, output, option, settings);
  console.log(`set ${option} of ${output.addon} to ${JSON.stringify(value)} in ${CONFIG}`);
  process.stdout.write(built);
};
