// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What the coding-agent addons (@breacan/claude, @breacan/codex, @breacan/agy) share: one plugin folder under <path>
// that every agent installs. Each agent writes its own manifest there, and the skill beside them is one for all:
// skills/<name>/SKILL.md (a starter, unless the theme holds its own: `ownSkill`) and its references. These are
// components.md (each component of the spec with its Material 3 and Apple guidance), DESIGN.md (the roles and their
// rules, from the design-md output), foundation.md (the reference text the foundation gives, when it gives one), the
// theme's notes and theme.toml, breacan.rules.json (the usage rules as data, for `breacan lint --rules`), and index.md,
// which lists them. Where several agents share a folder, a fixed order decides, not the order in addons: each addon
// names the agents ahead of it (`after`: Claude, then Codex, then AGY), the first present writes the skill and the rest
// write their manifest alone, so no file is written twice; two that would write the skill differently fail, naming the
// files that differ.
import { existsSync } from "node:fs";
import { normalize } from "node:path";
import type { OptionsOf, OutputContext, OutputFile, Token } from "./addon.ts";
import { SPEC } from "./components.ts";
import { cssVar } from "./css.ts";
import { guidanceChain, languageName, SECTIONS } from "./guidance.ts";
import { ROLES } from "./roles.ts";

/** The options every agent addon takes. */
export const pluginOptions = {
  path: { type: "string", description: "The plugin's folder, from the project root.", required: true },
  description: { type: "string", description: "The manifest's one line; by default it says the plugin builds UI on the theme." },
  repository: { type: "string", description: "A URL, where the theme's files are." },
  author: { type: "string", description: "The author's name in the manifest." },
  authorEmail: { type: "string", description: "The author's email in the manifest; needs author." },
  authorUrl: { type: "string", description: "The author's URL in the manifest; needs author." },
  ownSkill: { type: "boolean", description: "The theme holds its own skills/<name>/SKILL.md in the plugin's folder; the plugin then writes none.", default: false },
  notes: { type: "string", description: "A Markdown file of the theme's own rules, copied into the references, from the project root." },
  theme: { type: "string", description: "The theme file copied into the references, from the project root.", default: "theme.toml" },
} as const;
export type PluginOptions = OptionsOf<typeof pluginOptions>;

/** Where an agent reads its manifest, and what its format adds to the shared fields. */
export interface Manifest {
  /** The manifest's folder in the plugin's, such as `.claude-plugin`. */
  folder: string;
  /** Whether the manifest lists the theme's version. */
  versioned: boolean;
  /** Fields only this agent's format has, such as Codex's `skills`. */
  extra?: Record<string, unknown>;
}

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
type Reference = [file: string, purpose: string, content: string];

const variable = (path: string) => cssVar({ segments: path.split(".") });

// The rules file `breacan lint --rules` reads (docs/commands.md, Lint): a usage record for each role with contrast data,
// the variables the theme and the component renderer define, and the emoji-icon check.
const rules = (tokens: Token[]) => ({
  rules: [
    ...ROLES.filter((role) => role.contrast).map((role) => ({ kind: "usage", variable: variable(role.path), on: role.contrast!.on.map(variable) })),
    { kind: "variables", names: tokens.map((token) => cssVar(token)).sort() },
    { kind: "emoji-icon" },
  ],
});

const row = (cell: { name?: string; cite?: string; status: string }) => `[${cell.name ?? "component list"}](${cell.cite}) (${cell.status})`;
const components = (title: string) => `# ${title}'s components

The components the theme describes, each as component tokens on the theme's roles. The web renderer draws each one; Material and Apple name their own.

| Component | Job | Material 3 | Apple HIG |
| --- | --- | --- | --- |
${Object.entries(SPEC.components).map(([name, each]) => `| ${name} | ${each.job} | ${row(each.platforms.material)} | ${row(each.platforms.apple)} |`).join("\n")}
`;

// The foundation's reference text, from the guidance chain; a foundation that gives none has no file.
const foundationReference = async ({ theme: { foundation }, read }: OutputContext<PluginOptions>): Promise<Reference[]> => {
  const [layer] = await guidanceChain({ foundation, layers: [] }, read);
  if (!layer) return [];
  const title = languageName(foundation.name);
  const { lead, sections } = layer.guidance;
  const text = [`# From ${title}`, lead, ...SECTIONS.flatMap((each) => (sections.has(each) ? [`## ${each}\n\n${sections.get(each)}`] : []))].filter(Boolean).join("\n\n");
  return [["foundation.md", `where ${title}'s guidance and values are`, `${text}\n`]];
};

