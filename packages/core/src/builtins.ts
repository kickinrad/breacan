// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The core's own addon, the same shape as any other: the neutral base, the css output, and the build and check
// commands. Every project has it, first, and its options block in the config is `breacan`.
import { defineAddon, defineBase, defineCommand, defineOutput, type Token } from "./addon.ts";
import { add, ADD_HELP } from "./add.ts";
import { cssValue, cssVar } from "./css.ts";
import { init, INIT_HELP } from "./init.ts";
import { lint } from "./lint.ts";
import { mapping, neutral } from "./neutral.ts";
import { RECEIPT } from "./receipt.mjs";

export const builtins = defineAddon({
  name: "breacan",
  parts: [
    defineBase({ name: "neutral", modes: { default: "light" }, tokens: () => ({ tokens: neutral, mapping }) }),
    defineOutput({
      name: "css",
      options: { path: { type: "string", description: "The css output's stylesheet, from the project root.", default: "src/styles/tokens.css" } },
      // The default mode is one :root block. Each other mode is a @media block of the tokens that differ from it.
      write: ({ theme: { modes }, permutations: [first, ...rest], options }) => {
        const block = (tokens: Token[], indent: string) => tokens.map((token) => `${indent}  ${cssVar(token)}: ${cssValue(token)};`).join("\n");
        const base = new Map(first.tokens.map((token) => [token.path, cssValue(token)]));
        const blocks = rest.flatMap(({ input, tokens }) => {
          const mode = modes.find((each) => each.name === input.mode);
          if (!mode?.media) throw new Error(`css: the mode ${input.mode} has no media query`);
          const differ = tokens.filter((token) => cssValue(token) !== base.get(token.path));
          return differ.length ? [`@media ${mode.media} {\n  :root {\n${block(differ, "  ")}\n  }\n}\n`] : [];
        });
        return [{ path: options.path, content: [`:root {\n${block(first.tokens, "")}\n}\n`, ...blocks].join("") }];
      },
    }),
    defineCommand({
      name: "init",
      summary: "Set up this folder: install the default addons, write theme.toml and build.",
      help: INIT_HELP,
      run: ({ root, args }) => init(root, args),
    }),
    defineCommand({
      name: "add",
      summary: "Install an addon, wire it into breacan.config.ts and build.",
      help: ADD_HELP,
      run: ({ root, args }) => add(root, args),
    }),
    defineCommand({
      name: "build",
      summary: "Build every output from theme.toml and write breacan.receipt.json.",
      run: async ({ build }) => {
        for (const { path } of await build()) console.log(`wrote ${path}`);
        console.log(`wrote ${RECEIPT}`);
      },
    }),
    defineCommand({
      name: "check",
      summary: "Fail when an output or input differs from breacan.receipt.json.",
      run: ({ check }) => check(),
    }),
    defineCommand({
      name: "lint",
      summary: "Flag a hand-typed value the theme defines in the files or folders given (default: here).",
      run: ({ args, parts }) => {
        const rules = (["base", "output", "command"] as const).flatMap((kind) => parts(kind).flatMap((part) => part.rules ?? []));
        const found = lint(args.length ? args : ["."], rules);
        if (found.length) {
          console.log(found.join("\n"));
          throw new Error(`lint found ${found.length} hand-typed value${found.length === 1 ? "" : "s"}`);
        }
      },
    }),
  ],
});
