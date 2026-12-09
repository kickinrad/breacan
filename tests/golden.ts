// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The golden harness: build a frozen kit with the core and hold each addon's files to its golden.
// tests/kits/golden/<addon>.json maps kit → path → sha256 as the 0.33 binary built them (frozen at d0d1c10, plus the
// header rename in 09d8393); it is data now, since the binary is gone. tests/kits/golden/new/<addon>.json holds a kit's
// files where the core's bytes differ, and the PR that adds one says why; a kit with none there must match the
// frozen golden byte for byte. Used by
// tests/kits.test.ts and scripts/golden.mjs, so it imports nothing from bun:test.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { loadProject, partsOf } from "../packages/core/src/project.ts";
import { migrateTheme } from "./migrate-theme.ts";

export const root = resolve(import.meta.dir, "..");
/** A golden layer: `old` is the frozen 0.33 digests, `new` the core's own where they differ. */
export type Layer = "old" | "new";
/** kit → path → sha256. */
export type Golden = Record<string, Record<string, string>>;
export interface Kit {
  name: string;
  /** The kit's checkout; undefined when its env var is unset. */
  source: string | undefined;
  /** Top-level entries of the checkout to copy; all of it when unset. */
  inputs?: string[];
  /** Where the new core's Web stylesheet goes, when the checkout has no breacan.config.ts of its own. */
  css?: string;
  /** The addon packages (`@breacan/react-native`) the new core's config lists, when the checkout has no breacan.config.ts of its own. */
  addons?: string[];
}

// Boombox's inputs stay in its private repo: BOOMBOX_DESIGN names a checkout of its `pre-breacan` tag.
export const kits: Kit[] = [
  { name: "tokyo-mono", source: join(root, "tests/kits/tokyo-mono") },
  { name: "tokyo-material", source: join(root, "tests/kits/tokyo-material") },
  { name: "boombox-design", source: process.env.BOOMBOX_DESIGN, inputs: ["design", "preview", "VERSION"], css: "docs/playground/boombox-design.css", addons: ["@breacan/react-native"] },
];

const command = ["bun", join(root, "packages/core/bin/breacan.mjs")];

/** The addon whose output a path is, or undefined when no addon's golden covers it. */
export const owner = (kit: string, path: string): string | undefined => {
  if (path.startsWith("ports/obsidian/")) return "obsidian";
  if (path.startsWith("ports/mealie/")) return "mealie";
  // The Web output's files keep the old css output's golden: its stylesheet and fonts, which sit in the stylesheet's
  // folder (docs/playground/fonts/ beside docs/playground/tokyo-material.css).
  if (/^docs\/playground\/[^/]+\.css$/.test(path) || path.startsWith("docs/playground/fonts/") || path === "src/styles/tokens.css" || path.startsWith("src/styles/fonts/")) return "css";
  if (path === "DESIGN.md") return "design-md";
  if (path.startsWith("ports/tokens/")) return "dtcg";
  if (path.startsWith("ports/react-native/")) return "react-native";
  if (path.startsWith("ports/tailwind/")) return "tailwind";
  // The coding-agent folder, which Claude, Codex and AGY write together, keeps the old agent-plugin output's golden.
  if (kit === "tokyo-material" && path.startsWith("plugins/")) return "agent-plugin";
  if (kit === "tokyo-mono" && /^(base16|ports|plugins)\//.test(path)) return "template";
  return undefined;
};

/** Copy the kit into `dir` and migrate what the checkout lacks: the new project (theme.toml, breacan.config.ts, the
 * core in node_modules) from design/theme.toml. */
export const prepare = (kit: Kit, dir: string) => {
  const source = kit.source!;
  cpSync(source, dir, {
    recursive: true,
    filter: (path) => {
      const rel = relative(source, path);
      return !kit.inputs || rel === "" || kit.inputs.includes(rel.split(sep)[0]);
    },
  });
  if (!existsSync(join(dir, "theme.toml"))) writeFileSync(join(dir, "theme.toml"), migrateTheme(source));
  if (!existsSync(join(dir, "breacan.config.ts")) && kit.css) {
    const names = (kit.addons ?? []).map((addon) => addon.split("/").at(-1)!.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase()));
    const [folder, stylesheet] = [dirname(kit.css), basename(kit.css)];
    writeFileSync(join(dir, "breacan.config.ts"), [
      `import { defineConfig } from "breacan";`,
      `import web from "breacan/web";`,
      ...(kit.addons ?? []).map((addon, index) => `import ${names[index]} from ${JSON.stringify(addon)};`),
      `export default defineConfig({ addons: [web, ${names.join(", ")}], options: { web: { path: ${JSON.stringify(folder)}, stylesheet: ${JSON.stringify(stylesheet)}, components: false } } });`,
      "",
    ].join("\n"));
  }
  mkdirSync(join(dir, "node_modules"), { recursive: true });
  symlinkSync(join(root, "packages/core"), join(dir, "node_modules/breacan"));
  // Every addon package, linked as npm would install it.
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  for (const addon of readdirSync(join(root, "packages")).filter((name) => name !== "core" && existsSync(join(root, "packages", name, "src/index.ts")))) {
    symlinkSync(join(root, "packages", addon), join(dir, "node_modules/@breacan", addon));
  }
};

