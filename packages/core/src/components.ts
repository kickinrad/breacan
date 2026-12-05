// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan/components`: the component spec, the one description of each component and screen that every platform's
// renderer draws. Its data is components.json.
//
// A component has props (its content, its variant axes and the props that turn a state on), parts, and properties
// on each part that name a core role, `transparent`, or a px length. Its tokens are
// `comp.<component>.<axis value>….<part>.<state>….<property>`: each axis value that is not the axis's default, in
// the order the props declare the axes, then the part, then the states in STATES order, then the property. So
// `comp.button.root.color` is the default button, `comp.button.outlined.danger.root.color` a variant, and
// `comp.switch.thumb.selected.size` a state; a new axis adds paths and renames none. Every name is unique across
// components, axis values, parts, states and properties, so a path reads one way.
//
// The tokens are a full matrix: every part's every property for every combination of axis values. A combination's
// token that no variant sets aliases the token of the combination that does, and finally the default combination
// (each axis's first value), so a kit that changes the default moves every variant that does not set its own.
import type { Problem, Token, TokenTree } from "./addon.ts";
import { contrast } from "./color.mjs";
import spec from "./components.json" with { type: "json" };
import { roleAt, type Role } from "./roles.ts";

/** Each part property: its DTCG type, the role families it may name, and whether a px length may stand for a role. */
export const PROPERTIES: Record<string, { type: Role["type"]; roles: string[]; length?: boolean }> = {
  background: { type: "color", roles: ["color."] },
  color: { type: "color", roles: ["color."] },
  "border-color": { type: "color", roles: ["color."] },
  "border-width": { type: "dimension", roles: [], length: true },
  corner: { type: "dimension", roles: ["corner."], length: true },
  "padding-block": { type: "dimension", roles: ["space."] },
  "padding-inline": { type: "dimension", roles: ["space."] },
  gap: { type: "dimension", roles: ["space."] },
  /** The visual width. */
  width: { type: "dimension", roles: ["size.", "space."], length: true },
  /** The visual height. */
  height: { type: "dimension", roles: ["size.", "space."], length: true },
  /** The visual width and height of a square or round part. */
  size: { type: "dimension", roles: ["size.", "space."], length: true },
  /** The smallest hit area, whatever the visual size. */
  target: { type: "dimension", roles: ["size."], length: true },
  "icon-size": { type: "dimension", roles: ["size.", "space."], length: true },
  type: { type: "typography", roles: ["type."] },
  elevation: { type: "dimension", roles: ["elevation."] },
};
export const TRANSPARENT = "transparent";
const LENGTH = /^(\d*\.?\d+)px$/;

/** The states, in the order they appear in a path. Each interactive component has the last four. */
export const STATES = ["selected", "invalid", "hover", "pressed", "focus", "disabled"] as const;
/** The states every interactive component has, drawn the same for each from the `state.*` roles and `color.focus`. */
export const INTERACTION = ["hover", "pressed", "focus", "disabled"] as const;
/** The roles a dialog action plays; each platform's renderer picks the emphasis for each. */
export const ACTION_ROLES = ["cancel", "confirm", "destructive"] as const;
/** The platforms the spec maps, and how each draws a component, in the mapping tables' fill order. */
export const PLATFORMS = ["material", "apple"] as const;
export const COVERAGE = ["published", "derived", "kept", "none"] as const;

/** A part's properties, and `in`, the part it sits inside (the root when unset). */
export type PartSpec = Record<string, string>;
export type Parts = Record<string, PartSpec>;
export interface PropSpec {
  type: "string" | "number" | "boolean" | "enum" | "list" | "actions" | "nodes";
  /** An enum's values; an axis's first value is its default. */
  values?: string[];
  required?: boolean;
  /** A variant axis: its value is a path segment. */
  axis?: boolean;
  /** The state a boolean turns on. */
  state?: (typeof STATES)[number];
}
/** How a platform draws the component: its own (`published`), built from its pieces (`derived`), the spec's own
 * design drawn in its toolkit (`kept`), or not at all (`none`). Every row cites the platform's page: its component,
 * or its component list for one it lacks. */
