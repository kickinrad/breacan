// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// DESIGN.md in Google's format (github.com/google-labs-code/design.md): the theme's neutral roles as front matter,
// a component for each colour pair the component spec draws, and a body of the theme's guidance. The colours are the
// core's colour roles by name (`surface-default`, `on-accent-default`, and `primary` for `color.accent.default`), the
// typography the type roles, the corners and spacing the corner and space roles. The tokens live only in the front
// matter; the body is the guidance chain (`breacan/guidance`) by section, plus the contrast pairs from each role's contrast data.
import { defineAddon, defineOutput, ROLES, type AssetEntry, type OutputContext, type OutputFile, type Token } from "breacan";
import { drawnPairs, INTERACTION } from "breacan/components";
import { guidanceChain, languageName, mergeChain, SECTIONS, type Layer } from "breacan/guidance";

const options = {
  path: { type: "string", description: "The DESIGN.md file, from the project root.", default: "DESIGN.md" },
  notes: { type: "string", description: "The theme's own notes (notes.md), whose sections join the body after the foundation's and the kits', from the project root." },
} as const;
type Options = { path: string; notes?: string };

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

// The pairs the theme's contrast data holds, as a table by fill: fills that take the same colours share a row.
const pairs = (colors: Record<string, string>) => {
  const byFill = new Map<string, Map<number, string[]>>();
  for (const role of ROLES) {
    if (!role.contrast || !colors[slug(role.path)]) continue;
    for (const on of role.contrast.on.filter((fill) => colors[slug(fill)])) {
      const ratios = byFill.get(slug(on)) ?? byFill.set(slug(on), new Map()).get(slug(on))!;
      ratios.set(role.contrast.ratio, [...(ratios.get(role.contrast.ratio) ?? []), slug(role.path)]);
    }
  }
  const ratios = [...new Set([...byFill.values()].flatMap((each) => [...each.keys()]))].sort((a, b) => b - a);
  const rows = new Map<string, string[]>();
  for (const [fill, each] of byFill) {
    const cells = ratios.map((ratio) => (each.get(ratio) ?? []).map((name) => `\`${name}\``).join(", ") || "None");
    const key = cells.join(" | ");
    rows.set(key, [...(rows.get(key) ?? []), `\`${fill}\``]);
  }
  return `### Colours on each fill

\`breacan check\` holds each colour to its ratio on the fills in its row.

| Fill | ${ratios.map((ratio) => `At ${ratio}:1`).join(" | ")} |
| --- | ${ratios.map(() => "---").join(" | ")} |
${[...rows].map(([cells, fills]) => `| ${fills.join(", ")} | ${cells} |`).join("\n")}`;
};

const RULES = `- Do use a role by its name, such as \`surface-default\`, in place of its value.
- Don't hand-type a colour, size, radius or duration the theme defines; \`breacan lint\` flags it.`;

// The foundation's guidance is a section of its own, named for its design system, with its sections below it.
const fromFoundation = ({ name, guidance }: Layer) => [`## From ${languageName(name!)}`, guidance.lead, ...SECTIONS.flatMap((each) => (guidance.sections.has(each) ? [`### ${each}\n\n${guidance.sections.get(each)}`] : []))].filter(Boolean).join("\n\n");

// The theme's brand assets, each by its slot and its file from the project's root; nothing when it has none.
const brand = (assets: AssetEntry[]) => (assets.length ? `## Brand assets

Use these files as they are. Each path is from the project's root.

${assets.map(({ key, path, alt, tile, modes }) => [`- \`${key}\`: \`${path}\``, ...(alt === undefined ? [] : [`stands for "${alt.replace(/\s+/g, " ")}"`]), ...(tile ? ["repeats as a tile"] : []), ...Object.entries(modes ?? {}).map(([mode, file]) => `in the ${mode} mode \`${file}\``)].join("; ")).join("\n")}` : undefined);

const body = (chain: Layer[], colors: Record<string, string>, assets: AssetEntry[]) => {
  const notes = mergeChain(chain.filter((layer) => layer.from !== "foundation"));
  const sections = new Map(notes.sections);
  const join = (...parts: (string | undefined)[]) => parts.filter(Boolean).join("\n\n");
  sections.set("Colour use", join(sections.get("Colour use"), pairs(colors)));
  // The token rules continue the author's list when the section ends with one.
  const dos = sections.get("Do and Don't");
  sections.set("Do and Don't", dos?.split("\n").at(-1)!.startsWith("- ") ? `${dos}\n${RULES}` : join(dos, RULES));
  return `\n${join(notes.lead, ...chain.filter((layer) => layer.from === "foundation").map(fromFoundation), ...SECTIONS.filter((name) => sections.has(name)).map((name) => `## ${name}\n\n${sections.get(name)}`), brand(assets))}\n`;
};

// The DESIGN.md of one resolution, with its header.
const designMdOf = async ({ theme: { name, version, foundation, layers, assets }, options, read }: OutputContext<Options>, tokens: Token[]) => {
  const front = groups(tokens);
  const chain = await guidanceChain({ foundation, layers, writes: options.path, ...(options.notes !== undefined && { own: { file: options.notes } }) }, read);
  const text = body(chain, front.colors, assets);
  const yaml = Bun.YAML.stringify({ name, colors: front.colors, typography: front.typography, rounded: front.rounded, spacing: front.spacing, components: components(front.colors) }, null, 2);
  // The header sits inside the front matter, which a DESIGN.md reader needs on line 1, as a YAML comment.
  return `---\n# Generated by Breacán from ${name}${version ? ` ${version}` : ""}, output design-md: do not edit; change the kit's inputs and rebuild.\n${yaml}\n---\n${text}`;
};

// shortcut: the default mode only, since a DESIGN.md holds one set of colours; the other modes' values are in the theme.
const write = async (context: OutputContext<Options>): Promise<OutputFile[]> =>
  [{ path: context.options.path, content: await designMdOf(context, context.permutations[0]!.tokens) }];

/** The design-md addon: `addons: [designMd]` in breacan.config.ts. A default addon `breacan init` installs. */
export default defineAddon({ name: "@breacan/design-md", parts: [defineOutput({ name: "design-md", title: "DESIGN.md", group: "agents", summary: "A DESIGN.md that tells coding agents how to use the theme.", options, write })] });