/** The output part that writes a golden addon's files now, where the 0.33 name is gone: the Web output (`web`) writes
 * what the old css output did, so its golden keeps the name css, and the Claude output (`claude`, beside Codex and AGY)
 * the old agent-plugin's folder, so its golden keeps the name agent-plugin. */
const OUTPUT_OF: Record<string, string> = { css: "web", "agent-plugin": "claude" };
export const outputOf = (addon: string): string => OUTPUT_OF[addon] ?? addon;

/** The names of the output parts the new core has in the prepared project. */
export const outputNames = async (dir: string): Promise<string[]> => partsOf(await loadProject(dir), "output").map((part) => part.name);

const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

/** Run `breacan build` in the prepared `dir` and return each addon's files, path → sha256. Fails on a nonzero exit,
 * any stderr, or a written path no addon owns, so no output dodges the goldens. */
export const build = (kit: Kit, dir: string): Golden => {
  const result = Bun.spawnSync([...command, "build"], { cwd: dir, stderr: "pipe" });
  const stderr = result.stderr.toString();
  if (result.exitCode !== 0 || stderr !== "") throw new Error(`breacan build of ${kit.name} exited ${result.exitCode}: ${stderr}`);
  const { outputs } = JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")) as { outputs: { path: string }[] };
  const built: Golden = {};
  for (const { path } of outputs) {
    const addon = owner(kit.name, path);
    if (addon === undefined) throw new Error(`no addon owns ${path} in ${kit.name}; add a rule to owner() in tests/golden.ts`);
    (built[addon] ??= {})[path] = sha(join(dir, path));
  }
  return built;
};

const goldenFile = (layer: Layer, addon: string) => join(root, "tests/kits/golden", ...(layer === "new" ? ["new"] : []), `${addon}.json`);
export const readGolden = (layer: Layer, addon: string): Golden => existsSync(goldenFile(layer, addon)) ? JSON.parse(readFileSync(goldenFile(layer, addon), "utf8")) : {};

/** Replace one kit's section of an addon's golden, or remove it with `undefined`; an empty file is removed. */
export const writeGolden = (layer: Layer, addon: string, kit: string, files: Record<string, string> | undefined) => {
  const golden = readGolden(layer, addon);
  if (files) golden[kit] = files; else delete golden[kit];
  const file = goldenFile(layer, addon);
  if (Object.keys(golden).length === 0) return rmSync(file, { force: true });
  const sort = (object: Record<string, unknown>) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, `${JSON.stringify(sort(Object.fromEntries(Object.entries(golden).map(([name, entries]) => [name, sort(entries)]))), null, 2)}\n`);
};

/** Every addon with a golden, old or new. */
export const goldenAddons = (): string[] => [...new Set(["tests/kits/golden", "tests/kits/golden/new"].flatMap((dir) =>
  existsSync(join(root, dir)) ? readdirSync(join(root, dir)).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5)) : []))].sort();

/** The files an addon's kit must build to: the core's own golden where it has one, else the frozen one. */
export const expected = (addon: string, kit: string): Record<string, string> | undefined =>
  readGolden("new", addon)[kit] ?? readGolden("old", addon)[kit];

/** The new goldens allowed to differ from an old one, by `addon/kit/path`, each with its reason. A path in
 * tests/kits/golden/new/ that is also in the old golden and is not here fails tests/kits.test.ts. */