export interface PlatformRow {
  status: (typeof COVERAGE)[number];
  name?: string;
  cite?: string;
  note?: string;
}
export interface ComponentSpec {
  job: string;
  /** The Open UI page its part names come from, when Open UI names them. */
  openui?: string;
  /** The part the interaction states act on; a component with none is not interactive. */
  interactive?: string;
  props: Record<string, PropSpec>;
  parts: Parts;
  /** Overrides for combinations of axis values; the more axes a `when` names, the later it applies. */
  variants?: { when: Record<string, string>; parts: Parts }[];
  /** Overrides by state, keyed by one state or several joined with `.` in STATES order. */
  states?: Record<string, Parts>;
  /** The content a gallery shows it with. */
  example: Record<string, unknown>;
  platforms: Record<(typeof PLATFORMS)[number], PlatformRow>;
}
/** A node of a screen: a component with its props, or a layout holding more nodes. */
export type ScreenNode = ({ component: string; children?: ScreenNode[] } & Record<string, unknown>)
  | { stack: ScreenNode[] } | { row: ScreenNode[] } | { grid: ScreenNode[] } | { split: ScreenNode[] } | { center: ScreenNode[] }
  | { list: ScreenNode[] } | { "radio-group": string; value?: string; children: ScreenNode[] };
export interface ScreenSpec {
  job: string;
  layout: ScreenNode;
  /** A node drawn over the layout behind a scrim, such as a dialog. */
  overlay?: ScreenNode;
}
export interface Spec {
  components: Record<string, ComponentSpec>;
  screens: Record<string, ScreenSpec>;
}

/** One component token. `value` is the spec's: a role path, `transparent` or a px length; `alias` is the
 * component token it follows instead, when the spec sets none for it. */
export interface ComponentToken {
  path: string;
  component: string;
  /** The axis values, by axis. */
  combo: Record<string, string>;
  part: string;
  states: string[];
  property: string;
  value?: string;
  alias?: string;
}

/** A component's variant axes, in path order, each with its values, the default first. */
export const axes = (component: ComponentSpec) =>
  Object.entries(component.props).filter(([, prop]) => prop.axis).map(([name, prop]) => ({ name, values: prop.values ?? [] }));

/**
 * The marks on an instance's root element that the renderer contract asks for: `data-component`, `data-variant` (each
 * axis as `axis=value`, in axis order, the default included) and `data-state` (the states it shows, in `STATES` order).
 * `content` is the instance's props, and `show` the state a gallery case shows; `states` replaces the states read from
 * them, for a component whose state one part carries, such as tabs.
 */
export const instanceMarks = (name: string, content: Record<string, unknown>, states?: string[]): string => {
  const component = SPEC.components[name];
  if (!component) throw new Error(`components: no component ${name}`);
  const variant = axes(component).map((axis) => `${axis.name}=${(content[axis.name] as string | undefined) ?? axis.values[0]}`).join(" ");
  const shown = states ?? STATES.filter((state) => content.show === state || Object.entries(component.props).some(([prop, spec]) => spec.state === state && content[prop]));
  return ` data-component="${name}" data-variant="${variant}" data-state="${shown.join(" ")}"`;
};

/** A tab's own (the tabs' state is a tab's, not the instance's) `data-state`: selected when it is the current tab, and the gallery's shown state on the marked tab. */
export const tabStates = (current: boolean, marked: boolean, content: Record<string, unknown>) =>
  STATES.filter((state) => (state === "selected" && current) || (marked && (content.show === state || (state === "disabled" && content.disabled)))).join(" ");

/** Every combination of a component's axis values, the default first. */
export const combos = (component: ComponentSpec): Record<string, string>[] =>
  axes(component).reduce<Record<string, string>[]>((all, { name, values }) => all.flatMap((combo) => values.map((value) => ({ ...combo, [name]: value }))), [{}]);

