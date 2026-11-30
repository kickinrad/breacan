// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// DESIGN.md in Google's format (github.com/google-labs-code/design.md): the theme's neutral roles as front matter,
// a component for each colour pair the component spec draws, and a body that states the usage rules. The colours are
// the core's colour roles by name (`surface-default`, `on-accent-default`, and `primary` for `color.accent.default`), the typography the type roles, the
// corners and spacing the corner and space roles. The rules come from each role's contrast data in `breacan`'s roles.
import { defineAddon, defineOutput, ROLES, roleAt, type OutputContext, type OutputFile, type PanelContext, type Token } from "breacan";
import { drawnPairs, INTERACTION } from "breacan/components";

const options = {
  path: { type: "string", description: "The DESIGN.md file, from the project root.", default: "DESIGN.md" },
  body: { type: "string", description: "A Markdown file whose text replaces the generated body, from the project root." },
} as const;

// A role path without its property: `color.on-accent.default` is `on-accent-default`. The format wants a color named
// `primary`, so the accent's fill takes that name.
const slug = (path: string) => (path === "color.accent.default" ? "primary" : path.split(".").slice(1).join("-"));
const dimension = (value: any): string => (typeof value === "object" ? `${value.value}${value.unit}` : String(value));
const hex = (token: Token): string => {
  if (token.type !== "color") throw new Error(`design-md: ${token.path} is a ${token.type}, not a colour`);
  const { components, alpha, hex: plain } = token.value;
  const base = plain ?? `#${components.map((each) => Math.round(Number(each) * 255).toString(16).padStart(2, "0")).join("")}`;
  return alpha === undefined || alpha === 1 ? base : `${base}${Math.round(alpha * 255).toString(16).padStart(2, "0")}`;
};

const groups = (tokens: Token[]) => {
  const at = new Map(tokens.map((token) => [token.path, token]));
  const need = (path: string) => at.get(path) ?? ((): never => { throw new Error(`design-md: the theme has no ${path}; a base must give every core role a value`); })();
  const colors: Record<string, string> = {};
  const typography: Record<string, unknown> = {};
  const rounded: Record<string, string> = {};
  const spacing: Record<string, string> = {};
  for (const role of ROLES) {
    const token = role.optional ? at.get(role.path) : need(role.path);
    if (!token) continue;
    if (token.type === "color") colors[slug(role.path)] = hex(token);
    if (token.type === "typography") {
      const { fontFamily, fontSize, fontWeight, lineHeight, letterSpacing } = token.value as Record<string, any>;
      typography[slug(role.path)] = {
        fontFamily: [fontFamily].flat()[0], fontSize: dimension(fontSize), fontWeight: Number(fontWeight),
        lineHeight: dimension(lineHeight), ...(letterSpacing !== undefined && { letterSpacing: dimension(letterSpacing) }),
      };
    }
    if (token.type === "dimension" && role.path.startsWith("corner.")) rounded[slug(role.path)] = dimension(token.value);
    if (token.type === "dimension" && role.path.startsWith("space.")) spacing[slug(role.path)] = dimension(token.value);
  }
  return { colors, typography, rounded, spacing };
};

// One component per colour pair the spec draws in a resting state, then one for each colour no pair names, so every
// colour is referenced.
const components = (colors: Record<string, string>) => {
  const found: Record<string, Record<string, string>> = {};
  const resting = (words: string[]) => !words.some((word) => (INTERACTION as readonly string[]).includes(word));
  for (const { at, color, background, text } of drawnPairs()) {
    const words = at.split(" ");
    if (!text || !resting(words)) continue;
    found[words.filter((word) => word !== "root").join("-")] = { backgroundColor: `{colors.${slug(background.role)}}`, textColor: `{colors.${slug(color.role)}}` };
  }
  const used = new Set(Object.values(found).flatMap((each) => Object.values(each)));
  for (const name of Object.keys(colors)) if (!used.has(`{colors.${name}}`)) found[name] = { backgroundColor: `{colors.${name}}` };
  return found;
};

const body = (name: string, front: ReturnType<typeof groups>) => {
  const rules = ROLES.filter((role) => role.contrast).map((role) => `- Do put \`${slug(role.path)}\` only on ${role.contrast!.on.map((on) => `\`${slug(on)}\``).join(", ")}, at ${role.contrast!.ratio}:1 or better.`);
  const list = (record: Record<string, string>) => Object.entries(record).map(([key, value]) => `${key}: ${value}`).join(", ");
  return `
## Overview