export const MOVES: Record<string, string> = {
  "css/boombox-design/docs/playground/boombox-design.css": "The new core's stylesheet is the neutral roles and the kit's own tokens (theme.toml's [tokens]), night and day; the old one is Material's --md-sys-* variables in both modes. The Material output (task 14) brings them back.",
  "css/tokyo-material/docs/playground/tokyo-material.css": "The new core's stylesheet is the neutral roles in one :root block; the old one is Material's --md-sys-* variables and a light-dark() for each colour. The Material output (task 14) brings them back. Each text style's tracking is a variable of its own beside it (--type-body-tracking), since the font shorthand cannot carry letter-spacing.",
  "dtcg/tokyo-material/ports/tokens/tokyo-material.tokens.json": "The new core writes the neutral roles; the old file holds Material's md.sys.* tokens and a file per mode. The Material output (task 14) brings them back.",
  "dtcg/tokyo-material/ports/tokens/tokyo-material.resolver.json": "The resolver names the tokens file, which differs, and now names the Day tokens file too, since the kit states its Day mode.",
  "react-native/boombox-design/ports/react-native/tokens.ts": "Both files have night and day, and neither has platform themes. The old one's boombox-design group holds 36 values (the kit's 20 tokens, its palette and its typefaces) and its md group 381 (night) and 2505 (day) of Material's, with 15 Material text styles. The new core's holds the same 20 kit tokens (from theme.toml's [tokens]), the palette under palette, and 91 neutral values per mode (111 in all), with 6 text styles. The typefaces need [fonts], and Material's values need the Material output (task 14).",
  "tailwind/tokyo-material/ports/tailwind/tokyo-material.css": "The new file names the neutral roles (--color-surface-default, --radius-control) in a plain @theme block, with the pointers in an @theme inline block. The old one is one @theme inline block over Material's --md-sys-* variables, so it needs the Material output (task 14) before its bytes can come back.",
  ...agentMoves(),
};

// Tokyo Material states its foundation, Material 3, so each value the kit does not set is Material 3's where it was the
// tartan base's: these files moved again for that.
for (const key of [
  "css/tokyo-material/docs/playground/tokyo-material.css",
  "dtcg/tokyo-material/ports/tokens/tokyo-material.tokens.json",
  "tailwind/tokyo-material/ports/tailwind/tokyo-material.css",
  "agent-plugin/tokyo-material/plugins/tokyo-material/skills/tokyo-material/references/breacan.rules.json",
  "claude-design/tokyo-material/ports/claude-design/project/components/bundle.css",
  "claude-design/tokyo-material/ports/claude-design/project/tokens.css",
  "claude-design/tokyo-material/ports/claude-design/project/tokens.json",
]) {
  if (!(key in MOVES)) throw new Error(`golden: no move to extend for ${key}`);
  MOVES[key] += " The kit states foundation = \"material\", so each value it does not set is Material 3's, status colours harmonized toward its primary.";
}

// Tokyo Material's theme.toml states Night and Day, with teal and purple ink tones that pass every floor in both, so its
// contrast exceptions are gone: these files moved for the Day mode and the two accents, and the notes and theme copies
// for the guidance and the removed exceptions.
const DAY = " The kit's theme.toml now states its Day mode and the teal and purple accents (Day's teal-ink and purple-ink hold 4.5:1 under white), where it stated Night and no accents.";
MOVES["dtcg/tokyo-material/ports/tokens/tokyo-material.day.tokens.json"] = "The new core writes the neutral roles for Day, where the old file held Material's md.sys.* tokens." + DAY;
for (const key of [
  "css/tokyo-material/docs/playground/tokyo-material.css",
  "dtcg/tokyo-material/ports/tokens/tokyo-material.tokens.json",
  "tailwind/tokyo-material/ports/tailwind/tokyo-material.css",
  "claude-design/tokyo-material/ports/claude-design/project/components/bundle.css",
  "claude-design/tokyo-material/ports/claude-design/project/tokens.css",
  "claude-design/tokyo-material/ports/claude-design/project/tokens.json",
]) {
  if (!(key in MOVES)) throw new Error(`golden: no move to extend for ${key}`);
  MOVES[key] += DAY;
}

