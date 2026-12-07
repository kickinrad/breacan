// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Claude Design: the theme as the files of a Claude Design System artifact, written under <path>/project/ (publish that
// folder to the artifact). tokens.json is the type's list-shaped tokens and tokens.css the same values as the page
// compiles them; components/bundle.css is the theme's stylesheet with the web renderer's component CSS; each component
// of the spec is a components/<Name>/preview.html drawn by the web renderer, with its README, and Cover is drawn from
// the accent roles and the corner scale. The artifact's index (project/design-system.json) is the publisher's, not
// written here.
import { defineAddon, defineOutput, roleAt, type OutputContext, type OutputFile, type Token } from "breacan";
import { combos, SPEC } from "breacan/components";
import { cssValue, cssVar } from "breacan/css";
import { componentCss, renderComponent } from "breacan/web";

const options = {
  path: { type: "string", description: "The folder the artifact's files go in, from the project root.", default: "ports/claude-design" },
  notes: { type: "string", description: "A Markdown file of the theme's own rules, which becomes the README, from the project root." },
} as const;

// The card group each spec component sits under in the artifact.
const GROUPS: Record<string, string> = {
  button: "Actions", "icon-button": "Actions", chip: "Actions",
  "text-field": "Inputs", select: "Inputs", checkbox: "Inputs", radio: "Inputs", switch: "Inputs", slider: "Inputs",
  tabs: "Navigation", "list-item": "Navigation",
  card: "Containment", dialog: "Containment", banner: "Feedback", progress: "Feedback",
};
const GENERIC = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[\w-]+|-apple-system|blinkmacsystemfont|sfmono-regular|menlo|consolas)$/i;
const NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;

const pascal = (text: string) => text.split(/[^A-Za-z0-9]+/).filter(Boolean).map((part) => part[0]!.toUpperCase() + part.slice(1)).join("");
const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const name = (token: Token) => cssVar(token).slice(2);
const label = (text: string) => text[0]!.toUpperCase() + text.slice(1);
const entry = (token: Token, usage?: string) => ({ name: name(token), value: cssValue(token), ...(usage && { usage }) });