const isDefault = (component: ComponentSpec, combo: Record<string, string>) => axes(component).every(({ name, values }) => combo[name] === values[0]);
const filled = (component: ComponentSpec, when: Record<string, string>) => Object.fromEntries(axes(component).map(({ name, values }) => [name, when[name] ?? values[0]!]));
/** The non-default axis values of a combination, in axis order: its path segments and its classes. */
export const marks = (component: ComponentSpec, combo: Record<string, string>): string[] =>
  axes(component).filter(({ name, values }) => combo[name] !== values[0]).map(({ name }) => combo[name]!);

/** One gallery case: its `label` (`data-case`), the `state` it shows ("default" for none), and, for a combination of the axes, its `combo`. */
export interface Case { label: string; state: string; combo?: Record<string, string> }

/**
 * A component's gallery cases, the one list every renderer and studio's Library read: the default, each other
 * combination of its axes labelled by its non-default values, then its own states and the interaction states.
 */
export const casesOf = (component: ComponentSpec): Case[] => [
  { label: "default", state: "default" },
  ...combos(component).slice(1).map((combo) => ({ label: marks(component, combo).join(" "), state: "default", combo })),
  ...[...Object.keys(component.states ?? {}), ...(component.interactive ? INTERACTION : [])].map((state) => ({ label: state, state })),
];

const pathOf = (name: string, component: ComponentSpec, combo: Record<string, string>, part: string, states: string[], property: string) =>
  ["comp", name, ...marks(component, combo), part, ...states, property].join(".");
const props = (part: PartSpec) => Object.entries(part).filter(([key]) => key !== "in");

// A component's tokens: each combination's parts, then each state's overrides.
// A component's variants in the order they apply: fewer axes first, then spec order.
const ordered = (component: ComponentSpec) => (component.variants ?? []).map((variant, order) => ({ ...variant, order }))
  .sort((a, b) => Object.keys(a.when).length - Object.keys(b.when).length || a.order - b.order);

const tokensOf = (name: string, component: ComponentSpec): ComponentToken[] => {
  const variants = ordered(component);
  const base = filled(component, {});
  const found: ComponentToken[] = [];
  for (const combo of combos(component)) {
    for (const [part, spec] of Object.entries(component.parts)) {
      for (const [property, value] of props(spec)) {
        const path = pathOf(name, component, combo, part, [], property);
        const setter = variants.filter(({ when }) => Object.entries(when).every(([axis, each]) => combo[axis] === each)).findLast((variant) => variant.parts[part]?.[property] !== undefined);
        const from = setter ? filled(component, setter.when) : base;
        const own = Object.entries(from).every(([axis, each]) => combo[axis] === each);
        found.push({ path, component: name, combo, part, states: [], property, ...(own
          ? { value: setter ? setter.parts[part]![property]! : value }
          : { alias: pathOf(name, component, from, part, [], property) }) });
      }
    }
    for (const [key, parts] of Object.entries(component.states ?? {})) {
      const states = key.split(".");
      for (const [part, spec] of Object.entries(parts)) {
        for (const [property, value] of props(spec)) {
          const path = pathOf(name, component, combo, part, states, property);
          found.push({ path, component: name, combo, part, states, property, ...(isDefault(component, combo)
            ? { value }
            : { alias: pathOf(name, component, base, part, states, property) }) });
        }
      }
    }
  }
  return found;
};

const checkValue = (at: string, property: string, value: string, found: string[]) => {
  const rule = PROPERTIES[property];
  if (!rule) return found.push(`${at}: unknown property ${property}`);
  if (value === TRANSPARENT) return rule.type === "color" || found.push(`${at}: transparent is only for colours`);
  if (LENGTH.test(value)) return rule.length || found.push(`${at}: ${property} takes a role, not a length`);
  const role = roleAt(value);
  if (!role) return found.push(`${at}: ${value} is no core role`);
  if (role.type !== rule.type || !rule.roles.some((start) => value.startsWith(start))) found.push(`${at}: ${value} is a ${role.type}, not a ${property}`);
};

