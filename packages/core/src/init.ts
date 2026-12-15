// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan init`: sets a project up in place. It installs the core and the default addons, writes theme.toml and
// breacan.config.ts, and builds.
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { addonModule, buildFresh, install, installable } from "./add.ts";
import type { Addon, BasePart, OptionSpec } from "./addon.ts";
import dtcg from "./dtcg.ts";
import web from "./web.ts";
import { RECEIPT } from "./receipt.mjs";
import { ask, describeFlags, readFlags, type FlagSpec, UsageError } from "./cli.ts";
import { foundationOf, readTheme, TARTAN, THEME } from "./theme.ts";
import { CONFIG, STARTER, wire } from "./wire.ts";

const DEFAULT_ADDONS = "studio,design-md";
const HEX = /^#[0-9a-fA-F]{6}$/;
const IMAGE = /\.(png|jpe?g|webp|gif|avif|bmp|tiff?)$/i;
const FOUNDATIONS = [TARTAN, "material", "apple"];
const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const NOTES = "notes.md";
const SNAPSHOT = "design/site.json";
const DESIGN_MD = "@breacan/design-md";
const STUDIO = "@breacan/studio";
// The Web output, which writes the stylesheet: init wires it, and a project that leaves it out has no CSS file.
const WEB = "breacan/web";

export const INIT_FLAGS = {
  name: { type: "string", value: "name", description: "The theme's name. Default: the folder's name." },
  from: { type: "string", value: "source", description: "What the theme starts from: a colour such as #3b5bdb (Material's tonal-spot scheme grows the theme's colours from it), an image file in the project, a website's address, or a kit (the path to its theme.toml, or its npm package). Default: none, so the theme starts from Tartan's values." },
  foundation: { type: "string", value: "name", description: `What the theme stands on: ${FOUNDATIONS.join(", ")}. A kit brings its own, so with --from <kit> this defaults to the kit's and any other fails. Default: ${TARTAN}.` },
  addons: { type: "string", value: "list", description: `The addons to install, comma-separated, or none. Default: ${DEFAULT_ADDONS}.` },
  yes: { type: "boolean", description: "Take each default without asking." },
} satisfies Record<string, FlagSpec>;
export const INIT_HELP = `usage: breacan init [options]

Sets up the current folder: installs breacan and the addons, writes ${THEME} and ${CONFIG}, and builds.

${describeFlags(INIT_FLAGS)}

Examples:
  breacan init --yes
  breacan init --name acme --from "#3b5bdb" --yes
  breacan init --from ../design/theme.toml --yes`;

// The files a first build writes with no addon beyond the ones init always wires: the receipt, the Web output's
// stylesheet and components.css, and the dtcg output's, at the paths their options default to. Another addon's files,
// and the font files, are not known until it is installed.
const planned = (name: string) => {
  const defaults = (addon: Addon, part: string) => Object.fromEntries(Object.entries(addon.parts.find((each) => each.name === part)!.options!).map(([key, spec]) => [key, (spec as OptionSpec).default])) as Record<string, string>;
  const { path, stylesheet } = defaults(web, "web");
  const tokens = defaults(dtcg, "dtcg").path!;
  return [RECEIPT, join(path!, stylesheet!), join(path!, "components.css"), join(tokens, `${name}.tokens.json`), join(tokens, `${name}.resolver.json`)];
};

// Whether anything is at the path: a link that leads nowhere counts, since a write would go through it.
const present = (path: string) => lstatSync(path, { throwIfNoEntry: false }) !== undefined;
const refuseTaken = (root: string, files: string[]) => {
  const taken = files.filter((file) => present(join(root, file)));
  if (taken.length) throw new Error(`init: it would overwrite ${taken.join(", ")}; move ${taken.length === 1 ? "it" : "them"} first`);
};

type Source =
  | { kind: "none" }
  | { kind: "colour"; seed: string }
  | { kind: "image"; file: string }
  | { kind: "website"; url: string }
  | { kind: "kit"; ref: string };

