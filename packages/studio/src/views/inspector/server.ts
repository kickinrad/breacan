// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The inspector's server part. GET /api/anatomy?renderer=<output> gives a renderer's anatomy table, which the page
// matches a click against. GET /api/inspect?part=<path>&mode=<mode>&frame=<output> explains one part of one instance
// as that frame draws it: for each property the part sets, its component token, the role it uses, the value in that
// frame's resolution, where that value was set, the base's source for the role, and the table
// an edit of the role writes and how many parts use the role; and the part's contrast pair. Edits go through the
// editor's POST /api/edit, so studio has one writer of theme.toml.
//
// A part's path is its component token's path without `comp.` and the property, as the hash holds it:
// `<component>.<axis values>….<part>.<states>…`, such as `button.outlined.root` or `switch.thumb.selected`.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Token } from "breacan";
import { roleAt } from "breacan";
import { contrast } from "breacan/color";
import { axes, componentTokens, drawnPairs, hexOf, SPEC, STATES, TRANSPARENT } from "breacan/components";
import { cssValue } from "breacan/css";
import { json, type Studio, type View } from "../../respond.ts";
import { EDITABLE, tableFor } from "../editor/server.ts";

// Where each role is drawn: every component token whose value, down its aliases within the spec, is the role, as the
// component, its variant (each axis as `axis=value`, as data-variant writes it), the part, the state key and the property.
export interface Use { component: string; variant: string; part: string; states: string; property: string }
const users = new Map<string, Use[]>();
const specTokens = componentTokens();
const specByPath = new Map(specTokens.map((token) => [token.path, token]));
for (const token of specTokens) {
  let at: typeof token | undefined = token;
  for (const seen = new Set<string>(); at?.alias && !seen.has(at.path); at = specByPath.get(at.alias)) seen.add(at.path);
  if (!at?.value || !roleAt(at.value)) continue;
  const variant = axes(SPEC.components[token.component]!).map((axis) => `${axis.name}=${token.combo[axis.name]}`).join(" ");
  (users.get(at.value) ?? users.set(at.value, []).get(at.value)!).push({ component: token.component, variant, part: token.part, states: token.states.join("."), property: token.property });
}
// How many parts use a role: each part of each variant counts once, whatever its states.
const partsUsing = (role: string) => new Set((users.get(role) ?? []).map((use) => `${use.component} ${use.variant} ${use.part}`)).size;
const pairs = drawnPairs();

/** A part's path read back: its component, the axis values it names, the part and the states. */
export const readPart = (path: string) => {
  const [name, ...rest] = path.split(".");
  const component = SPEC.components[name!];
  if (!component) throw new Error(`no component "${name}" (components: ${Object.keys(SPEC.components).join(", ")})`);
  const combo = Object.fromEntries(axes(component).map((axis) => [axis.name, axis.values[0]!]));
  while (rest.length && !component.parts[rest[0]!]) {
    const value = rest.shift()!;
    const axis = axes(component).find((each) => each.values.includes(value));
    if (!axis) throw new Error(`${name} has no part or variant "${value}" (parts: ${Object.keys(component.parts).join(", ")})`);
    combo[axis.name] = value;
  }
  const part = rest.shift();
  if (!part) throw new Error(`"${path}" names no part of ${name} (parts: ${Object.keys(component.parts).join(", ")})`);
  const unknown = rest.find((state) => !(STATES as readonly string[]).includes(state));
  if (unknown) throw new Error(`"${unknown}" is no state (states: ${STATES.join(", ")})`);
  return { name, component, combo, part, states: rest };
};

