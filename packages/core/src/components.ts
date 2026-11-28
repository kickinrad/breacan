// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan/components`: the component spec, the one description of each component and screen that every platform's
// renderer draws. A component is parts, each part a few properties, and each property names the core role it uses.
// Its tokens are `comp.<component>.<part>.<property>`; a variant is the component `<component>-<variant>`, and a
// state of its own, such as `checked`, prefixes the property: `comp.checkbox.indicator.checked-background`. The
// interaction states (hover, pressed, focus, disabled) are the `state.*` roles and `color.focus`, the same for every
// component, so the spec only names the part they act on. The spec's data is components.json.
import type { TokenTree } from "./addon.ts";
import spec from "./components.json" with { type: "json" };
import { roleAt, type Role } from "./roles.ts";

/** A part property: the role families it may name. `transparent` is the one value that is not a role. */
export const PROPERTIES: Record<string, { type: Role["type"]; prefix: string[] }> = {
  background: { type: "color", prefix: ["color."] },
  color: { type: "color", prefix: ["color."] },
  "border-color": { type: "color", prefix: ["color."] },
  corner: { type: "dimension", prefix: ["corner."] },
  "padding-block": { type: "dimension", prefix: ["space."] },
  "padding-inline": { type: "dimension", prefix: ["space."] },
  gap: { type: "dimension", prefix: ["space."] },
  "min-height": { type: "dimension", prefix: ["size.", "space."] },
  size: { type: "dimension", prefix: ["size.", "space."] },
  type: { type: "typography", prefix: ["type."] },
  elevation: { type: "dimension", prefix: ["elevation."] },
};
export const TRANSPARENT = "transparent";

/** A part's properties: property name to a role path, or `transparent` for a colour. */
export type PartSpec = Record<string, string>;
export type Parts = Record<string, PartSpec>;
/** A node of a screen: a component with its content, or a layout holding more nodes. */
export type ScreenNode = { component: string; variant?: string; children?: ScreenNode[]; [prop: string]: unknown }
  | { stack: ScreenNode[] } | { row: ScreenNode[] } | { grid: ScreenNode[] } | { split: ScreenNode[] } | { center: ScreenNode[] }
  | { list: ScreenNode[] } | { group: string; children: ScreenNode[] };

export interface ComponentSpec {
  /** What the component is for, in one line. */
  job: string;
  /** The Open UI page its part names come from, when Open UI names them. */
  openui?: string;
  /** The part the interaction states act on; a component with none is not interactive. */
  interactive?: string;
  parts: Parts;
  /** Lower-emphasis or status variants, each overriding some of the parts' properties. */
  variants?: Record<string, Parts>;
  /** The component's own states, such as `checked`, each overriding some of the parts' properties. */
  when?: Record<string, Parts>;
  /** The content a gallery shows it with. */
  example: Record<string, unknown>;
}
export interface ScreenSpec {
  job: string;
  layout: ScreenNode;
}
export interface Spec {
  components: Record<string, ComponentSpec>;
  screens: Record<string, ScreenSpec>;
}

/** The interaction states every interactive component has, each a `state.*` role but focus, drawn with `color.focus`. */
export const INTERACTION = ["hover", "pressed", "focus", "disabled"] as const;

/** One component token: its path and the role it names, or `transparent`. */
export interface ComponentToken {
  path: string;
  component: string;
  variant?: string;
  state?: string;
  part: string;
  property: string;
  role: string;
}

/** The spec's errors: an unknown property, a value that is no core role, or a role of the wrong family or type. */
export const problems = (each: Spec): string[] => {
  const found: string[] = [];
  const known = new Set(Object.keys(each.components));
  for (const [name, component] of Object.entries(each.components)) {
    if (component.interactive && !component.parts[component.interactive]) found.push(`${name}: interactive names no part: ${component.interactive}`);
    const overrides = [...Object.entries(component.variants ?? {}), ...Object.entries(component.when ?? {})];
    for (const [over, parts] of overrides)
      for (const part of Object.keys(parts)) if (!component.parts[part]) found.push(`${name} ${over}: no part ${part}`);
    for (const { path, property, role } of tokensOf(name, component)) {
      const rule = PROPERTIES[property];
      if (!rule) { found.push(`${path}: unknown property ${property}`); continue; }
      if (role === TRANSPARENT) { if (rule.type !== "color") found.push(`${path}: transparent is only for colours`); continue; }
      const target = roleAt(role);
      if (!target) found.push(`${path}: ${role} is no core role`);
      else if (target.type !== rule.type || !rule.prefix.some((start) => role.startsWith(start))) found.push(`${path}: ${role} is a ${target.type}, not a ${property}`);
    }
  }
  const walk = (screen: string, node: ScreenNode) => {
    if ("component" in node && !known.has(node.component)) found.push(`screen ${screen}: no component ${node.component}`);
    if ("component" in node && node.variant && !each.components[node.component]?.variants?.[node.variant]) found.push(`screen ${screen}: ${node.component} has no variant ${node.variant}`);
    for (const child of children(node)) walk(screen, child);
  };
  for (const [name, screen] of Object.entries(each.screens)) walk(name, screen.layout);
  return found;
};

/** The nodes a screen node holds. */
export const children = (node: ScreenNode): ScreenNode[] => {
  if ("component" in node) return node.children ?? [];
  if ("group" in node) return node.children;
  return Object.values(node)[0] as ScreenNode[];
};

// A component's tokens: its parts, then each variant's and each state's overrides.
const tokensOf = (component: string, { parts, variants = {}, when = {} }: ComponentSpec): ComponentToken[] => {
  const of = (name: string, each: Parts, extra: { variant?: string; state?: string }) => Object.entries(each).flatMap(([part, props]) =>
    Object.entries(props).map(([property, role]) => ({
      path: `comp.${name}.${part}.${extra.state ? `${extra.state}-` : ""}${property}`, component, ...extra, part, property, role,
    })));
  return [
    ...of(component, parts, {}),
    ...Object.entries(variants).flatMap(([variant, each]) => of(`${component}-${variant}`, each, { variant })),
    ...Object.entries(when).flatMap(([state, each]) => of(component, each, { state })),
  ];
};

/** The spec's component tokens, in spec order. */
export const componentTokens = (each: Spec = SPEC): ComponentToken[] =>
  Object.entries(each.components).flatMap(([name, component]) => tokensOf(name, component));

/** The component tokens as a DTCG 2025.10 tree, each an alias of its role, `transparent` a clear colour. */
export const componentTree = (each: Spec = SPEC): TokenTree => {
  const tree: TokenTree = {};
  for (const { path, property, role } of componentTokens(each)) {
    const segments = path.split(".");
    let node = tree;
    for (const segment of segments.slice(0, -1)) node = (node[segment] ??= {}) as TokenTree;
    node[segments.at(-1)!] = {
      $type: PROPERTIES[property]!.type,
      $value: role === TRANSPARENT ? { colorSpace: "srgb", components: [0, 0, 0], alpha: 0 } : `{${role}}`,
    };
  }
  return tree;
};

/** The spec Breacán ships, checked when loaded. */
export const SPEC = spec as Spec;
const broken = problems(SPEC);
if (broken.length) throw new Error(`components.json:\n${broken.join("\n")}`);