// The core forces no css output: the Web output (breacan/web) writes the stylesheet, so its header names the output web
// where it named css. Only that line moved.
const WEB_HEADER = " The header names the output web, where it named css: the Web output writes the stylesheet now.";
for (const key of ["css/tokyo-material/docs/playground/tokyo-material.css", "css/boombox-design/docs/playground/boombox-design.css"]) {
  if (!(key in MOVES)) throw new Error(`golden: no move to extend for ${key}`);
  MOVES[key] += WEB_HEADER;
}
// Two files with no frozen digest moved the same way, against the new golden main held. Tokyo Mono's stylesheet:
// b6f797b8 on main, 9399b008 now. Tokyo Material's fonts.css, which sits beside its stylesheet in docs/playground/fonts/
// where it sat in src/styles/fonts/: 64b30cd1 on main, 99577e99 now. The font files and licences are byte for byte
// what they were; fonts.css's header is the one line that differs.
MOVES["css/tokyo-mono/src/styles/tokens.css"] = `The Web output writes it.${WEB_HEADER}`;
MOVES["css/tokyo-material/docs/playground/fonts/fonts.css"] = `It moved from src/styles/fonts/ to docs/playground/fonts/, beside the stylesheet.${WEB_HEADER}`;

// Boombox's stylesheet digest was last refreshed at 45c82fc, and no later run set BOOMBOX_DESIGN, so the kit test
// skipped it while it drifted. Bisected: #252 (0bd16c1) added a tracking variable for each type role. The header
// rename above is its only other move.
MOVES["css/boombox-design/docs/playground/boombox-design.css"] += " It gains --type-<role>-tracking: 0px for each of its six type roles (display, title, heading, body, label, caption): the stylesheet writes each role's tracking since #252, which this golden missed because no run set BOOMBOX_DESIGN.";

// Material is a design system now: Web following it writes md-sys.css beside the stylesheet, and the dtcg output
// md-sys.tokens.json and md-sys.day.tokens.json beside the tokens. Tokyo Material's Web follows Material, so its css and
// dtcg goldens gain those three files. They are new paths, so no digest moved and MOVES has no entry for them; the
// 0.33 kit wrote its md.sys names inside the stylesheet and tokens instead, as the entries above say.

// React Native writes one file for each platform that is on, in place of its one tokens.ts.
for (const platform of ["ios", "android"]) {
  MOVES[`react-native/boombox-design/ports/react-native/tokens.${platform}.ts`] = `tokens.ts is gone: ${platform} has its own file, with the same tokens and textStyles exports, from its platform's blend. Boombox's inputs here list no design system, so it follows the foundation at the theme blend, and both files are byte for byte what tokens.ts held.`;
}

// The material base carries Material's reference as its guidance, so a kit on Material 3 has a "From Material 3" section.
for (const key of ["design-md/tokyo-material/DESIGN.md", "agent-plugin/tokyo-material/plugins/tokyo-material/skills/tokyo-material/references/DESIGN.md"]) {
  if (!(key in MOVES)) throw new Error(`golden: no move to extend for ${key}`);
  MOVES[key] += " It gains a \"From Material 3\" section: the material base's guidance, which says where each of Material's values lives.";
}

// The coding agents are one output: it lists the foundation's reference and holds Claude Design's files.
MOVES["agent-plugin/tokyo-material/plugins/tokyo-material/claude-design/"] = "Claude Design's files, byte for byte, where they were under ports/claude-design/";
for (const key of ["agent-plugin/tokyo-material/plugins/tokyo-material/skills/tokyo-material/references/index.md"]) {
  if (!(key in MOVES)) throw new Error(`golden: no move to extend for ${key}`);
  MOVES[key] += " It lists foundation.md, the foundation's reference text.";
}

// One addon per coding agent: the Claude output writes the old agent-plugin output's folder, beside Codex and AGY, and
// its generated header names the output claude where it named agent-plugin. That line is the only one that moved in
// the four reference files below. Claude Design bundles the Web output's components.css and md-sys.css, which on
// Tokyo Material are Material's (the kit no longer sets components: false). Codex's and AGY's manifests, and docs/playground/components.css
// in the css golden, are new paths, so they need no entry; the skill's other files are byte for byte what they were.
const CLAUDE_HEADER = " The header names the output claude, where it named agent-plugin: one addon per coding agent, and Claude writes the shared skill.";
const references = "agent-plugin/tokyo-material/plugins/tokyo-material/skills/tokyo-material/references";
for (const file of ["components.md", "index.md", "notes.md"]) {
  const key = `${references}/${file}`;
  if (!(key in MOVES)) throw new Error(`golden: no move to extend for ${key}`);
  MOVES[key] += CLAUDE_HEADER;
}
MOVES[`${references}/foundation.md`] = `It has no frozen digest; against the new golden main held (c16b27d6), it moved.${CLAUDE_HEADER}`;
MOVES["agent-plugin/tokyo-material/plugins/tokyo-material/claude-design/project/components/bundle.css"] = "After the faces and the Web output's stylesheet, which are as they were, it holds the rest of the files the Web output writes, byte for byte and in its order, which on Tokyo Material are Material's: components.css (the shadow colour per mode and the Material 3 anatomy layer over the web renderer's rules, where it held the web renderer's rules alone), then md-sys.css, the --md-sys-* values components.css reads, such as --md-sys-shape-corner-full, which the stylesheet lacks.";