${name}, built by Breacán on its neutral roles. Each role names a job, such as \`surface-default\` for the page or \`text-muted\` for secondary text; use the role, never its value.

## Colors

${ROLES.filter((role) => role.type === "color" && front.colors[slug(role.path)]).map((role) => `- \`${slug(role.path)}\` (${front.colors[slug(role.path)]}): ${role.job}`).join("\n")}

## Typography

${Object.keys(front.typography).map((role) => `- \`${role}\`: ${roleAt(`type.${role}`)!.job}`).join("\n")}

## Layout

Space comes from the spacing scale (${list(front.spacing)}); never a value between its steps.

## Shapes

Corners are ${list(front.rounded)}. A component takes the corner its kind uses, never a radius of its own.

## Components

Each component below is a colour pair the component spec draws: the background it sits on and the text or icon colour on it.

## Do's and Don'ts

${rules.join("\n")}
- Don't hand-type a colour, size, radius or duration the theme defines; \`breacan lint\` flags it.
`;
};

// The DESIGN.md of one resolution: its front matter's groups, and the text with its header.
const designMdOf = async ({ theme: { name, version }, options, read }: OutputContext<{ path: string; body?: string }>, tokens: Token[]) => {
  const front = groups(tokens);
  const text = options.body === undefined ? body(name, front) : `\n${(await read(options.body)).trim()}\n`;
  const yaml = Bun.YAML.stringify({ name, colors: front.colors, typography: front.typography, rounded: front.rounded, spacing: front.spacing, components: components(front.colors) }, null, 2);
  // The header sits inside the front matter, which a DESIGN.md reader needs on line 1, as a YAML comment.
  return { front, content: `---\n# Generated by Breacán from ${name}${version ? ` ${version}` : ""}, output design-md: do not edit; change the kit's inputs and rebuild.\n${yaml}\n---\n${text}` };
};

// shortcut: the default mode only, since a DESIGN.md holds one set of colours; the other modes' values are in the theme, and the panel shows each.
const write = async (context: OutputContext<{ path: string; body?: string }>): Promise<OutputFile[]> =>
  [{ path: context.options.path, content: (await designMdOf(context, context.permutations[0]!.tokens)).content }];

const esc = (value: string) => value.replace(/[&<>"]/g, (char) => `&${({ "&": "amp", "<": "lt", ">": "gt", '"': "quot" })[char]};`);

// What studio shows: the DESIGN.md the theme gives in the mode, as its colours drawn and its text as the file holds it.
// The page is static (no script), as a panel is.
const panel = {
  title: "DESIGN.md",
  async page(context: PanelContext<{ path: string; body?: string }>) {
    const { mode } = context;
    const found = context.permutations.find((each) => each.mode.name === mode.name);
    if (!found) throw new Error(`design-md: the theme has no resolution for the mode ${mode.name}`);
    const { front, content } = await designMdOf(context, found.tokens);
    const swatches = Object.entries(front.colors).map(([role, value]) => `<li><span class="swatch" style="background:${esc(value)}"></span><code>${esc(role)}</code> ${esc(value)}</li>`).join("");
    return { html: `<!doctype html>
<html lang="en" data-theme="${esc(mode.name)}" style="color-scheme:${mode.scheme}">
<head>
<meta charset="utf-8">
<title>${esc(context.options.path)}</title>
<style>
body { margin: 0; padding: 1rem 1.5rem; font: 0.875rem/1.5 system-ui, sans-serif; color: CanvasText; background: Canvas; }
h1 { margin: 0 0 0.25rem; font-size: 1rem; } p { margin: 0 0 1rem; }
ul { display: grid; grid-template-columns: repeat(auto-fill, minmax(14rem, 1fr)); gap: 0.25rem 1rem; margin: 0 0 1rem; padding: 0; list-style: none; }
.swatch { display: inline-block; inline-size: 1rem; block-size: 1rem; margin-inline-end: 0.5rem; vertical-align: middle; border: 1px solid GrayText; }
pre { margin: 0; padding: 1rem; overflow: auto; white-space: pre-wrap; border: 1px solid GrayText; font: 0.8125rem/1.5 ui-monospace, monospace; }
</style>
</head>
<body>
<h1>${esc(context.options.path)}</h1>
<p>The ${esc(mode.name)} mode's colours.</p>
<ul>${swatches}</ul>
<pre>${esc(content)}</pre>
</body>
</html>
` };
  },
};

/** The design-md addon: `addons: [designMd]` in breacan.config.ts. A default addon `breacan init` installs. */
export default defineAddon({ name: "@breacan/design-md", parts: [defineOutput({ name: "design-md", options, write, panel })] });
