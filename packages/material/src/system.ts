// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What the material base adds as a design system (docs/addons.md, "Design systems"): its renderer, which draws the
// component spec as Material 3 for studio (render.ts), and the files a platform that follows Material gets. Web's
// components.css (`webLayer`) and md-sys.css (`webFiles`) go in the Web output's folder, and md-sys.tokens.json with
// its mode files (`dtcgFiles`) in the DTCG output's. The material addon writes no file of its own. The core calls a
// layer hook only for a platform whose system's chain holds this base, so each hook draws that platform's family as
// its blend gives it.
import type { BlendSwitches, OutputFile, Permutation, RenderedPage, SystemContext } from "breacan";
import { cssValue, cssVar, modeStylesheet, stylesheet, withTracking } from "breacan/css";
import { iconSet } from "breacan/web";
import { anatomyTable, componentCss, page } from "./render.ts";
import { harmonize, harmonizedPaths } from "./harmonize.ts";
import { sysModesOf, sysTokens } from "./sys.ts";

type Context = SystemContext<unknown>;

// The options the material addon no longer takes, each with the line to write instead.
const BLEND = `set Web's blend instead, under platforms in breacan.config.ts: platforms: { web: { follows: "material", blend: "branded" } }, or platforms: { web: "branded" } on a Material foundation (docs/blend.md)`;
// The option as the config gives it: a string quoted, any other value by its key alone, so the line holds for any value.
const quoted = (given: Record<string, unknown>, key: string) => (typeof given[key] === "string" ? `${key}: ${JSON.stringify(given[key])}` : key);
export const REMOVED = {
  sysPath: (given: Record<string, unknown>) => `remove ${quoted(given, "sysPath")} from the "@breacan/material" options: the Web output writes md-sys.css in its folder (options.web.path), and the DTCG output writes md-sys.tokens.json in its own (options.dtcg.path)`,
  webPath: (given: Record<string, unknown>) => `remove ${quoted(given, "webPath")} from the "@breacan/material" options: the Web output writes Material's components.css in its folder (options.web.path)`,
  sysLook: BLEND,
  webLook: BLEND,
};

const fail = (message: string): never => { throw new Error(`material: ${message}`); };
// The family the hook draws: Material's, or that of a system that extends Material and inherits these hooks (`context.system`).
const ownFamily = ({ systems, system }: Context) => systems[system] ?? fail(`the ${system} system's resolution is missing from its context`);

// The platform's blend where it follows the system drawn, else that system's own family with every part the theme's:
// studio may ask the renderer to draw a platform that follows another system.
const NONE: BlendSwitches = { colour: false, type: false, shape: false, spacing: false, motion: false, elevation: false, icons: false };
const blendOf = (context: Context): { parts: BlendSwitches; permutations: Permutation[] } => {
  const own = context.platforms[context.platform];
  return own?.follows === context.system ? own : { parts: NONE, permutations: ownFamily(context).permutations };
};

// A layer hook's platform as its blend gives it: the core asks only for a platform whose system's chain holds this base.
const layerBlend = (context: Context): { parts: BlendSwitches; permutations: Permutation[] } =>
  context.platforms[context.platform] ?? fail(`the core asked for a layer of ${context.platform}, which is not on`);

// The family in a blend. Where the blend takes Material's colour, Material's status colours are harmonized to the
// theme's primary, as Material does on Android, wherever the theme's contrast rules still hold.
const harmonized = (context: Context, { parts, permutations }: { parts: BlendSwitches; permutations: Permutation[] }): Permutation[] =>
  parts.colour ? harmonize(permutations, ownFamily(context).permutations, context.theme, context.warn) : permutations;

const componentModes = (permutations: Permutation[]) => permutations.map((each) => ({ name: each.mode.name, media: each.mode.media, components: each.components }));