// A node's props against its component's: known, of the right type, the required ones given.
const checkNode = (spec: Spec, at: string, node: ScreenNode, found: string[]) => {
  if ("component" in node) {
    const component = spec.components[node.component];
    if (!component) return found.push(`${at}: no component ${node.component}`);
    checkProps(`${at} ${node.component}`, component, node, found);
    for (const child of (node.children as ScreenNode[] | undefined) ?? []) checkNode(spec, at, child, found);
    return;
  }
  if ("radio-group" in node) {
    const values = node.children.map((child) => ("component" in child && child.component === "radio" ? child.value : undefined));
    if (values.some((value) => typeof value !== "string")) found.push(`${at} radio-group ${node["radio-group"]}: each child is a radio with a value`);
    if (node.value !== undefined && !values.includes(node.value)) found.push(`${at} radio-group ${node["radio-group"]}: no radio has the value ${node.value}`);
  }
  for (const child of children(node)) checkNode(spec, at, child, found);
};
const checkProps = (at: string, component: ComponentSpec, given: Record<string, unknown>, found: string[]) => {
  for (const [key, value] of Object.entries(given)) {
    if (key === "component") continue;
    const prop = component.props[key];
    if (!prop) { found.push(`${at}: unknown prop ${key} (props: ${Object.keys(component.props).join(", ")})`); continue; }
    const ok = {
      string: typeof value === "string",
      number: typeof value === "number",
      boolean: typeof value === "boolean",
      enum: typeof value === "string" && (prop.values ?? []).includes(value),
      list: Array.isArray(value) && value.every((each) => typeof each === "string"),
      actions: Array.isArray(value) && value.every((each) => typeof each?.label === "string" && (ACTION_ROLES as readonly string[]).includes(each?.role)),
      nodes: Array.isArray(value),
    }[prop.type];
    if (!ok) found.push(`${at}: ${key} must be ${prop.type === "enum" ? `one of ${prop.values!.join(", ")}` : `a ${prop.type}`}`);
  }
  for (const [key, prop] of Object.entries(component.props)) if (prop.required && given[key] === undefined) found.push(`${at}: ${key} is required`);
  // A value chosen from the node's own list must be on it.
  const list = Object.entries(component.props).filter(([, prop]) => prop.type === "list").map(([key]) => given[key]).find(Array.isArray) as string[] | undefined;
  if (list && given.value !== undefined && !list.includes(given.value as string)) found.push(`${at}: value ${JSON.stringify(given.value)} is not one of ${list.join(", ")}`);
};

/** The spec's errors: a name used for two kinds of thing, an unknown prop, part, property, state or role, a role of
 * the wrong family, an override of a property the part does not set, a missing platform row, or a screen node
 * that does not fit its component's props. */
