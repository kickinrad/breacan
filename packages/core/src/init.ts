// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan init`: sets a project up in place. It installs the core and the default addons, writes theme.toml and
// breacan.config.ts, and builds.
import { existsSync, readFileSync } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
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
const IMAGE = /\.(png|jpe?g|webp|gif|avif|bmp|tiff?)$/i;
const FOUNDATIONS = ["breacan", "material", "apple"];
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const NOTES = "notes.md";
const DESIGN_MD = "@breacan/design-md";

export const INIT_FLAGS = {
  name: { type: "string", value: "name", description: "The theme's name. Default: the folder's name." },
  from: { type: "string", value: "source", description: "What the theme starts from: a colour such as #3b5bdb (Material's tonal-spot scheme grows the theme's colours from it), an image file in the project, a website's address, or a kit (the path to its theme.toml, or its npm package). Default: none, so the theme starts from neutral." },
  foundation: { type: "string", value: "name", description: `What the theme stands on: ${FOUNDATIONS.join(", ")}. A kit brings its own, so with --from <kit> this defaults to the kit's and any other fails. Default: breacan.` },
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

type Source =
  | { kind: "none" }
  | { kind: "colour"; seed: string }
  | { kind: "image"; file: string }
  | { kind: "website"; url: string }
  | { kind: "kit"; ref: string };

// What `--from` names: an address is a website, a hex a colour, an image's extension an image, and anything else a kit.
const sourceOf = (root: string, from: string): Source => {
  if (/^https?:\/\//.test(from)) return { kind: "website", url: from };
  if (HEX.test(from)) return { kind: "colour", seed: from.startsWith("#") ? from : `#${from}` };
  if (IMAGE.test(from)) {
    const file = relative(root, resolve(root, from));
    if (file.startsWith("..") || isAbsolute(file)) throw new Error(`init: --from ${from} lies outside ${root}; an image is read from the project, so move it in`);
    if (!existsSync(join(root, file))) throw new Error(`init: --from ${from}: there is no such file in ${root}`);
    return { kind: "image", file };
  }
  return { kind: "kit", ref: from };
};

// The platform foundation a kit's theme.toml stands on, or breacan when it has none: its own `foundation`, else the
// platform base its chain names, following a kit's own `base` to the kit's file.
const kitFoundation = (file: string, seen = new Set<string>()): string => {
  if (seen.has(file)) return "breacan";
  seen.add(file);
  let toml: { foundation?: unknown; base?: unknown };
  try { toml = Bun.TOML.parse(readFileSync(file, "utf8")) as typeof toml; }
  catch (error) { throw new Error(`init: cannot read the kit ${file} (${(error as Error).message})`, { cause: error }); }
  if (typeof toml.foundation === "string") return toml.foundation;
  for (const base of [toml.base ?? []].flat()) {
    if (typeof base !== "string") continue;
    if (FOUNDATIONS.includes(base)) return base;
    if (/^\.{1,2}\//.test(base) || base.endsWith(".toml")) {
      const found = kitFoundation(resolve(dirname(file), base), seen);
      if (found !== "breacan") return found;
    }
  }
  return "breacan";
};

const isPath = (ref: string) => /^\.{0,2}\//.test(ref) || ref.endsWith(".toml");

// The kit's own file, before anything is installed when it is a path, and once its package is installed otherwise.
const kitFile = (root: string, ref: string) => {
  if (!isPath(ref)) return Bun.resolveSync(`${ref}/theme.toml`, root);
  if (isAbsolute(ref)) throw new Error(`init: the kit ${ref} is an absolute path; name it from this folder, such as ../design/theme.toml`);
  const file = resolve(root, ref);
  if (!existsSync(file)) throw new Error(`init: the kit ${ref} does not exist from ${root}`);
  return file;
};

// A kit brings its foundation. Naming another puts two platform bases in one chain, which a theme cannot have.
const foundationFor = (ref: string, kit: string, given: string | undefined) => {
  if (given !== undefined && kit !== "breacan" && given !== kit) {
    throw new Error(`init: the kit ${ref} stands on ${kit}, so --foundation ${given} would give the theme two platform bases (${kit} and ${given}), and a theme has one foundation; drop --foundation, or use --foundation ${kit}`);
  }
  return given ?? kit;
};

// The colour the scheme grows from: the first colour the image's palette gives, which the addon ranks by how well it seeds.
const imageSeed = async (root: string, from: string, file: string) => {
  const part = ((await import(Bun.resolveSync(from, root))).default as Addon).parts.find((each) => each.kind === "input");
  if (part?.kind !== "input") throw new Error(`init: ${from} has no input`);
  const { palette } = await part.load({ options: { file }, read: async (path: string) => readFileSync(join(root, path), "utf8"), log: () => {}, warn: console.warn });
  const [first] = Object.values(palette ?? {});
  if (!first) throw new Error(`init: ${file} gave no colour to start from`);
  return first;
};

// The primary colour `breacan site` kept from the page.
const readSnapshot = (root: string, url: string) => {
  const [first] = (JSON.parse(readFileSync(join(root, "design/site.json"), "utf8")) as { seeds: string[] }).seeds;
  if (!first) throw new Error(`init: ${url} gave no primary colour to start from; start from a colour with --from <hex>`);
  return first;
};

const run = (root: string, verb: string) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync([process.execPath, process.argv[1], verb], { cwd: root });
  if (exitCode !== 0) throw new Error(stderr.toString().replace(/^breacan: /, "").trim());
  return stdout.toString();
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
  const from = flags.from ?? ask("Start from (a colour like #3b5bdb, an image file, a website address or a kit; empty for none)", "", yes);
  const source: Source = from ? sourceOf(root, from) : { kind: "none" };
  if (flags.foundation !== undefined && !FOUNDATIONS.includes(flags.foundation)) throw new Error(`init: --foundation is one of ${FOUNDATIONS.join(", ")}, not ${JSON.stringify(flags.foundation)}`);
  const addons = (flags.addons ?? ask("Addons to install", DEFAULT_ADDONS, yes)).split(",").map((each) => each.trim()).filter((each) => each && each !== "none").map(addonModule);

  // A kit stands on a foundation of its own. A kit by path is read now, before anything is installed; a kit's package
  // is installed first, since its theme.toml comes with it.
  let foundation = flags.foundation ?? "breacan";
  if (source.kind === "kit") {
    if (isPath(source.ref)) foundation = foundationFor(source.ref, kitFoundation(kitFile(root, source.ref)), flags.foundation);
    else {
      install(root, ["breacan", source.ref]);
      let file: string;
      try { file = kitFile(root, source.ref); }
      catch (error) { throw new Error(`init: the kit ${source.ref} does not export ./theme.toml (${(error as Error).message}); give the path to its theme.toml instead`, { cause: error }); }
      foundation = foundationFor(source.ref, kitFoundation(file), flags.foundation);
    }
  }
  const platform = foundation === "breacan" ? [] : [addonModule(foundation)];
  const input = source.kind === "image" || source.kind === "website" ? [addonModule(source.kind)] : [];

  const packages = [...new Set(["breacan", ...[...input, ...platform, ...addons].filter(installable)])];
  install(root, packages);
  console.log(`installed ${packages.join(", ")}`);

  // An image or a website gives a colour for the scheme to grow from, and stays an input, so its other colours
  // are palette names a role can use. A website is read once, into the snapshot every build then reads.
  const wired = async (seed?: string) => {
    let config = STARTER;
    if (seed) config = wire(config, { from: "breacan/scheme", name: "scheme", options: { seed } });
    if (source.kind === "image") config = wire(config, { from: input[0], name: input[0], options: { file: source.file } });
    if (source.kind === "website") config = wire(config, { from: input[0], name: input[0], options: { url: source.url } });
    for (const from of ["breacan/dtcg", ...platform, ...addons]) config = wire(config, { from });
    const guidance = addons.includes(DESIGN_MD);
    if (guidance) config = wire(config, { from: DESIGN_MD, name: DESIGN_MD, options: { notes: NOTES } });
    await writeFile(join(root, CONFIG), config);
    return guidance;
  };
  const theme = (base?: string) => [
    `name = ${JSON.stringify(name)}`,
    ...(foundation === "breacan" ? [] : [`foundation = ${JSON.stringify(foundation)}`]),
    ...(base ? [`base = ${JSON.stringify(base)}`] : []),
  ].join("\n") + "\n";

  let seed = source.kind === "colour" ? source.seed : undefined;
  if (source.kind === "website") {
    // `breacan site` needs a project to run in, so a bare one is written first, and removed if the page cannot be read.
    await writeFile(join(root, THEME), theme());
    await wired();
    try {
      process.stdout.write(run(root, "site"));
      seed = readSnapshot(root, source.url);
    } catch (error) {
      await Promise.all([THEME, CONFIG].map((file) => rm(join(root, file))));
      throw error;
    }
  }
  if (source.kind === "image") seed = await imageSeed(root, input[0], source.file);
  const base = seed ? "scheme" : source.kind === "kit" ? source.ref : foundation === "breacan" ? "neutral" : undefined;
  await writeFile(join(root, THEME), theme(base));
  const guidance = await wired(seed);
  console.log(`wrote ${THEME}\nwrote ${CONFIG}`);

  // The guidance template: the kit's rules for an app's agent, which a person fills in. design-md copies each section into DESIGN.md.
  if (guidance && !existsSync(join(root, NOTES))) {
    const template = join(dirname(Bun.resolveSync(`${DESIGN_MD}/package.json`, root)), "template", NOTES);
    await writeFile(join(root, NOTES), (await Bun.file(template).text()).replace(/^# .*/, `# ${name}`));
    console.log(`wrote ${NOTES}`);
  }

  process.stdout.write(buildFresh(root));
  console.log(`
Next:
  breacan check    holds the files to the receipt and runs each addon's checks; build does not run them, so run check before you commit${guidance ? `\n  ${NOTES}         fill in its sections so an app's agent gets the kit's rules in DESIGN.md` : ""}
  breacan add      lists the outputs you can add`);
};
