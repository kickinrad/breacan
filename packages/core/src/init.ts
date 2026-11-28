// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan init`: sets a project up in place. It installs the core and the default addons, writes theme.toml and
// breacan.config.ts, and builds.
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { addonModule, buildFresh, install, installable } from "./add.ts";
import type { Addon } from "./addon.ts";
import { builtins } from "./builtins.ts";
import dtcg from "./dtcg.ts";
import { RECEIPT } from "./receipt.mjs";
import { ask, describeFlags, readFlags, type FlagSpec } from "./cli.ts";
import { THEME } from "./theme.ts";
import { CONFIG, STARTER, wire } from "./wire.ts";

const DEFAULT_ADDONS = "studio,design-md";
const HEX = /^#?[0-9a-fA-F]{6}$/;
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;

export const INIT_FLAGS = {
  name: { type: "string", value: "name", description: "The theme's name. Default: the folder's name." },
  seed: { type: "string", value: "hex", description: "A colour, such as #3b5bdb, that Material's tonal-spot scheme grows the theme's colours from. Default: none, so the theme starts from neutral." },
  addons: { type: "string", value: "list", description: `The addons to install, comma-separated, or none. Default: ${DEFAULT_ADDONS}.` },
  yes: { type: "boolean", description: "Take each default without asking." },
} satisfies Record<string, FlagSpec>;
export const INIT_HELP = `usage: breacan init [options]

Sets up the current folder: installs breacan and the addons, writes ${THEME} and ${CONFIG}, and builds.

${describeFlags(INIT_FLAGS)}`;

// The files a first build writes with no addon beyond the ones init always wires: the receipt, the css output and the
// dtcg output, at the paths their options default to. Another addon's files are not known until it is installed.
const planned = (name: string) => {
  const folder = (addon: Addon, part: string) => addon.parts.find((each) => each.name === part)!.options!.path.default as string;
  return [RECEIPT, folder(builtins, "css"), join(folder(dtcg, "dtcg"), `${name}.tokens.json`), join(folder(dtcg, "dtcg"), `${name}.resolver.json`)];
};

export const init = async (root: string, args: string[]) => {
  const { flags, positionals } = readFlags("init", args, INIT_FLAGS);
  if (positionals.length) throw new Error(`init: takes no arguments, not "${positionals[0]}"; to install an addon, run breacan add`);
  for (const file of [THEME, CONFIG]) {
    if (existsSync(join(root, file))) throw new Error(`init: ${root} already has ${file}; to install an addon, run breacan add`);
  }
  const yes = flags.yes ?? false;
  const name = flags.name ?? ask("Theme name", basename(root).replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "") || "theme", yes);
  if (!NAME.test(name)) throw new Error(`init: the name ${JSON.stringify(name)} must be letters, digits, "-" or "_"`);
  const taken = planned(name).filter((file) => existsSync(join(root, file)));
  if (taken.length) throw new Error(`init: a build would overwrite ${taken.join(", ")}; move ${taken.length === 1 ? "it" : "them"} first`);
  const seed = flags.seed ?? ask("Seed colour, a hex like #3b5bdb (empty for none)", "", yes);
  if (seed && !HEX.test(seed)) throw new Error(`init: the seed must be a hex like #3b5bdb, not ${JSON.stringify(seed)}`);
  const addons = (flags.addons ?? ask("Addons to install", DEFAULT_ADDONS, yes)).split(",").map((each) => each.trim()).filter((each) => each && each !== "none").map(addonModule);

  install(root, ["breacan", ...addons.filter(installable)]);
  console.log(`installed breacan${addons.filter(installable).map((each) => `, ${each}`).join("")}`);

  await writeFile(join(root, THEME), `name = ${JSON.stringify(name)}\nbase = ${JSON.stringify(seed ? "scheme" : "neutral")}\n`);
  let config = STARTER;
  if (seed) config = wire(config, { from: "breacan/scheme", name: "scheme", options: { seed: seed.startsWith("#") ? seed : `#${seed}` } });
  for (const from of ["breacan/dtcg", ...addons]) config = wire(config, { from });
  await writeFile(join(root, CONFIG), config);
  console.log(`wrote ${THEME}\nwrote ${CONFIG}`);
  process.stdout.write(buildFresh(root));
};