export const problems = (each: Spec): string[] => {
  const found: string[] = [];
  const kinds = new Map<string, string>();
  const claim = (name: string, kind: string) => {
    const had = kinds.get(name);
    if (had && had !== kind) found.push(`the name ${name} is both a ${had} and a ${kind}`);
    kinds.set(name, had ?? kind);
  };
  for (const state of STATES) claim(state, "state");
  for (const property of Object.keys(PROPERTIES)) claim(property, "property");
  for (const [name, component] of Object.entries(each.components)) {
    claim(name, "component");
    const values = axes(component).flatMap((axis) => axis.values);
    for (const value of values) claim(value, "axis value");
    for (const value of new Set(values.filter((each, index) => values.indexOf(each) !== index))) found.push(`${name}: the axis value ${value} is on two axes`);
    for (const part of Object.keys(component.parts)) claim(part, "part");
    for (const [key, prop] of Object.entries(component.props)) {
      if (prop.axis && (prop.type !== "enum" || !prop.values?.length)) found.push(`${name}: the axis ${key} must be an enum with values`);
      if (prop.state && (prop.type !== "boolean" || !STATES.includes(prop.state))) found.push(`${name}: ${key} turns on a state, so it must be a boolean naming one of ${STATES.join(", ")}`);
    }
    if (component.interactive && !component.parts[component.interactive]) found.push(`${name}: interactive names no part: ${component.interactive}`);
    for (const [part, spec] of Object.entries(component.parts)) {
      if (spec.in !== undefined && (spec.in === part || !component.parts[spec.in])) found.push(`${name}.${part}: in names no other part: ${spec.in}`);
      for (const [property, value] of props(spec)) checkValue(`${name}.${part}`, property, value, found);
    }
    const overrides = (at: string, parts: Parts) => {
      for (const [part, spec] of Object.entries(parts)) {
        if (!component.parts[part]) { found.push(`${at}: no part ${part}`); continue; }
        for (const [property, value] of props(spec)) {
          if (component.parts[part]![property] === undefined) found.push(`${at}: ${part}.${property} is not one the part sets`);
          checkValue(`${at} ${part}`, property, value, found);
        }
      }
    };
    const axisNames = axes(component);
    for (const { when, parts } of component.variants ?? []) {
      const at = `${name} ${Object.values(when).join(".")}`;
      for (const [axis, value] of Object.entries(when)) if (!axisNames.find((each) => each.name === axis)?.values.includes(value)) found.push(`${at}: ${axis} has no value ${value}`);
      overrides(at, parts);
    }
    for (const [key, parts] of Object.entries(component.states ?? {})) {
      const states = key.split(".");
      const order = states.map((state) => STATES.indexOf(state as (typeof STATES)[number]));
      if (order.some((at) => at < 0) || order.some((at, index) => index > 0 && at <= order[index - 1]!)) found.push(`${name} ${key}: states are ${STATES.join(", ")}, in that order`);
      overrides(`${name} ${key}`, parts);
    }
    for (const platform of PLATFORMS) {
      const row = component.platforms?.[platform];
      if (!row || !COVERAGE.includes(row.status)) { found.push(`${name}: platforms.${platform} needs a status (${COVERAGE.join(", ")})`); continue; }
      if (!row.cite?.startsWith("https://")) found.push(`${name}: platforms.${platform} cites the platform's page`);
      if (["derived", "kept", "none"].includes(row.status) && !row.note) found.push(`${name}: platforms.${platform} is ${row.status}, so a note says why`);
    }
    checkProps(`${name} example`, component, component.example, found);
  }
  for (const [name, screen] of Object.entries(each.screens)) {
    checkNode(each, `screen ${name}`, screen.layout, found);
    if (screen.overlay) checkNode(each, `screen ${name} overlay`, screen.overlay, found);
  }
  return found;
};

/** A component's props against the ones it declares: each problem, none when they fit. */
export const propProblems = (name: string, given: Record<string, unknown>, each: Spec = SPEC): string[] => {
  const component = each.components[name];
  if (!component) return [`no component ${name}`];
  const found: string[] = [];
  checkProps(name, component, given, found);
  return found;
};

/** The nodes a screen node holds. */
export const children = (node: ScreenNode): ScreenNode[] => {
  if ("component" in node) return (node.children as ScreenNode[] | undefined) ?? [];
  if ("radio-group" in node) return node.children;
  return Object.values(node)[0] as ScreenNode[];
};

/** The spec's component tokens, in spec order. */
export const componentTokens = (each: Spec = SPEC): ComponentToken[] =>
  Object.entries(each.components).flatMap(([name, component]) => tokensOf(name, component));

/** The component tokens as a DTCG 2025.10 tree: each an alias of its role or of another component token, a px
 * length, or a clear colour. It joins the theme's resolution as the set `comp`. */
export const componentTree = (each: Spec = SPEC): TokenTree => {
  const tree: TokenTree = {};
  for (const { path, property, value, alias } of componentTokens(each)) {
    const segments = path.split(".");
    let node = tree;
    for (const segment of segments.slice(0, -1)) node = (node[segment] ??= {}) as TokenTree;
    const length = value?.match(LENGTH);
    node[segments.at(-1)!] = {
      $type: PROPERTIES[property]!.type,
      $value: alias ? `{${alias}}`
        : value === TRANSPARENT ? { colorSpace: "srgb", components: [0, 0, 0], alpha: 0 }
        : length ? { value: Number(length[1]), unit: "px" }
        : `{${value}}`,
    };
  }
  return tree;
};

