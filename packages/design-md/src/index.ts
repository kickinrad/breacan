// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// DESIGN.md in Google's format (github.com/google-labs-code/design.md): the theme's neutral roles as front matter,
// a component for each colour pair the component spec draws, and a body that states the usage rules. The colours are
// the core's colour roles by name (`surface-default`, `on-accent-default`, and `primary` for `color.accent.default`), the typography the type roles, the
// corners and spacing the corner and space roles. The rules come from each role's contrast data in `breacan`'s roles.
import { defineAddon, defineOutput, ROLES, roleAt, type OutputContext, type OutputFile, type Token } from "breacan";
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

// shortcut: the default mode only, since a DESIGN.md holds one set of colours; the other modes' values are in the theme.
const write = async ({ theme: { name, version }, permutations: [{ tokens }], options, read }: OutputContext<{ path: string; body?: string }>): Promise<OutputFile[]> => {
  const front = groups(tokens);
  const text = options.body === undefined ? body(name, front) : `\n${(await read(options.body)).trim()}\n`;
  const yaml = Bun.YAML.stringify({ name, colors: front.colors, typography: front.typography, rounded: front.rounded, spacing: front.spacing, components: components(front.colors) }, null, 2);
  // The header sits inside the front matter, which a DESIGN.md reader needs on line 1, as a YAML comment.
  return [{ path: options.path, content: `---\n# Generated by Breacán from ${name}${version ? ` ${version}` : ""}, output design-md: do not edit; change the kit's inputs and rebuild.\n${yaml}\n---\n${text}` }];
};

/** The design-md addon: `addons: [designMd]` in breacan.config.ts. A default addon `breacan init` installs. */
export default defineAddon({ name: "@breacan/design-md", parts: [defineOutput({ name: "design-md", options, write })] });
