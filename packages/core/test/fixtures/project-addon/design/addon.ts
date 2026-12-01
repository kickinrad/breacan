// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The app's own addon, in the same shape as an npm one: an output that writes the brand colour for the app, its usage
// snippet, a check that holds brand.toml to the theme's accent, and an action that asks before it runs.
import { writeFileSync } from "node:fs";
import { defineAddon, defineCommand, defineOutput } from "breacan";

const accentOf = (tokens: { path: string; type: string; value: unknown }[]) => (tokens.find((token) => token.path === "color.accent.default")!.value as { hex: string }).hex;

export default defineAddon({
  name: "app",
  own: true,
  parts: [
    defineOutput({
      name: "app-brand",
      options: { path: { type: "string", description: "Where the brand module goes.", default: "src/brand.ts" } },
      write: ({ permutations, options }) => [{ path: options.path, content: `export const accent = "${accentOf(permutations[0]!.tokens)}";\n` }],
      screen: { title: "Home", page: ({ mode }) => ({ html: `<h1>home in ${mode.name}</h1>` }) },
      snippet: (options) => `import { accent } from "./${options.path.replace(/\.ts$/, "")}";`,
      checks: [{
        name: "brand",
        run: async ({ permutations, read }) => {
          const accent = accentOf(permutations[0]!.tokens);
          const brand = Bun.TOML.parse(await read("brand.toml")) as Record<string, string>;
          return ["accent", "link"].filter((key) => brand[key] !== accent).map((key) => ({
            message: `brand.toml ${key} is ${brand[key]}, not the theme's accent ${accent}`,
            file: "brand.toml",
            at: key,
            fix: { file: "brand.toml", key, value: accent },
            approve: { file: "brand.toml", key: `approvals.${key}`, record: { was: brand[key]! } },
          }));
        },
      }],
      actions: [{
        name: "push-brand",
        summary: "Write the theme's accent to pushed.txt, as a design tool push would.",
        run: () => { writeFileSync("pushed.txt", "pushed\n"); return "pushed the accent"; },
      }],
    }),
    defineCommand({
      name: "screens",
      summary: "Print the project's screens and panels, as a test reads them.",
      run: async ({ screens, screen, panels }) => console.log(JSON.stringify({ listed: screens(), html: (await screen("app-brand")).html, panels: panels() })),
    }),
  ],
});
