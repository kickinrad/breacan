// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The dtcg output: the theme's resolved tokens as DTCG 2025.10 files that any tool reads, Breacán too. <path>/<name>.tokens.json
// holds the tokens, aliases resolved, and <path>/<name>.resolver.json is a DTCG resolver over it. The files are the
// 0.x dtcg output's format byte for byte, and <name> is the kit's name unless a system file takes it (`stemOf`). Where Web is on, the design system it follows adds its own DTCG files
// (`dtcgFiles`), such as Material's md-sys.tokens.json.
import { join, normalize, resolve } from "node:path";
import { defineAddon, defineOutput, type OutputContext, type OutputFile, type Token } from "./addon.ts";
import { text } from "./header.mjs";
import { PlatformOff } from "./platforms.ts";
import { EXTENSION } from "./theme.ts";

const options = {
  path: { type: "string", description: "The folder the DTCG files go in, from the project root.", default: "ports/tokens" },
} as const;

const file = (tokens: Token[], description: string) => {
  const root: Record<string, any> = { $description: description };
  for (const token of tokens) {
    let node = root;
    for (const segment of token.segments.slice(0, -1)) {
      node = node[segment] ??= {};
      if ("$value" in node) throw new Error(`dtcg: ${token.path} sits inside the token ${segment}`);
    }
    node[token.segments.at(-1)!] = { $type: token.type, $value: token.value, ...(token.description && { $description: token.description }), ...(token.extensions && { $extensions: token.extensions }) };
  }
  return `${JSON.stringify(root, null, 2)}\n`;
};

// The stem of the kit's own files: its name, unless a file of the system Web follows already has a name the kit's would
// take, such as a kit named md-sys beside Material's md-sys.tokens.json. Then the system's files keep their names and the
// kit's take the first free stem of <name>-kit, <name>-kit-2 and on.
const stemOf = (name: string, modes: string[], taken: Set<string>): string => {
  const names = (stem: string) => [`${stem}.tokens.json`, `${stem}.resolver.json`, ...modes.map((mode) => `${stem}.${mode}.tokens.json`)];
  for (let at = 0; ; at++) {
    const stem = at === 0 ? name : at === 1 ? `${name}-kit` : `${name}-kit-${at}`;
    if (!names(stem).some((each) => taken.has(each))) return stem;
  }
};

// The default mode's tokens in <name>.tokens.json; each other mode's file holds the tokens whose value differs from
// it. The resolver is the document's one modifier, the modes, over those files, with each mode's scheme and media query
// in its $extensions, as the 0.x output wrote it.
const write = async ({ theme: { name: kit, version, modes }, permutations: [first, ...rest], options, layer, warn }: OutputContext<{ path: string }>): Promise<OutputFile[]> => {
  const dir = options.path;
  if (resolve(dir) === resolve("tokens")) throw new Error("dtcg: tokens/ is the project's own token source; write the output elsewhere");
  const systemFiles = await webFiles(layer);
  const name = stemOf(kit, rest.map(({ mode }) => mode.name), new Set(systemFiles.map((file) => normalize(file.path))));
  if (name !== kit) warn(`a file of the system Web follows takes the name ${kit}.tokens.json or one beside it, so the kit's own DTCG files are ${name}.tokens.json and ${name}.resolver.json`);
  const header = text({ name: kit, version }, "dtcg");
  const base = new Map(first.tokens.map((token) => [token.path, JSON.stringify(token.value)]));
  const files = [{ path: join(dir, `${name}.tokens.json`), content: file(first.tokens, header) }];
  const contexts: Record<string, { $ref: string }[]> = { [modes[0].name]: [] };
  for (const { mode, tokens } of rest) {
    const differ = tokens.filter((token) => JSON.stringify(token.value) !== base.get(token.path));
    files.push({ path: join(dir, `${name}.${mode.name}.tokens.json`), content: file(differ, `${header}; the ${mode.name} mode (${mode.scheme}), over ${name}.tokens.json`) });
    contexts[mode.name] = [{ $ref: `${name}.${mode.name}.tokens.json` }];
  }
  const moded = rest.length > 0;
  const resolver = {
    name: kit, version: "2025.10", description: header,
    sets: { base: { sources: [{ $ref: `${name}.tokens.json` }] } },
    ...(moded && { modifiers: { mode: { contexts, default: modes[0].name, $extensions: { [EXTENSION]: {
      scheme: Object.fromEntries(modes.map((mode) => [mode.name, mode.scheme])),
      media: Object.fromEntries(modes.filter((mode) => mode.media).map((mode) => [mode.name, mode.media])),
    } } } } }),
    resolutionOrder: [{ $ref: "#/sets/base" }, ...(moded ? [{ $ref: "#/modifiers/mode" }] : [])],
  };
  return [...files, { path: join(dir, `${name}.resolver.json`), content: `${JSON.stringify(resolver, null, 2)}\n` }, ...systemFiles.map((file) => ({ ...file, path: join(dir, file.path) }))];
};

// The DTCG files of the design system Web follows, each path from the output's folder: none where Web is off.
const webFiles = async (layer: OutputContext<unknown>["layer"]): Promise<OutputFile[]> => {
  let web;
  try { web = layer("web"); } catch (error) {
    if (error instanceof PlatformOff) return [];
    throw error;
  }
  return web.dtcgFiles();
};

/** The dtcg addon: `addons: [dtcg]` in breacan.config.ts. */
export default defineAddon({ name: "dtcg", parts: [defineOutput({ name: "dtcg", title: "DTCG tokens", group: "tools", summary: "The theme as W3C design tokens, which other design tools read.", options, write })] });
