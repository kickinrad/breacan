// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Tailwind v4 output: the theme's roles in Tailwind's namespaces, in two blocks. A utility reads a variable, so it follows
// whatever the project's stylesheet (the Web output's) sets that variable to, in every mode, nested `[data-theme]`
// pins included. A colour has Tailwind's own name already (`--color-surface-default`), so it keeps it and holds the
// value in `@theme`: a variable that names itself would loop, and the utility reads the very variable the stylesheet
// overrides. Every other role has a Tailwind name of its own and points at the runtime variable in `@theme inline`
// (`--radius-control: var(--corner-control)`), which makes the utility read `var(--corner-control)` itself: a plain
// `@theme` would resolve the pointer once, at the root, and a nested mode would keep the root's radius. A text
// style is written out, since the runtime variable is one shorthand, so it does not change with a mode. Breakpoints
// and shadows stay Tailwind's.
// Tried first: @terrazzo/plugin-tailwind. It needs a template file, three more Terrazzo packages and a resolver
// input, and it writes the css plugin's values (rgb(30.98% 35.69% 57.25%)), not ours; see docs/build.md.
import { defineAddon, defineOutput, type OutputContext, type Token } from "breacan";
import { cssTypography, cssValue, cssVar } from "breacan/css";
import { readWeb } from "breacan/web";

const options = {
  path: { type: "string", description: "The Tailwind theme file, from the project root.", default: "src/styles/tailwind.css" },
} as const;

// Tailwind's name for a font role; a role with no entry keeps its own.
const FONT: Record<string, string> = { body: "sans" };
// Tailwind's text sub-keys, and the typography field each reads.
const TEXT = { "--line-height": "lineHeight", "--letter-spacing": "letterSpacing", "--font-weight": "fontWeight" } as const;

// A variable that holds a value, or one that points at a runtime variable and so goes in the `inline` block.
type Declaration = [name: string, value: string, inline?: true];

// What a token adds to the theme, as Tailwind variable names and values; nothing for a role Tailwind has no namespace for.
const declare = (token: Token): Declaration[] => {
  const [group, ...rest] = token.segments;
  const runtime = cssVar(token);
  const last = rest.at(-1)!;
  // Tailwind's name for the role; it holds the value when it is also the runtime variable's name, else it points there.
  const named = (name: string): Declaration => (`--${name}` === runtime ? [name, cssValue(token)] : [name, `var(${runtime})`, true]);
  const path = rest.join("-");
  if (group === "color" && token.type === "color") return [named(`color-${path}`)];
  if (group === "font" && token.type === "fontFamily") return [named(`font-${FONT[last] ?? last}`)];
  if (group === "corner") return [named(`radius-${path}`)];
  if (group === "space") return [named(`spacing-${path}`)];
  if (group === "type" && token.type === "typography") {
    const style = cssTypography(token.value);
    return [[`text-${path}`, String(style.fontSize)], ...Object.entries(TEXT).map(([sub, field]): Declaration => [`text-${path}${sub}`, String(style[field])])];
  }
  if (token.path.startsWith("motion.easing.")) {
    return [named(`ease-${last}`), ...(last === "standard" ? [["default-transition-timing-function", `var(${runtime})`, true] as Declaration] : [])];
  }
  if (token.path === "motion.duration.short") return [["default-transition-duration", `var(${runtime})`, true]];
  return [];
};

const write = async (context: OutputContext<{ path: string }>) => {
  const { theme: { name }, permutations: [{ tokens }], options } = context;
  // Tailwind's utilities read the runtime variables the Web output's stylesheet sets, so it needs that output.
  const { stylesheet } = await readWeb(context, { by: "tailwind" });
  const lines = tokens.flatMap(declare);
  const block = (head: string, inline: boolean) => [head, ...lines.filter(([, , each]) => !!each === inline).map(([variable, value]) => `  --${variable}: ${value};`), "}"];
  const content = [
    `/* ${name} for Tailwind v4.`,
    ` * Load after @import "tailwindcss" and ${stylesheet.path}, the project's runtime variables. */`,
    ...block("@theme {", false),
    ...block("@theme inline {", true),
    "",
  ].join("\n");
  return [{ path: options.path, content }];
};

/** The tailwind addon: `addons: [tailwind]` in breacan.config.ts. */
export default defineAddon({ name: "@breacan/tailwind", needs: ["web"], parts: [defineOutput({ name: "tailwind", group: "apps", summary: "Tailwind theme variables that follow the theme's roles.", platforms: ["web"], options, write })] });