// What `--from` names: an address is a website, a hex with its # a colour, an image's extension an image, and anything else a kit.
export const sourceOf = (root: string, from: string): Source => {
  if (/^https?:\/\//.test(from)) return { kind: "website", url: from };
  if (HEX.test(from)) return { kind: "colour", seed: from };
  // shortcut: a bare six-hex word with a digit is taken for a colour missing its #; one of letters only, such as facade, stays a kit. Upgrade if a package named like a hex colour turns up.
  if (/^(?=.*\d)[0-9a-fA-F]{6}$/.test(from)) throw new UsageError(`init: --from ${from}: a colour starts with #, such as #${from}`);
  if (IMAGE.test(from)) {
    const file = relative(root, resolve(root, from));
    if (file.startsWith("..") || isAbsolute(file)) throw new Error(`init: --from ${from} lies outside ${root}; an image is read from the project, so move it in`);
    if (!existsSync(join(root, file))) throw new Error(`init: --from ${from}: there is no such file in ${root}`);
    return { kind: "image", file };
  }
  return { kind: "kit", ref: from };
};

// The bases a project of init's has, to read a kit's chain with the core's own reader: `tartan` roots each chain, and
// `material` and `apple` are the design systems, which is what makes a kit's foundation.
const known = (name: string): BasePart => ({ kind: "base", name, ...(name !== TARTAN && { base: TARTAN, system: true }) } as BasePart);

// The foundation a kit stands on, read as the build reads it: its own `foundation`, else the design system its chain
// holds, through the kits it starts from. `file` is the kit's theme.toml from `root`.
const kitFoundation = async (root: string, file: string) => {
  try { return foundationOf(await readTheme(root, file, FOUNDATIONS), FOUNDATIONS.map(known)); }
  catch (error) { throw new Error(`init: cannot read the kit ${file} (${(error as Error).message})`, { cause: error }); }
};

const isPath = (ref: string) => /^\.{0,2}\//.test(ref) || ref.endsWith(".toml");

// The kit's theme.toml from `root`: a path as given, or an installed package's.
const kitFile = (root: string, ref: string) => {
  if (!isPath(ref)) return relative(root, Bun.resolveSync(`${ref}/theme.toml`, root));
  if (isAbsolute(ref)) throw new Error(`init: the kit ${ref} is an absolute path; name it from this folder, such as ../design/theme.toml`);
  if (!existsSync(resolve(root, ref))) throw new Error(`init: the kit ${ref} does not exist from ${root}`);
  return ref;
};

// A kit brings its foundation, so any `--foundation` that is not the kit's is refused, one of tartan included.
const foundationFor = (ref: string, kit: string, given: string | undefined) => {
  if (given === undefined || given === kit) return kit;
  const why = kit === TARTAN ? `a kit on ${TARTAN} takes no other design system` : `${given} would give the theme two design systems (${kit} and ${given}), and a theme has one foundation`;
  throw new Error(`init: the kit ${ref} stands on ${kit}, so --foundation ${given} does not fit it: ${why}; drop --foundation, or use --foundation ${kit}`);
};

// The colour the scheme grows from: the first colour the image's palette gives, which the addon ranks by how well it seeds.
const imageSeed = async (stage: string, from: string, file: string, root: string) => {
  const part = ((await import(Bun.resolveSync(from, stage))).default as Addon).parts.find((each) => each.kind === "input");
  if (part?.kind !== "input") throw new Error(`init: ${from} has no input`);
  const { palette } = await part.load({ options: { file }, read: async (path: string) => readFileSync(join(root, path), "utf8"), log: () => {}, warn: console.warn });
  const [first] = Object.values(palette ?? {});
  if (!first) throw new Error(`init: ${file} gave no colour to start from`);
  return first;
};

// The primary colour `breacan site` kept from the page.
const readSnapshot = (root: string, url: string) => {
  const { seeds } = JSON.parse(readFileSync(join(root, SNAPSHOT), "utf8")) as { seeds?: string[] };
  if (!Array.isArray(seeds)) throw new Error(`init: ${SNAPSHOT} has no seeds: the page gave none`);
  const [first] = seeds;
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
  if (positionals.length) throw new UsageError(`init: takes no arguments, not "${positionals[0]}"; to install an addon, run breacan add`);
  for (const file of [THEME, CONFIG]) {
    if (present(join(root, file))) throw new Error(`init: ${root} already has ${file}; to install an addon, run breacan add`);
  }
  const yes = flags.yes ?? false;
  const name = flags.name ?? ask("Theme name", basename(root).replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^[^A-Za-z0-9]+/, "") || "theme", yes);
  if (!NAME.test(name)) throw new UsageError(`init: the name ${JSON.stringify(name)} must be letters, digits, "-" or "_"`);
  const from = flags.from ?? ask("Start from (a colour like #3b5bdb, an image file, a website address or a kit; empty for none)", "", yes);
  const source: Source = from ? sourceOf(root, from) : { kind: "none" };
  if (flags.foundation !== undefined && !FOUNDATIONS.includes(flags.foundation)) throw new UsageError(`init: --foundation is one of ${FOUNDATIONS.join(", ")}, not ${JSON.stringify(flags.foundation)}`);
  const addons = (flags.addons ?? ask("Addons to install", DEFAULT_ADDONS, yes)).split(",").map((each) => each.trim()).filter((each) => each && each !== "none").map(addonModule);
  const guidance = addons.includes(DESIGN_MD);

  // Init changes nothing until it will succeed, so it refuses every path it would write that already exists. These are
  // known before anything is installed; the rest of the build's files are known once the trial build has run.
  refuseTaken(root, [...planned(name), ...(guidance ? [NOTES] : []), ...(source.kind === "website" ? [SNAPSHOT] : [])]);

  // The install, the page read and the first build run in a staging folder. Only when they pass is the project written.
  const stage = mkdtempSync(join(tmpdir(), "breacan-init-"));
  let plan;
  try { plan = await trial(root, stage, { flags, name, source, addons, guidance }); }
  finally { rmSync(stage, { recursive: true, force: true }); }
  // shortcut: the trial builds without a kit given by path, so a file only that kit's modes add is not checked; build
  // the kit in the trial when one is lost this way.
  refuseTaken(root, plan.outputs);

  const saved = ["package.json", "bun.lock", "bun.lockb"].map((file) => [file, existsSync(join(root, file)) ? readFileSync(join(root, file)) : undefined] as const);
  const hadModules = existsSync(join(root, "node_modules"));
  const hadDesign = existsSync(join(root, "design"));
  const written: string[] = [];
  const put = (file: string, text: string) => {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
    written.push(file);
  };
  try {
    install(root, plan.packages);
    console.log(`installed ${plan.packages.join(", ")}`);
    put(THEME, plan.theme);
    put(CONFIG, plan.config);
    console.log(`wrote ${THEME}\nwrote ${CONFIG}`);
    if (plan.notes) { put(NOTES, plan.notes); console.log(`wrote ${NOTES}`); }
    if (plan.snapshot) put(SNAPSHOT, plan.snapshot);
    process.stdout.write(buildFresh(root));
  } catch (error) {
    // The stage held the same build, so this is a surprise; leave the folder as it was found.
    for (const file of written) rmSync(join(root, file), { force: true });
    if (!hadDesign) rmSync(join(root, "design"), { recursive: true, force: true });
    if (!hadModules) rmSync(join(root, "node_modules"), { recursive: true, force: true });
    for (const [file, bytes] of saved) bytes ? writeFileSync(join(root, file), bytes) : rmSync(join(root, file), { force: true });
    throw error;
  }
  console.log(`
Next:
${addons.includes(STUDIO) ? "  breacan studio   see your theme on a web page, and edit it" : "  breacan add studio   then breacan studio, to see your theme on a web page and edit it"}
  breacan check    holds the files to the receipt and runs each addon's checks; build does not run them, so run check before you commit${guidance ? `\n  ${NOTES}         fill in its sections so an app's agent gets the kit's rules in DESIGN.md` : ""}
  breacan add      lists the outputs you can add`);
};