export default ({ context, live }: Studio): View => {
  // shortcut: each renderer's anatomy table is read once, since the spec and the renderers are fixed while studio runs; read it again per build if a renderer's table ever follows the theme.
  const anatomies = new Map<string, Promise<unknown>>();
  const anatomyOf = (name: string) => {
    if (!anatomies.has(name)) {
      const read = context.render(name).then((page) => page.anatomy);
      anatomies.set(name, read);
      // A read that fails is tried again on the next request.
      read.catch(() => { if (anatomies.get(name) === read) anatomies.delete(name); });
    }
    return anatomies.get(name)!;
  };

  // Where a role's value in a mode was set: theme.toml itself, a kit it starts from, a base, an input. A value the
  // theme's tables hold is theme.toml's when the file states the role, or the palette colour the role leads to.
  const origin = (role: string, mode: string, byPath: Map<string, Token>): string => {
    const token = byPath.get(role)!;
    if (token.setBy !== "theme") return token.setBy;
    const { toml } = live.current();
    const states = (table: "palette" | "roles", key: string) => [tableFor(live, mode, table), table].some((at) =>
      `${at}.${key}`.split(".").reduce<unknown>((node, each) => (node && typeof node === "object" ? (node as Record<string, unknown>)[each] : undefined), toml) !== undefined);
    for (let at: Token | undefined = token, seen = new Set<string>(); at && !seen.has(at.path); at = at.alias ? byPath.get(at.alias) : undefined) {
      seen.add(at.path);
      if (at.segments[0] === "palette" ? states("palette", at.segments.slice(1).join(".")) : states("roles", at.path)) return "theme";
    }
    return "kit";
  };

  // The theme's [contrast.exceptions], as the build merges them: each kit's from the farthest, then theme.toml's own,
  // a later one replacing an earlier one of its name, and `drop = true` removing it.
  const exceptionsOf = async (kits: string[]) => {
    const tables = await Promise.all([...kits].reverse().map(async (kit) => Bun.TOML.parse(await readFile(join(context.root, kit), "utf8")) as Record<string, unknown>));
    const merged = new Map<string, { name: string; fg: string; bg: string; min: number }>();
    for (const toml of [...tables, live.current().toml]) {
      const found = ((toml.contrast as Record<string, unknown> | undefined)?.exceptions ?? {}) as Record<string, Record<string, unknown>>;
      for (const [name, each] of Object.entries(found)) {
        if (each.drop === true) merged.delete(name);
        else merged.set(name, { name, fg: String(each.fg), bg: String(each.bg), min: Number(each.min) });
      }
    }
    return [...merged.values()];
  };

  // The build's platform resolutions, base mapping tables, chains and contrast exceptions, read once per build, as studio's state is read
  // after it.
  type Reads = { platforms: Awaited<ReturnType<typeof context.platforms>>; mappings: Awaited<ReturnType<typeof context.mappings>>; theme: Awaited<ReturnType<typeof context.theme>>; exceptions: Awaited<ReturnType<typeof exceptionsOf>> };
  let read: { at: unknown; reads: Promise<Reads> } | undefined;
  const reads = () => {
    const at = live.current();
    if (read?.at !== at) {
      const reads = Promise.all([context.platforms(), context.mappings(), context.theme()])
        .then(async ([platforms, mappings, theme]) => ({ platforms, mappings, theme, exceptions: await exceptionsOf(theme.kits) }));
      read = { at, reads };
      // A read that fails is tried again on the next request.
      reads.catch(() => { if (read?.reads === reads) read = undefined; });
    }
    return read.reads;
  };

  const inspect = async (path: string, modeName: string, renderer: string) => {
    const { name, component, combo, part, states } = readPart(path);
    if (!context.renderers().includes(renderer)) throw new Error(`no frame "${renderer}" (frames: ${context.renderers().join(", ") || "none"})`);
    // A platform's frame draws from that platform's resolution, over its own base chain; any other from the theme's.
    const platform = context.parts("output").find((each) => each.name === renderer)?.platform;
    const { platforms, mappings, theme, exceptions } = await reads();
    const permutations = platform ? platforms[platform]?.permutations : live.current().permutations;
    if (!permutations) throw new Error(`the ${renderer} frame's platform ${platform} has no resolution (platforms: ${Object.keys(platforms).join(", ") || "none"})`);
    const chain = platform ? theme.platformBases[platform] ?? [] : theme.bases;
    // A role's source: the first base down the chain whose mapping table fills it, rather than keeping the value of
    // the base below; a role every table keeps is the nearest table's `kept`.
    const sourceOf = (role: string) => {
      const rows = chain.flatMap((base) => (mappings[base]?.[role] ? [{ base, row: mappings[base]![role]! }] : []));
      const found = rows.find(({ row }) => row.source !== "kept") ?? rows[0];
      return found && { base: found.base, source: found.row.source, ...(found.row.token && { token: found.row.token }), ...(found.row.note && { note: found.row.note }) };
    };
    const permutation = permutations.find((each) => each.mode.name === modeName);
    if (!permutation) throw new Error(`no mode "${modeName}" (modes: ${permutations.map((each) => each.mode.name).join(", ")})`);
    const byPath = new Map([...permutation.tokens, ...permutation.components].map((token) => [token.path, token]));
    const marks = axes(component).filter(({ name: axis, values }) => combo[axis] !== values[0]).map(({ name: axis }) => combo[axis]!);
    // The spec's state keys the instance shows: each key's states are all among the instance's, so a selected,
    // disabled checkbox shows the `selected` key. Judgment: the key with the most states wins, then the later key.
    const keys = Object.keys(component.states ?? {}).filter((key) => key.split(".").every((state) => states.includes(state)))
      .sort((a, b) => a.split(".").length - b.split(".").length);
    const keyFor = (property: string) => keys.findLast((key) => component.states![key]![part]?.[property] !== undefined);
    const properties = Object.keys(component.parts[part]!).filter((key) => key !== "in").map((property) => {
      const key = keyFor(property);
      const token = `comp.${[name, ...marks, part, ...(key ? key.split(".") : []), property].join(".")}`;
      // The role: the first token down the component token's aliases that is not a component token.
      let at = byPath.get(token);
      for (const seen = new Set<string>(); at?.alias && at.segments[0] === "comp" && !seen.has(at.path); at = byPath.get(at.alias)) seen.add(at.path);
      const role = at && at.segments[0] !== "comp" && roleAt(at.path) ? at.path : undefined;
      const drawn = byPath.get(token);
      const editable = EDITABLE.find((each) => each.path === role);
      return {
        property,
        token,
        // The parts that use the role, as `<component> <part>`, which the page outlines in the frames.
        ...(role && { role, uses: partsUsing(role), users: users.get(role) ?? [] }),
        // The spec's `transparent` reads as itself, not as the rgba() a stylesheet writes for it.
        value: drawn?.type === "color" && drawn.value.alpha === 0 ? TRANSPARENT : drawn && ["color", "dimension", "number"].includes(drawn.type) ? cssValue(drawn) : undefined,
        origin: role ? origin(role, modeName, byPath) : "spec",
        ...(role && { source: sourceOf(role) }),
        set: role ? byPath.get(role)!.set : "comp",
        ...(editable && { type: editable.type, writes: `[${tableFor(live, modeName, "roles")}]` }),
      };
    });
    // The pair's state key, by the same rule as each property's: the largest key that sets one of its colours.
    const pairKey = ["color", "background", "border-color"].map(keyFor).filter((key): key is string => key !== undefined)
      .sort((a, b) => keys.indexOf(a) - keys.indexOf(b)).at(-1);
    const at = [name, ...marks, ...(pairKey ? pairKey.split(".") : []), part].join(" ");
    const pair = pairs.find((each) => each.at === at && each.text) ?? pairs.find((each) => each.at === `${at} border`);
    const hex = (key: string) => hexOf(byPath.get(key));
    const fg = pair && hex(pair.color.path);
    const bg = pair && hex(pair.background.path ?? pair.background.role);
    const floor = pair && roleAt(pair.color.role)?.contrast?.ratio;
    const ratio = fg && bg ? contrast(fg, bg) : undefined;
    // The theme's exception for the roles' pair lowers the floor, as the build's check does, only while the part draws
    // the roles' own colours.
    const own = pair && fg === hex(pair.color.role) && bg === hex(pair.background.role);
    const exception = own ? exceptions.find((each) => each.fg === pair.color.role && each.bg === pair.background.role) : undefined;
    return {
      path,
      component: name,
      part,
      variant: combo,
      states,
      mode: modeName,
      frame: renderer,
      properties,
      ...(pair && {
        contrast: {
          fg: pair.color.role,
          bg: pair.background.role,
          // `ratio` is exact, for the verdict; the page rounds it to show.
          ...(ratio !== undefined && { ratio }),
          ...(floor && { floor }),
          ...(exception && { exception: { name: exception.name, min: exception.min } }),
          ...(floor && ratio !== undefined && { passes: ratio >= Math.min(floor, exception?.min ?? floor) }),
        },
      }),
    };
  };

  // What the page needs to name a part: each component's parts and its axes, each with its values, the default first.
  const components = Object.fromEntries(Object.entries(SPEC.components).map(([name, component]) =>
    [name, {
      parts: Object.keys(component.parts),
      axes: axes(component).map((axis) => [axis.name, axis.values]),
      // Each state key's overrides, as the properties it sets on each part.
      states: Object.fromEntries(Object.entries(component.states ?? {}).map(([key, parts]) => [key, Object.fromEntries(Object.entries(parts).map(([part, props]) => [part, Object.keys(props)]))])),
    }]));

  return {
    state: () => {
      // Read the build's platforms, mappings and anatomy tables now, while theme.toml builds, so a part in a frame kept
      // from this build can still be inspected after theme.toml stops building.
      reads();
      for (const name of context.renderers()) anatomyOf(name);
      return { inspector: { components } };
    },
    async route(request, url) {
      if (request.method !== "GET") return undefined;
      if (url.pathname === "/api/anatomy") {
        const name = url.searchParams.get("renderer") ?? "";
        if (!context.renderers().includes(name)) return json({ error: `no renderer "${name}" (renderers: ${context.renderers().join(", ") || "none"})` }, 404);
        try { return json(await anatomyOf(name)); }
        catch (error) { return json({ error: (error as Error).message }, 500); }
      }
      if (url.pathname === "/api/inspect") {
        try { return json(await inspect(url.searchParams.get("part") ?? "", url.searchParams.get("mode") ?? "", url.searchParams.get("frame") ?? "")); }
        catch (error) { return json({ error: (error as Error).message }, 400); }
      }
      return undefined;
    },
  };
};