/** A colour a part draws, as a role and as the component token that carries it, and the colour under it. */
export interface Pair {
  at: string;
  color: { role: string; path: string };
  /** The part's background token, or none when the page's surface is under it. */
  background: { role: string; path?: string };
  /** Text or an icon; otherwise a border. */
  text: boolean;
}

/** Every colour pair the spec draws, in every combination and state. A part draws text or an icon when it sets a
 * colour, a type or an icon size: the nearest colour up its `in` chain, on the nearest background under it. Its
 * border sits on the nearest background around it. The page's `color.surface.default` is under everything. A
 * border whose role has no contrast data, such as a divider, is no pair. */
export const drawnPairs = (each: Spec = SPEC): Pair[] => Object.entries(each.components).flatMap(([name, component]) =>
  combos(component).flatMap((combo) => ["", ...Object.keys(component.states ?? {})].flatMap((state) => {
    const states = state ? state.split(".") : [];
    const parts: Parts = structuredClone(component.parts);
    const merge = (over: Parts) => { for (const [part, props] of Object.entries(over)) Object.assign(parts[part]!, props); };
    for (const variant of ordered(component)) if (Object.entries(variant.when).every(([axis, value]) => combo[axis] === value)) merge(variant.parts);
    if (state) merge(component.states![state]!);
    // A property's token as drawn: the state's own when the state sets it, else the combination's.
    const pathAt = (part: string, property: string) => pathOf(name, component, combo, part, component.states?.[state]?.[part]?.[property] !== undefined ? states : [], property);
    const where = [name, ...marks(component, combo), ...states].join(" ");
    return Object.keys(parts).flatMap((part) => {
      const chain = [part];
      while (chain.at(-1) !== "root" && parts.root) chain.push(parts[chain.at(-1)!]!.in ?? "root");
      const holder = (property: string, from: string[]) => from.find((each) => parts[each]?.[property] !== undefined && parts[each]![property] !== TRANSPARENT);
      const under = (from: string[]) => {
        const at = holder("background", from);
        return at ? { role: parts[at]!.background!, path: pathAt(at, "background") } : { role: "color.surface.default" };
      };
      const found: Pair[] = [];
      const draws = ["color", "type", "icon-size"].some((property) => parts[part]![property] !== undefined) && parts[part]!.color !== TRANSPARENT;
      const colour = holder("color", chain);
      if (draws && colour) found.push({ at: `${where} ${part}`, color: { role: parts[colour]!.color!, path: pathAt(colour, "color") }, background: under(chain), text: true });
      const border = parts[part]!["border-color"];
      if (border && border !== TRANSPARENT && roleAt(border)?.contrast) found.push({ at: `${where} ${part} border`, color: { role: border, path: pathAt(part, "border-color") }, background: under(chain.slice(1)), text: false });
      return found;
    });
  })));

const HEX6 = /^#[0-9a-f]{6}$/i;
/**
 * A colour token's #rrggbb, or undefined when no ratio can be measured for it: a colour with alpha, or in a space other
 * than sRGB, or with a component that is not a finite number (DTCG's `none` among them), or with a hex that is not
 * #rrggbb. A #rrggbb string a base gave is read as it is.
 */
export const hexOf = (token: Token | undefined): string | undefined => {
  if (token?.type !== "color") return undefined;
  const { value } = token;
  if (typeof value === "string") return HEX6.test(value) ? (value as string).toLowerCase() : undefined;
  if ((value.alpha ?? 1) < 1) return undefined;
  if (value.hex !== undefined) return HEX6.test(value.hex) ? value.hex.toLowerCase() : undefined;
  const parts = value.components;
  if (value.colorSpace !== "srgb" || !Array.isArray(parts) || parts.length !== 3 || parts.some((each) => typeof each !== "number" || !Number.isFinite(each))) return undefined;
  return `#${parts.map((each) => Math.round(Math.min(1, Math.max(0, each as number)) * 255).toString(16).padStart(2, "0")).join("")}`;
};
/** A problem as a check finds it, before the build places it: no id or approval yet, only the role pair an approval
 * would cover, the `[contrast.exceptions]` entry the theme has for it, and whether that entry is pending. */
