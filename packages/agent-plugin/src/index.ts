// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The coding-agent output: one folder under <path> that every agent installs. It holds a manifest for each agent the
// config names (Claude's always) and, beside the skill skills/<name>/SKILL.md, its references: components.md (each
// component of the spec with its Material 3 and Apple guidance), DESIGN.md (the roles and their rules, from the
// design-md output), foundation.md (the reference text the foundation gives, when it gives one), the theme's notes and
// theme.toml when it has them, and index.md, which lists them. The theme's own skill is hand-written (option
// `ownSkill`); with none, the output writes a starter. The references also hold breacan.rules.json, the usage rules as
// data: each role's allowed backgrounds from its contrast data, the theme's variables, and the emoji-as-icon check. A
// consumer that holds only the folder runs `breacan lint --rules <path>/skills/<name>/references/breacan.rules.json
// <paths>`. Claude also covers Claude Design, whose files go under <path>/claude-design/ (claude-design.ts). Needs the
// design-md output.
import { existsSync } from "node:fs";
import { defineAddon, defineOutput, ROLES, type OptionsOf, type OutputContext, type OutputFile, type Token } from "breacan";
import { SPEC } from "breacan/components";
import { cssVar } from "breacan/css";
import { guidanceChain, languageName, SECTIONS } from "breacan/guidance";
import { claudeDesign } from "./claude-design.ts";

const schema = {
  path: { type: "string", description: "The plugin's folder, from the project root.", required: true },
  description: { type: "string", description: "The manifest's one line; by default it says the plugin builds UI on the theme." },
  repository: { type: "string", description: "A URL, where the theme's files are." },
  author: { type: "string", description: "The author's name in the manifest." },
  authorEmail: { type: "string", description: "The author's email in the manifest; needs author." },
  authorUrl: { type: "string", description: "The author's URL in the manifest; needs author." },
  ownSkill: { type: "boolean", description: "The theme holds its own skills/<name>/SKILL.md in the plugin's folder; the plugin then writes none.", default: false },
  notes: { type: "string", description: "A Markdown file of the theme's own rules, copied into the references and used as Claude Design's README, from the project root." },
  codex: { type: "boolean", description: "Write Codex's manifest too.", default: false },
  agy: { type: "boolean", description: "Write AGY's manifest too.", default: false },
  theme: { type: "string", description: "The theme file copied into the references, from the project root.", default: "theme.toml" },
} as const;

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Where each agent reads its manifest, and what its format adds to the shared fields. Claude's is always written; the
// others when the option of their name is true. Codex names its skills folder, and Codex and AGY list a version.
const MANIFESTS = {
  claude: { folder: ".claude-plugin", versioned: false, extra: {} },
  codex: { folder: ".codex-plugin", versioned: true, extra: { skills: "./skills/" } },
  agy: { folder: ".antigravity-plugin", versioned: true, extra: {} },
} as const;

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
const foundationReference = async ({ theme: { foundation }, read }: OutputContext<OptionsOf<typeof schema>>): Promise<[string, string, string][]> => {
  const [layer] = await guidanceChain({ foundation, layers: [] }, read);
  if (!layer) return [];
  const title = languageName(foundation.name);
  const { lead, sections } = layer.guidance;
  const text = [`# From ${title}`, lead, ...SECTIONS.flatMap((each) => (sections.has(each) ? [`## ${each}\n\n${sections.get(each)}`] : []))].filter(Boolean).join("\n\n");
  return [["foundation.md", `where ${title}'s guidance and values are`, `${text}\n`]];
};

const write = async (context: OutputContext<OptionsOf<typeof schema>>): Promise<OutputFile[]> => {
  const { theme, permutations: [{ tokens, components: defined }], options, read, output } = context;
  const { name, version } = theme;
  if (!NAME.test(name) || name.length > 64) throw new Error(`agent-plugin needs a theme name in kebab-case of at most 64 characters, not "${name}"`);
  for (const key of ["description", "repository", "author"] as const) {
    if (options[key] !== undefined && !options[key]!.trim()) throw new Error(`agent-plugin's ${key} must be a non-empty string`);
  }
  if ((options.authorEmail !== undefined || options.authorUrl !== undefined) && options.author === undefined) throw new Error("agent-plugin's authorEmail and authorUrl need author");
  const dir = options.path;
  const skillDir = `${dir}/skills/${name}`;
  if (options.ownSkill && !existsSync(`${skillDir}/SKILL.md`)) throw new Error(`agent-plugin: ownSkill is true but ${skillDir}/SKILL.md does not exist`);
  const design = (await output("design-md"))[0];
  if (!design) throw new Error("agent-plugin: the design-md output wrote no file");

  const manifest = {
    name,
    description: options.description ?? `Build UI on the ${name} theme: its rules, components and token names.`,
    ...(options.author && { author: { name: options.author, ...(options.authorEmail && { email: options.authorEmail }), ...(options.authorUrl && { url: options.authorUrl }) } }),
    ...(options.repository && { repository: options.repository }),
    keywords: [name, "design-system", "ui"],
  };
  const references: [string, string, string][] = [
    ["components.md", "each component the theme describes, with its guidance", components(name)],
    ["DESIGN.md", "the theme's roles and values, and the rules for using them", design.content as string],
    ...(await foundationReference(context)),
    ["breacan.rules.json", "the lint config: run `breacan lint --rules <this file> <paths>` on the code you change", `${JSON.stringify(rules([...tokens, ...defined]), null, 2)}\n`],
    ...(options.notes === undefined ? [] : [["notes.md", "the theme's own rules", await read(options.notes)] as [string, string, string]]),
    ["theme.toml", "the theme's values as it writes them", `# Generated by Breacán from ${name}${version ? ` ${version}` : ""}: do not edit; this is a copy of ${options.theme}.\n${await read(options.theme)}`],
  ];
  const index = `# ${name}'s references\n\n${references.map(([file, purpose]) => `- [${file}](${file}): ${purpose}.`).join("\n")}\n`;
  const starter = `---\nname: ${name}\ndescription: Build UI on the ${name} theme. Use when building or changing any UI in a project that uses ${name}.\n---\n\n# ${name}\n\nBuild with the theme's tokens, never a value of your own. Read [references/index.md](references/index.md) first, then the reference the work needs. Before you finish, run \`breacan lint --rules <this skill's folder>/references/breacan.rules.json <the files you changed>\`, and fix every finding.\n`;
  const manifests = (Object.keys(MANIFESTS) as (keyof typeof MANIFESTS)[]).filter((agent) => agent === "claude" || options[agent]).map((agent) => {
    const { folder, versioned, extra } = MANIFESTS[agent];
    return { path: `${dir}/${folder}/plugin.json`, content: `${JSON.stringify({ ...manifest, ...(versioned && version && { version }), ...extra }, null, 2)}\n` };
  });
  return [
    ...manifests,
    { path: `${skillDir}/references/index.md`, content: index },
    ...references.map(([file, , content]) => ({ path: `${skillDir}/references/${file}`, content })),
    ...(options.ownSkill ? [] : [{ path: `${skillDir}/SKILL.md`, content: starter }]),
    ...(await claudeDesign(context)),
  ];
};

/** The agent-plugin addon: `addons: [agentPlugin]` in breacan.config.ts, beside design-md. */
export default defineAddon({ name: "@breacan/agent-plugin", parts: [defineOutput({ name: "agent-plugin", title: "Coding agents", group: "agents", summary: "A skill folder for coding agents, and the theme as a Claude Design System.", options: schema, write })] });