// The faces from Google Fonts (a face it does not serve simply fails to load), at the weights the type roles use.
const fontLinks = (tokens: Token[]) => {
  const families = tokens.filter((token) => token.type === "fontFamily" && token.path.startsWith("font."))
    .flatMap((token) => [token.value].flat().map((family) => String(family).trim().replace(/^['"]|['"]$/g, "")))
    .filter((family) => family && !GENERIC.test(family));
  const weights = [...new Set(tokens.filter((token) => token.type === "typography").map((token) => Number((token.value as { fontWeight: number }).fontWeight)))].sort((a, b) => a - b);
  return [...new Set(families)].map((family) => `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family).replaceAll("%20", "+")}${weights.length ? `:wght@${weights.join(";")}` : ""}&display=swap`);
};

// The type roles as the page's groups: one style each, keyed to the font role whose stack it uses.
const typeData = (tokens: Token[]) => {
  const faces = tokens.filter((token) => token.type === "fontFamily" && token.path.startsWith("font."));
  const families: Record<string, string> = {};
  const styles = tokens.filter((token) => token.type === "typography" && token.path.startsWith("type.")).map((token) => {
    const value = token.value as Record<string, any>;
    const stack = [value.fontFamily].flat().join(", ");
    const face = faces.find((each) => [each.value].flat().join(", ") === stack);
    const key = face ? face.segments[1]! : token.segments[1]!;
    families[key] = stack;
    return { name: name(token), family: key, fontSize: cssValue({ type: "dimension", value: value.fontSize }), lineHeight: String(value.lineHeight?.value ?? value.lineHeight), fontWeight: Number(value.fontWeight) };
  });
  return { fonts: [], families, groups: [{ name: "Type", family: styles[0]?.family, styles }] };
};

// The cover: the name over the ground, the accent roles as blocks cut by the corner scale, a dot grid at 16px.
const cover = (title: string) => {
  const blocks: [string, number, number, number, number, string][] = [
    ["accent-default", 480, 24, 288, 156, "overlay"], ["accent-3-default", 784, 24, 152, 72, "container"], ["accent-2-default", 784, 108, 152, 72, "container"],
    ["accent-muted", 480, 196, 136, 68, "full"], ["surface-raised", 632, 196, 304, 68, "container"],
  ];
  const dots: string[] = [];
  for (let x = 800; x <= 928; x += 16) for (let y = 212; y <= 248; y += 16) dots.push(`<circle class="dot" cx="${x}" cy="${y}" r="2"/>`);
  return [
    `<div style="position:relative;width:960px;height:288px;background:var(--color-surface-default);overflow:hidden">`,
    `<svg width="960" height="288" viewBox="0 0 960 288" style="position:absolute;inset:0" aria-hidden="true">`,
    "<!-- blocks: accent 288x156, accent-3 and accent-2 152x72, accent-muted 136x68, surface-raised 304x68",
    "     arrangement: one slab with two satellites over a strip of two, right of x = 480",
    "     pattern: a dot grid at 16px",
    "     radii: corner.overlay, corner.container and full -->",
    `<style>${blocks.map(([role]) => `.${role}{fill:var(--color-${role})}`).join("")}.dot{fill:var(--color-text-muted)}</style>`,
    ...blocks.map(([role, x, y, w, h, corner]) => `<rect class="${role}" x="${x}" y="${y}" width="${w}" height="${h}" style="rx:${corner === "full" ? `${h / 2}px` : `var(--corner-${corner})`}"/>`),
    ...dots,
    "</svg>",
    `<div style="position:absolute;left:40px;bottom:36px;max-width:420px;font:var(--type-display);color:var(--color-text-default)">${esc(title)}</div>`,
    "</div>",
  ].join("\n");
};

// The component with each combination of its axes beside it, and a dialog on its backdrop.
const specimen = (component: string) => {
  const spec = SPEC.components[component]!;
  const draw = (html: string) => (component === "dialog" ? `<div class="bc-dialog__backdrop">${html}</div>` : html);
  return combos(spec).map((combo) => draw(renderComponent(component, { ...spec.example, ...combo }))).join("\n");
};

const card = (group: string | undefined, height: number) => `<!-- @dsCard${group ? ` group="${group}"` : ""} height=${height} -->`;
const platform = (row: { name?: string; cite?: string; status: string }, who: string) => `- ${who}: [${row.name ?? "component list"}](${row.cite}) (${row.status})`;

// The page shows a theme per mode: each colour's value by mode where the modes differ, and the default mode for every
// other family.
const write = async ({ theme, permutations, options, read, output }: OutputContext<{ path: string; notes?: string }>): Promise<OutputFile[]> => {
  const title = theme.name;
  const [{ tokens, components }] = permutations;
  const modes = permutations.map((each) => ({ name: each.mode.name, media: each.mode.media, components: each.components }));
  if (!/^[A-Za-z0-9]/.test(title)) throw new Error(`claude-design: the theme name "${title}" must start with a letter or digit`);
  const missing = Object.keys(SPEC.components).filter((each) => !GROUPS[each]);
  if (missing.length) throw new Error(`claude-design: no card group for the components ${missing.join(", ")}`);
  const dir = `${options.path}/project`;
  const header = `Generated by Breacán from ${title}${theme.version ? ` ${theme.version}` : ""}, output claude-design: do not edit; change the kit's inputs and rebuild.`;
  // The page shows an HTML comment in markdown as text; a link reference is markdown's own comment.
  const markdown = (content: string) => `[//]: # (${header})\n\n${content}`;
  const namespace = pascal(title).replace(/^\d+/, "");
  const notes = options.notes === undefined ? undefined : (await read(options.notes)).replace(/^# .*\n+/, "").trim();

  // A colour's value as a string where the modes agree, else by mode name.
  const byMode = (token: Token) => {
    const values = permutations.map(({ mode, tokens: each }) => [mode.name, cssValue(each.find((other) => other.path === token.path) ?? token)] as const);
    return values.every(([, value]) => value === values[0]![1]) ? values[0]![1] : Object.fromEntries(values);
  };
  const colors = tokens.filter((token) => token.type === "color" && NAME.test(name(token)));
  const family = (test: (token: Token) => boolean) => tokens.filter((token) => test(token) && NAME.test(name(token))).map((token) => entry(token, roleAt(token.path)?.job));
  const data = {
    name: title, version: 1,
    color: { themes: permutations.map(({ mode }) => ({ id: mode.name, name: label(mode.name) })), tokens: colors.map((token) => ({ ...entry(token, roleAt(token.path)?.job), value: byMode(token) })) },
    type: typeData(tokens),
    spacing: { tokens: family((token) => token.path.startsWith("space.")) },
    radius: { tokens: family((token) => token.path.startsWith("corner.")) },
    opacity: { tokens: family((token) => token.path.startsWith("state.")) },
  };
  const declare = (pairs: { name: string; value: string }[]) => pairs.map((pair) => `  --${pair.name}: ${pair.value};`).join("\n");
  const css = [
    `/* ${title} — generated from tokens.json */`,
    `/* ${header} */`,
    `:root, [data-theme="${permutations[0]!.mode.name}"] {\n${declare(data.color.tokens.map(({ name, value }) => ({ name, value: typeof value === "string" ? value : value[permutations[0]!.mode.name]! })))}\n}`,
    ...permutations.slice(1).map(({ mode }) => `[data-theme="${mode.name}"] {\n${declare(data.color.tokens.filter(({ value }) => typeof value !== "string").map(({ name, value }) => ({ name, value: (value as Record<string, string>)[mode.name]! })))}\n}`),
    `:root {\n${declare([...data.spacing.tokens, ...data.radius.tokens, ...data.opacity.tokens, ...Object.entries(data.type.families).map(([key, stack]) => ({ name: `font-${key}`, value: stack }))])}\n}`,
    ...data.type.groups.flatMap((group) => group.styles.map((style) => `.${style.name} { font-family: var(--font-${style.family}); font-size: ${style.fontSize}; line-height: ${style.lineHeight}; font-weight: ${style.fontWeight}; }`)),
    "",
  ].join("\n");

  // The faces, then the theme's variables, then the component rules over them.
  // The css output's stylesheet is its first file; the font files after it are not read.
  const [stylesheet] = await output("css");
  if (typeof stylesheet!.content !== "string") throw new Error(`the css output writes ${stylesheet!.path} as bytes, and claude-design reads its stylesheet as text`);
  const variables = stylesheet!.content.trim();
  const bundle = [...fontLinks(tokens).map((href) => `@import url("${href}");`), variables, componentCss(components, SPEC, modes).trim(), ""].join("\n");

  const preview = (group: string | undefined, height: number, inner: string) => `${card(group, height)}\n<!-- ${header} -->\n${inner}\n`;
  return [
    { path: `${dir}/README.md`, content: markdown(notes ?? `${label(title)} as a Claude Design System: its tokens, components and cover.\n`) },
    { path: `${dir}/components/bundle.js`, content: `window.${namespace} = {};\n` },
    { path: `${dir}/tokens.json`, content: `${JSON.stringify(data, null, 1)}\n` },
    { path: `${dir}/tokens.css`, content: css },
    { path: `${dir}/components/bundle.css`, content: bundle },
    { path: `${dir}/components/Cover/preview.html`, content: preview(undefined, 288, cover(title)) },
    ...Object.entries(SPEC.components).flatMap(([component, spec]) => {
      const dirName = `${dir}/components/${pascal(component)}`;
      return [
        { path: `${dirName}/preview.html`, content: preview(GROUPS[component], 240, `<main style="display:flex;flex-wrap:wrap;gap:var(--space-md);padding:var(--space-md);align-items:start">\n${specimen(component)}\n</main>`) },
        { path: `${dirName}/README.md`, content: markdown(`# ${label(component.replace(/-/g, " "))}\n\n${spec.job}\n\nDrawn by the web renderer on the theme's roles.\n\n${platform(spec.platforms.material, "Material 3")}\n${platform(spec.platforms.apple, "Apple HIG")}\n`) },
      ];
    }),
  ];
};

/** The claude-design addon: `addons: [claudeDesign]` in breacan.config.ts. */
export default defineAddon({ name: "@breacan/claude-design", parts: [defineOutput({ name: "claude-design", title: "Claude Design", group: "agents", summary: "A design system that Claude Design reads.", platforms: ["web"], options, write })] });
