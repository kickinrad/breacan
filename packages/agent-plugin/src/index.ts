// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The theme's agent plugin: one folder that Claude Code and Codex both install, written under <path>: the manifest
// .claude-plugin/plugin.json and, beside the skill skills/<name>/SKILL.md, its references: components.md (each
// component of the spec with its Material 3 and Apple guidance), DESIGN.md (the roles and their rules, from the
// design-md output), the theme's notes and theme.toml when it has them, and index.md, which lists them. The theme's
// own skill is hand-written (option `ownSkill`); with none, the plugin writes a starter. The plugin also carries the
// usage rules as lint rules, so `breacan lint` flags a role's colour put on a background its contrast data does not
// allow. Needs the design-md output.
import { existsSync } from "node:fs";
import { defineAddon, defineOutput, ROLES, type LintFinding, type LintRule, type OptionsOf, type OutputContext, type OutputFile } from "breacan";
import { SPEC } from "breacan/components";
import { cssVar } from "breacan/css";

const schema = {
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

const NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// The usage rules: a role's text colour on a background its contrast data does not list. Each `{ … }` block is read on
// its own; its last background variable is what the text sits on.
const variable = (path: string) => cssVar({ segments: path.split(".") });
const ON = new Map(ROLES.filter((role) => role.contrast).map((role) => [variable(role.path), role.contrast!.on.map(variable)]));
const TEXT = new Set(["color", "fill", "stroke", "caret-color", "-webkit-text-fill-color"]);
const vars = (value: string) => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map(([, found]) => found!);
const usage: LintRule = {
  name: "usage",
  extensions: [".css", ".scss", ".html", ".jinja"],
  check: (text) => {
    const found: LintFinding[] = [];
    for (const block of text.matchAll(/\{([^{}]*)\}/g)) {
      const declarations: { property: string; value: string; at: number }[] = [];
      let at = block.index + 1;
      for (const part of block[1]!.split(";")) {
        const match = part.match(/^\s*([\w-]+)\s*:\s*([\s\S]*?)\s*$/);
        if (match) declarations.push({ property: match[1]!.toLowerCase(), value: match[2]!, at: at + part.search(/\S|$/) });
        at += part.length + 1;
      }
      const background = declarations.filter(({ property }) => property === "background" || property === "background-color").flatMap(({ value }) => vars(value)).at(-1);
      if (!background) continue;
      for (const { property, value, at: index } of declarations) {
        if (!TEXT.has(property)) continue;
        for (const name of vars(value)) {
          const allowed = ON.get(name);
          if (allowed && !allowed.includes(background)) found.push({ index, value: `${name} sits on ${background}; its rule allows ${allowed.join(", ")}` });
        }
      }
    }
    return found;
  },
};

const row = (cell: { name?: string; cite?: string; status: string }) => `[${cell.name ?? "component list"}](${cell.cite}) (${cell.status})`;
const components = (title: string) => `# ${title}'s components

The components the theme describes, each as component tokens on the theme's roles. The web renderer draws each one; Material and Apple name their own.

| Component | Job | Material 3 | Apple HIG |
| --- | --- | --- | --- |
${Object.entries(SPEC.components).map(([name, each]) => `| ${name} | ${each.job} | ${row(each.platforms.material)} | ${row(each.platforms.apple)} |`).join("\n")}
`;

// shortcut: none of the three optional inputs is required, so a theme without notes builds without that reference.
const write = async ({ theme, options, read, output }: OutputContext<OptionsOf<typeof schema>>): Promise<OutputFile[]> => {
  const { name } = theme;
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
    ["DESIGN.md", "the theme's roles and values, and the rules for using them", design.content],
    ...(options.notes === undefined ? [] : [["notes.md", "the theme's own rules", await read(options.notes)] as [string, string, string]]),
    ["theme.toml", "the theme's values as it writes them", `# Generated by Breacán from ${name}: do not edit; this is a copy of ${options.theme}.\n${await read(options.theme)}`],
  ];
  const index = `# ${name}'s references\n\n${references.map(([file, purpose]) => `- [${file}](${file}): ${purpose}.`).join("\n")}\n`;
  const starter = `---\nname: ${name}\ndescription: Build UI on the ${name} theme. Use when building or changing any UI in a project that uses ${name}.\n---\n\n# ${name}\n\nBuild with the theme's tokens, never a value of your own. Read [references/index.md](references/index.md) first, then the reference the work needs. Before you finish, run \`breacan lint\` on the files you changed, and fix every finding.\n`;
  return [
    { path: `${dir}/.claude-plugin/plugin.json`, content: `${JSON.stringify(manifest, null, 2)}\n` },
    { path: `${skillDir}/references/index.md`, content: index },
    ...references.map(([file, , content]) => ({ path: `${skillDir}/references/${file}`, content })),
    ...(options.ownSkill ? [] : [{ path: `${skillDir}/SKILL.md`, content: starter }]),
  ];
};

/** The agent-plugin addon: `addons: [agentPlugin]` in breacan.config.ts, beside design-md. */
export default defineAddon({ name: "@breacan/agent-plugin", parts: [defineOutput({ name: "agent-plugin", options: schema, write, rules: [usage] })] });
