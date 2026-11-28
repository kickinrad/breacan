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

/** The config's code with the addon imported and listed, and its options set. An addon already wired is not listed twice. */
export const wire = (code: string, { from, name, options }: Wiring) => {
  const ident = identOf(from);
  const mod = parseModule(code);
  let config;
  try {
    config = getDefaultExportOptions(mod);
    if (config.$type !== "object") throw new Error("its default export is not defineConfig({ ... }) or an object");
  } catch (error) { throw new Error(`breacan.config.ts: cannot edit it (${(error as Error).message}); import ${from} and add it to addons by hand`, { cause: error }); }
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
  if (name && options && Object.keys(options).length) {
    config.options ??= {};
    config.options[name] ??= {};
    for (const [key, value] of Object.entries(options)) config.options[name][key] = value;
  }
  return `${generateCode(mod).code.trimEnd()}\n`;
};
