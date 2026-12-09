// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Edits breacan.config.ts with magicast: imports an addon, lists it in `addons`, and sets its options. The rest of
// the file stays as its author wrote it.
import { builders, generateCode, parseModule } from "magicast";
import { getDefaultExportOptions } from "magicast/helpers";

export const CONFIG = "breacan.config.ts";

/** A config with no addons, for a project that has none yet. */
export const STARTER = `import { defineConfig } from "breacan";

export default defineConfig({
  addons: [],
});
`;

/** The name an addon is imported as: `@breacan/design-md` is `designMd`, `breacan/dtcg` is `dtcg`, `breacan-foo` is `foo`. */
export const identOf = (from: string) =>
  from.split("/").pop()!.replace(/^breacan-/, "").replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase());

export interface Wiring {
  /** The module to import the addon from. */
  from: string;
  /** The addon's name, which keys its options. */
  name?: string;
  options?: Record<string, unknown>;
}

// The config's module and its default export's object, or a failure that says what to do by hand.
const configOf = (code: string, byHand: string) => {
  const mod = parseModule(code);
  try {
    const config = getDefaultExportOptions(mod);
    if (config.$type !== "object") throw new Error("its default export is not defineConfig({ ... }) or an object");
    return { mod, config };
  } catch (error) { throw new Error(`breacan.config.ts: cannot edit it (${(error as Error).message}); ${byHand} by hand`, { cause: error }); }
};

// A node of the config's syntax tree, as far as setPlatform reads it.
interface Node { type: string; computed?: boolean; key?: Node & { name?: string; value?: unknown }; value?: Node; properties?: Node[]; loc?: { start: { line: number } } }
// An object literal of plain `key: value` pairs: no spread, no computed key, no method.
const plain = (node: Node | undefined) => node?.type === "ObjectExpression" && node.properties!.every((each) => each.type === "ObjectProperty" && !each.computed);
// The pair named `name` in a plain object literal.
const propertyOf = (node: Node, name: string) => node.properties!.find((each) => (each.key?.name ?? each.key?.value) === name);

// The addon's block of options, each one given set.
const setIn = (config: ReturnType<typeof configOf>["config"], name: string, options: Record<string, unknown>) => {
  config.options ??= {};
  config.options[name] ??= {};
  for (const [key, value] of Object.entries(options)) config.options[name][key] = value;
};

/** Whether the config's code imports from the module `from`. */
export const importsFrom = (code: string, from: string) => parseModule(code).imports.$items.some((each) => each.from === from);

/** The config's code with the addon imported and listed, and its options set. An addon already wired is not listed twice. */
export const wire = (code: string, { from, name, options }: Wiring) => {
  const ident = identOf(from);
  const { mod, config } = configOf(code, `import ${from} and add it to addons`);
  const imported = mod.imports.$items.find((each) => each.from === from);
  if (!imported) {
    const taken = mod.imports.$items.find((each) => each.local === ident);
    if (taken) throw new Error(`breacan.config.ts already imports "${ident}" from ${taken.from}; import ${from} under another name and add it to addons by hand`);
    mod.imports.$add({ from, imported: "default", local: ident });
  }
  const local = imported?.local ?? ident;
  config.addons ??= [];
  // magicast's array proxy answers `some` wrongly, so the list is spread first.
  if (![...config.addons].some((each: { $ast?: { name?: string } }) => each.$ast?.name === local)) config.addons.push(builders.raw(local));
  if (name && options && Object.keys(options).length) setIn(config, name, options);
  return `${generateCode(mod).code.trimEnd()}\n`;
};

/**
 * The config's code with `platform`'s blend set under `platforms`: as the blend of an entry that names the system
 * the platform follows (`{ follows, blend }`), else as the entry itself.
 */
export const setPlatform = (code: string, platform: string, blend: string) => {
  const { mod, config } = configOf(code, `set platforms.${platform} to ${JSON.stringify(blend)}`);
  // One rule: the config and its platforms map are plain object literals with plain keys, so the edit is the whole
  // truth. A spread, a computed key or a name could hold or override the entry, so anything else is set by hand.
  const refuse = (node: Node) => { throw new Error(`${CONFIG}:${node.loc?.start.line ?? 1}: breacan sets platforms only in a plain object literal with plain keys; set platforms.${platform} to ${JSON.stringify(blend)} on this line by hand`); };
  const root = config.$ast as Node;
  if (!plain(root)) refuse(root);
  const map = propertyOf(root, "platforms");
  if (map && !plain(map.value)) refuse(map);
  const entry = map && propertyOf(map.value!, platform);
  config.platforms ??= {};
  if (!entry) config.platforms[platform] = blend;
  else if (entry.value?.type === "StringLiteral") config.platforms[platform] = blend;
  else if (plain(entry.value) && propertyOf(entry.value!, "follows")) config.platforms[platform].blend = blend;
  else refuse(entry);
  return `${generateCode(mod).code.trimEnd()}\n`;
};