// The agent addons' moves (design-md, claude-design, agent-plugin): the new core writes neutral role names and describes
// the component spec, so each file below differs for the reason beside it. Removed and added paths need none.
function agentMoves(): Record<string, string> {
  const plugin = "agent-plugin/tokyo-material/plugins/tokyo-material";
  const design = "claude-design/tokyo-material/ports/claude-design/project";
  const references = `${plugin}/skills/tokyo-material/references`;
  const moves: Record<string, string> = {
    [`${plugin}/.claude-plugin/plugin.json`]: "the `material-3` keyword is gone: the theme starts from the tartan base until the Material addon ports",
    [`${references}/breacan.rules.json`]: "the rules file is the core's data format (usage, variables and emoji-icon records) over the neutral role variables, not the kit's usage over --md-sys-*; it also lists the variables of the two new ink tones, teal-ink and purple-ink",
    [`${references}/components.md`]: "written from the component spec and its Material and Apple rows, not Beer's specimens",
    [`${references}/index.md`]: "names the theme tokyo-material (it has a name and no title), lists DESIGN.md, and the header names the output agent-plugin",
    [`${references}/notes.md`]: "the header names the output agent-plugin, where the old one said plugin; the text is the kit's nine guidance sections, which the owner has reviewed",
    [`${references}/theme.toml`]: "the header says this is a copy of the theme file, where the old one was the generic header; Day's teal and purple have ink tones that pass 4.5:1, so the two contrast exceptions are gone",
    [`${design}/README.md`]: "the 'Exceptions to Material 3' section is gone, since it lists Material tokens the tartan base does not set; it now carries the kit's reviewed guidance sections",
    "design-md/tokyo-material/DESIGN.md": "the body is the kit's nine guidance sections from notes.md, which the owner has reviewed, plus the table of colours that pass contrast on each fill, where the old one listed each role",
    [`${references}/DESIGN.md`]: "the body is the kit's nine guidance sections from notes.md, which the owner has reviewed, plus the table of colours that pass contrast on each fill, where the old one listed each role",
    [`${design}/tokens.json`]: "the colour, type, corner, space and state roles by neutral name, with a value per mode",
    [`${design}/tokens.css`]: "the neutral roles' variables, with a [data-theme] block per mode, and the type styles as classes",
    [`${design}/components/bundle.css`]: "the theme's stylesheet and the web renderer's component CSS, where the old one held Beer CSS; each text style sets its letter-spacing from its tracking variable",
    [`${design}/components/Cover/preview.html`]: "drawn from the accent and corner roles by their neutral variables, not the md-sys ones",
  };
  const components = ["Button", "Card", "Checkbox", "Chip", "Dialog", "IconButton", "Progress", "Radio", "Select", "Slider", "Switch", "Tabs", "TextField"];
  for (const name of components) {
    moves[`${design}/components/${name}/preview.html`] = "drawn by the web renderer from the spec's example and each combination of its variant axes, each instance marked with its component, variant and state, where the old one was Beer's markup";
    moves[`${design}/components/${name}/README.md`] = "links the spec's Material and Apple pages, where the old one linked Beer's markup docs";
  }
  return moves;
}

/** The `addon/kit/path` of every new golden digest that differs from an old one and is not in MOVES. */
export const unexplained = (): string[] => goldenAddons().flatMap((addon) => {
  const [old, now] = [readGolden("old", addon), readGolden("new", addon)];
  return Object.entries(now).flatMap(([kit, files]) => Object.entries(files)
    .filter(([path, digest]) => old[kit]?.[path] !== undefined && old[kit][path] !== digest)
    .map(([path]) => `${addon}/${kit}/${path}`).filter((key) => !(key in MOVES)));
});