// md-sys.css for a platform in a blend: every md.sys name on :root, and each name that differs between modes in each
// other mode's blocks, then, where the blend takes Material's colour, the role variables harmonizing may move: every
// status role, and each token harmonizing changed. The Web output writes md-sys.css whether or not it writes components.css, and it loads after the Web
// stylesheet, so its harmonized values win there and components: false changes no colour. It sets no color-scheme,
// since it sits beside the stylesheet that does.
const mdSysCss = (context: Context, blend: { parts: BlendSwitches; permutations: Permutation[] }): string => {
  const permutations = harmonized(context, blend);
  // Only where the blend takes Material's colour is anything harmonized; elsewhere the stylesheet's values stand.
  const moved = blend.parts.colour ? harmonizedPaths(blend.permutations, permutations) : new Set<string>();
  const { modes } = sysModesOf(permutations);
  return modeStylesheet(modes.map(({ mode, entries }, at) => {
    const roles = withTracking(permutations[at]!.tokens.filter((token) => moved.has(token.path))).map((token) => [cssVar(token), cssValue(token)] as const);
    return { mode, declarations: new Map([...entries.map(({ path, css }) => [`--${path.replaceAll(".", "-")}`, css] as const), ...roles]) };
  }), { colorScheme: false });
};

// The shadow colour the Material layer draws in, by mode, which a theme on another base lacks: components.css carries it.
const SHADOW = "md.sys.color.shadow";
const shadowVariables = (permutations: Permutation[]) => stylesheet(permutations.map((each) => {
  const tokens = each.tokens.filter((token) => token.path === SHADOW);
  if (!tokens.length) fail(`the mode ${each.mode.name} has no ${SHADOW} for the elevation shadows`);
  return { ...each, tokens };
}));

// Material's components.css for a platform in a blend: the shadow colour, the web renderer's token rules, Material 3's
// anatomy over them, and the springs where the blend takes Material's motion.
const componentsCss = (context: Context, blend: { parts: BlendSwitches; permutations: Permutation[] }): string => {
  const permutations = harmonized(context, blend);
  return `${shadowVariables(permutations)}${componentCss(permutations[0]!.components, componentModes(permutations), blend.parts.motion)}`;
};

/** The page studio frames, never written to disk. It inlines the role variables, md-sys.css and the platform's
 * components.css, byte for byte what the Web output writes where it follows Material, and draws its icons in its
 * icon set (Material Symbols, unless the theme sets another), whose face studio loads. */
export const render = (context: Context): RenderedPage => {
  const blend = blendOf(context);
  const permutations = harmonized(context, blend);
  const variables = `${stylesheet(permutations)}${mdSysCss(context, blend)}`;
  return { html: page({ name: context.theme.name, variables, components: permutations[0]!.components, modes: componentModes(permutations), icons: iconSet(permutations[0]!.tokens), sheet: componentsCss(context, blend) }), anatomy: anatomyTable() };
};

/** Web's components.css where Web follows Material. */
export const webLayer = (context: Context): string => componentsCss(context, layerBlend(context));

/** md-sys.css, the `--md-sys-*` custom properties Material's web components read, and the role variables harmonizing
 * moves, loaded after the Web stylesheet. */
export const webFiles = (context: Context): OutputFile[] => [{ path: "md-sys.css", content: mdSysCss(context, layerBlend(context)) }];

/** md-sys.tokens.json, the md.sys names as DTCG tokens, and for each other mode a file of the names whose values
 * differ, as the DTCG output writes its modes. */
export const dtcgFiles = (context: Context): OutputFile[] => {
  const byMode = sysModesOf(harmonized(context, layerBlend(context)));
  const { name, version } = context.theme;
  const described = (mode?: string) => `Generated by Breacán from ${name}${version === undefined ? "" : ` ${version}`}, output dtcg, Material's md.sys names${mode ? ` that differ in the mode ${mode}` : ""}: do not edit; change the kit's inputs and rebuild.`;
  const [first, ...rest] = byMode.modes;
  return [
    { path: "md-sys.tokens.json", content: sysTokens(first!.entries, described()) },
    ...(byMode.varying.size ? rest : []).map(({ mode, entries }) => ({
      path: `md-sys.${mode.name}.tokens.json`,
      content: sysTokens(entries.filter((entry) => byMode.varying.has(entry.path)), described(mode.name)),
    })),
  ];
};
