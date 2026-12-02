// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The template output: a kit's own files for apps with no output of their own (terminal and editor themes, say).
// Every file under `from` is written to the same path under `to`, each {{<mode>.<colour>}} slot the palette's colour
// in that mode (#rrggbb, so an alpha can follow it) and {{name}} the theme's name; every other byte stays as the
// template has it. A slot's colour is the theme's mode's palette colour, or the palette entry named `<mode>-<colour>`.
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { defineAddon, defineOutput, paletteOf } from "breacan";

const SLOT = /\{\{\s*([\w.-]+)\s*\}\}/g;

const options = {
  from: { type: "string", description: "The folder of templates, from the project root.", required: true },
  to: { type: "string", description: "The folder the filled files go in, from the project root.", required: true },
} as const;

const files = (dir: string): string[] => {
  try { return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name)).sort(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return []; throw error; }
};

/** The template addon: `addons: [template]` in breacan.config.ts. */
export default defineAddon({
  name: "@breacan/template",
  parts: [defineOutput({
    name: "template",
    group: "tools",
    summary: "Your own files with the theme's colours filled in, for apps with no output of their own.",
    options,
    async write({ theme: { name, modes }, permutations, options: { from, to }, read }) {
      const values = new Map([["name", name]]);
      // A palette that spells its modes in its names (`night-blue`) fills {{night.blue}}, and so does the theme's mode night.
      for (const token of permutations[0]!.tokens) {
        if (token.type === "color" && token.segments[0] === "palette" && token.segments.length === 2) values.set(token.segments[1]!.replace("-", "."), token.value.hex!);
      }
      for (const { name: mode } of modes) for (const [colour, hex] of paletteOf(permutations, mode)) values.set(`${mode}.${colour}`, hex);
      const paths = files(from);
      if (!paths.length) throw new Error(`template: no files under ${from}`);
      return Promise.all(paths.map(async (path) => ({
        path: join(to, relative(from, path)),
        content: (await read(path)).replace(SLOT, (slot, key) => {
          if (!values.has(key)) throw new Error(`template: ${path} has ${slot.replace(/\s+/g, "")}, which the theme lacks (slots: <mode>.<palette colour>, name)`);
          return values.get(key)!;
        }),
      })));
    },
  })],
});