interface Choices { flags: { foundation?: string }; name: string; source: Source; addons: string[]; guidance: boolean }

// Everything init does that can fail, in a folder of its own: the kit's foundation, the install, the colour from an
// image or a page, and the first build. It returns what the project is made of.
const trial = async (root: string, stage: string, { flags, name, source, addons, guidance }: Choices) => {
  // A kit stands on a foundation of its own. A kit by path is read in full, in place, before anything is installed, so a
  // package kit it starts from must already be installed there; to start from a package kit, give --from <package>,
  // which is installed to be read.
  let foundation = flags.foundation ?? TARTAN;
  const kitPackage = source.kind === "kit" && !isPath(source.ref) ? [source.ref] : [];
  if (source.kind === "kit") {
    if (!kitPackage.length) foundation = foundationFor(source.ref, await kitFoundation(root, kitFile(root, source.ref)), flags.foundation);
    else {
      install(stage, ["breacan", source.ref], true);
      let file: string;
      try { file = kitFile(stage, source.ref); }
      catch (error) { throw new Error(`init: the kit ${source.ref} does not export ./theme.toml (${(error as Error).message}); give the path to its theme.toml instead`, { cause: error }); }
      foundation = foundationFor(source.ref, await kitFoundation(stage, file), flags.foundation);
    }
  }
  const platform = foundation === TARTAN ? [] : [addonModule(foundation)];
  const input = source.kind === "image" || source.kind === "website" ? [addonModule(source.kind)] : [];
  const packages = [...new Set(["breacan", ...kitPackage, ...[...input, ...platform, ...addons].filter(installable)])];
  install(stage, packages, true);

  const configOf = (seed?: string) => {
    let config = STARTER;
    if (seed) config = wire(config, { from: "breacan/scheme", name: "scheme", options: { seed } });
    if (source.kind === "image") config = wire(config, { from: input[0], name: input[0], options: { file: source.file } });
    if (source.kind === "website") config = wire(config, { from: input[0], name: input[0], options: { url: source.url } });
    for (const from of ["breacan/dtcg", WEB, ...platform, ...addons]) config = wire(config, { from });
    return guidance ? wire(config, { from: DESIGN_MD, name: DESIGN_MD, options: { notes: NOTES } }) : config;
  };
  const themeOf = (kit?: string) => [
    `name = ${JSON.stringify(name)}`,
    ...(foundation === TARTAN ? [] : [`foundation = ${JSON.stringify(foundation)}`]),
    ...(kit ? [`theme = ${JSON.stringify(kit)}`] : []),
  ].join("\n") + "\n";

  // An image or a website gives a colour for the scheme to grow from, and stays an input, so its other colours are
  // palette names a role can use. A website is read once, into the snapshot every build then reads.
  let seed = source.kind === "colour" ? source.seed : undefined;
  let snapshot: string | undefined;
  if (source.kind === "image") {
    seed = await imageSeed(stage, input[0], source.file, root);
    mkdirSync(dirname(join(stage, source.file)), { recursive: true });
    writeFileSync(join(stage, source.file), readFileSync(join(root, source.file)));
  }
  if (source.kind === "website") {
    // `breacan site` needs a project to run in, so a bare one is written first.
    writeFileSync(join(stage, THEME), themeOf());
    writeFileSync(join(stage, CONFIG), configOf());
    run(stage, "site");
    seed = readSnapshot(stage, source.url);
    snapshot = readFileSync(join(stage, SNAPSHOT), "utf8");
  }
  const kit = source.kind === "kit" ? source.ref : undefined;
  const config = configOf(seed);
  // A kit by path lies in the project, not the stage: the stage builds without it, and the project's own build, after
  // the install, is the first to build it.
  writeFileSync(join(stage, THEME), themeOf(source.kind === "kit" && isPath(source.ref) ? undefined : kit));
  writeFileSync(join(stage, CONFIG), config);
  let notes: string | undefined;
  if (guidance) {
    const template = join(dirname(Bun.resolveSync(`${DESIGN_MD}/package.json`, stage)), "template", NOTES);
    notes = (await Bun.file(template).text()).replace(/^# .*/, `# ${name}`);
    writeFileSync(join(stage, NOTES), notes);
  }
  buildFresh(stage);
  const { outputs } = JSON.parse(readFileSync(join(stage, RECEIPT), "utf8")) as { outputs: { path: string }[] };
  return { packages, theme: themeOf(kit), config, notes, snapshot, outputs: outputs.map((each) => each.path) };
};