export type FoundProblem = Omit<Problem, "id" | "approve"> & { pair?: { fg: string; bg: string }; exception?: string; pending?: boolean };
/** One pair a contrast check measured: its foreground's path and colour, its background's colour, and the ratio it needs. */
export interface Measured { fg: string; fgHex: string; bgHex: string; needs: number }
/** What the drawn pairs are held to beyond their roles' ratios: a theme's floor for a role pair, the exception it has for
 * one (approved or pending), and a list that each measured pair joins. */
export interface DrawnChecks {
  floor?: (fg: string, bg: string, ratio: number) => number;
  exceptionFor?: (fg: string, bg: string) => { name: string; why?: string } | undefined;
  measured?: Measured[];
}

/** Each drawn pair that reads below its role's ratio, whether the component token or the roles under it are to blame:
 * what a component draws must be readable in every mode. */
export const contrastProblems = (tokens: Token[], components: Token[], each: Spec = SPEC, { floor = (_fg, _bg, ratio) => ratio, exceptionFor, measured }: DrawnChecks = {}): FoundProblem[] => {
  const byPath = new Map([...tokens, ...components].map((token) => [token.path, token]));
  return drawnPairs(each).flatMap(({ color, background }): FoundProblem[] => {
    const role = roleAt(color.role)?.contrast;
    const own = role?.ratio;
    const on = background.path ?? background.role;
    const [fg, bg] = [hexOf(byPath.get(color.path)), hexOf(byPath.get(on))];
    if (!own) return [];
    // A theme's exception for the roles' pair lowers the drawn pair's floor only while the drawn colours are the roles' own.
    const theRoles = fg === hexOf(byPath.get(color.role)) && bg === hexOf(byPath.get(background.role));
    const ratio = theRoles ? floor(color.role, background.role, own) : own;
    // A colour with alpha, or one in a shape with no hex, cannot be held to a ratio, so the pair fails.
    if (!fg || !bg) return [{ kind: "opaque", check: "drawn", token: color.path, bg: on, message: `${color.path} on ${on} is not an opaque pair, so no ratio can be measured for it (${color.role} needs ${ratio}:1)` }];
    measured?.push({ fg: color.path, fgHex: fg, bgHex: bg, needs: ratio });
    const reads = contrast(fg, bg);
    if (reads >= ratio) return [];
    const note = !theRoles && floor(color.role, background.role, own) < own ? `; the theme's exception for ${color.role} on ${background.role} covers the roles' own colours, and this pair draws others` : "";
    // Only the roles' own pair, while the component draws their colours, is a pair an exception can cover.
    const covered = theRoles && role.on.includes(background.role);
    const exception = covered ? exceptionFor?.(color.role, background.role) : undefined;
    return [{
      kind: "contrast", check: "drawn", token: color.path, bg: on, reads: Math.floor(reads * 100) / 100, needs: ratio,
      ...(covered && { pair: { fg: color.role, bg: background.role } }),
      ...(exception && { exception: exception.name, ...(exception.why === undefined && { pending: true }) }),
      message: `${color.path} (${fg}) reads ${reads.toFixed(2)}:1 on ${on} (${bg}), below the ${ratio}:1 that ${color.role} needs${note}`,
    }];
  });
};

/** Whether a resolved token is a component token. The css and dtcg outputs leave them to the renderers. */
export const isComponentToken = (token: { segments: string[] }): boolean => token.segments[0] === "comp";

/** The spec Breacán ships, checked when loaded. */
export const SPEC = spec as unknown as Spec;
const broken = problems(SPEC);
if (broken.length) throw new Error(`components.json:\n${broken.join("\n")}`);