// The skill: its references, their index, and the starter SKILL.md unless the theme holds its own.
const skillFiles = async (context: OutputContext<PluginOptions>, by: string, skillDir: string): Promise<OutputFile[]> => {
  const { theme: { name, version }, permutations: [{ tokens, components: defined }], options, read, output } = context;
  const design = (await output("design-md"))[0];
  if (!design) throw new Error(`${by}: the design-md output wrote no file`);
  const references: Reference[] = [
    ["components.md", "each component the theme describes, with its guidance", components(name)],
    ["DESIGN.md", "the theme's roles and values, and the rules for using them", design.content as string],
    ...(await foundationReference(context)),
    ["breacan.rules.json", "the lint config: run `breacan lint --rules <this file> <paths>` on the code you change", `${JSON.stringify(rules([...tokens, ...defined]), null, 2)}\n`],
    ...(options.notes === undefined ? [] : [["notes.md", "the theme's own rules", await read(options.notes)] as Reference]),
    ["theme.toml", "the theme's values as it writes them", `# Generated by Breacán from ${name}${version ? ` ${version}` : ""}: do not edit; this is a copy of ${options.theme}.\n${await read(options.theme)}`],
  ];
  const index = `# ${name}'s references\n\n${references.map(([file, purpose]) => `- [${file}](${file}): ${purpose}.`).join("\n")}\n`;
  const starter = `---\nname: ${name}\ndescription: Build UI on the ${name} theme. Use when building or changing any UI in a project that uses ${name}.\n---\n\n# ${name}\n\nBuild with the theme's tokens, never a value of your own. Read [references/index.md](references/index.md) first, then the reference the work needs. Before you finish, run \`breacan lint --rules <this skill's folder>/references/breacan.rules.json <the files you changed>\`, and fix every finding.\n`;
  return [
    { path: `${skillDir}/references/index.md`, content: index },
    ...references.map(([file, , content]) => ({ path: `${skillDir}/references/${file}`, content })),
    ...(options.ownSkill ? [] : [{ path: `${skillDir}/SKILL.md`, content: starter }]),
  ];
};

const sameContent = (a: OutputFile["content"], b: OutputFile["content"]) =>
  typeof a === "string" || typeof b === "string" ? a === b : a.length === b.length && a.every((byte, at) => byte === b[at]);

/**
 * An agent's files in the plugin folder: its manifest, and the skill unless an output named in `after` already writes
 * that skill. `by` is the output's name, which every message starts with. `after` lists the agent outputs that write the
 * skill before this one, in order, such as `["claude"]` for Codex; one the project lacks is passed over.
 */
export const pluginFiles = async (context: OutputContext<PluginOptions>, { by, manifest, after }: { by: string; manifest: Manifest; after: string[] }): Promise<OutputFile[]> => {
  const { theme: { name, version }, options, output } = context;
  if (!NAME.test(name) || name.length > 64) throw new Error(`${by} needs a theme name in kebab-case of at most 64 characters, not "${name}"`);
  for (const key of ["description", "repository", "author"] as const) {
    if (options[key] !== undefined && !options[key]!.trim()) throw new Error(`${by}'s ${key} must be a non-empty string`);
  }
  if ((options.authorEmail !== undefined || options.authorUrl !== undefined) && options.author === undefined) throw new Error(`${by}'s authorEmail and authorUrl need author`);
  const dir = options.path;
  const skillDir = `${dir}/skills/${name}`;
  if (options.ownSkill && !existsSync(`${skillDir}/SKILL.md`)) throw new Error(`${by}: ownSkill is true but ${skillDir}/SKILL.md does not exist`);

  const fields = {
    name,
    description: options.description ?? `Build UI on the ${name} theme: its rules, components and token names.`,
    ...(options.author && { author: { name: options.author, ...(options.authorEmail && { email: options.authorEmail }), ...(options.authorUrl && { url: options.authorUrl }) } }),
    ...(options.repository && { repository: options.repository }),
    keywords: [name, "design-system", "ui"],
  };
  const manifestFile = { path: `${dir}/${manifest.folder}/plugin.json`, content: `${JSON.stringify({ ...fields, ...(manifest.versioned && version && { version }), ...manifest.extra }, null, 2)}\n` };
  const skill = await skillFiles(context, by, skillDir);

  // The skill's folder as the build resolves it, so "plugins/x" and "./plugins/x/" are one folder.
  const at = (path: string) => normalize(path);
  const root = `${at(skillDir)}/`;
  for (const earlier of after) {
    const theirs = (await output(earlier, { ifPresent: true })).filter((file) => at(file.path).startsWith(root));
    if (!theirs.length) continue;
    const mine = new Map(skill.map((file) => [at(file.path), file.content]));
    const other = new Map(theirs.map((file) => [at(file.path), file.content]));
    const differ = [...new Set([...mine.keys(), ...other.keys()])].filter((path) => !mine.has(path) || !other.has(path) || !sameContent(mine.get(path)!, other.get(path)!)).sort();
    if (differ.length) throw new Error(`${by} and ${earlier} share the plugin folder ${dir} and would write its skill differently (${differ.map((path) => path.slice(root.length)).join(", ")}); give both the same ownSkill, notes and theme options, or each its own path`);
    return [manifestFile];
  }
  return [manifestFile, ...skill];
};
