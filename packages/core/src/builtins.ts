// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The core's own addon, the same shape as any other: the tartan base (Tartan, the built-in design system, with its
// renderer and web layer), the css
// output, and the build and check commands. Every project has it, first, and its options block in the config is
// `breacan`.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { defineAddon, defineBase, defineCommand, defineOutput } from "./addon.ts";
import { add, ADD_HELP } from "./add.ts";
import { stylesheet } from "./css.ts";
import { fontFiles, importLine } from "./fonts.ts";
import { init, INIT_HELP } from "./init.ts";
import { describeFlags, readFlags } from "./cli.ts";
import { lint } from "./lint.ts";
import { look, LOOK_HELP } from "./look.ts";
import { mapping, tartanTokens } from "./tartan.ts";
import { renderTartan, tartanLayer } from "./web.ts";
import { RECEIPT } from "./receipt.mjs";
import { review, REVIEW_HELP } from "./review.ts";
import { loadRules } from "./rules.ts";

const CHECK_FLAGS = {
  json: { type: "boolean", description: "Print the result as JSON: whether it passes, each problem, and the theme's foundation, kits and the source of each value (docs/commands.md#check---json)." },
} as const;

const ACTION_FLAGS = {
  yes: { type: "boolean", description: "Run the action without asking, for a person who has already said yes." },
} as const;

const LINT_FLAGS = {
  rules: { type: "string", multiple: true, value: "file", description: "A data rules file an addon wrote, such as the agent-plugin's breacan.rules.json. Repeat it for each file." },
} as const;

export const builtins = defineAddon({
  name: "breacan",
  parts: [
    // Tartan is the root every design system starts from, not a system a theme declares (`system` stays unset), and it
    // draws every platform, so a platform whose system has no renderer of its own is drawn, and no output need be installed.
    defineBase({ name: "tartan", modes: { default: "light" }, tokens: ({ scheme }) => ({ tokens: tartanTokens(scheme), mapping }), draws: ["web", "ios", "android"], render: renderTartan, webLayer: tartanLayer }),
    defineOutput({
      name: "css",
      title: "Web CSS",
      group: "apps",
      summary: "A stylesheet of custom properties for every role, for any web page.",
      platforms: ["web"],
      options: {
        path: { type: "string", description: "The css output's stylesheet, from the project root.", default: "src/styles/tokens.css" },
        css: { type: "boolean", description: "Whether the project has the css output; false leaves it out, for a project whose outputs need no stylesheet.", default: true },
        fonts: { type: "string", description: "The folder the css output's fonts.css, font files and licences go in, from the project root.", default: "src/styles/fonts" },
        fontsFrom: { type: "string", description: "The folder of the stylesheet that imports fonts.css, from the project root, for the usage snippet.", default: "src/styles" },
      },
      // It writes the stylesheet of Web's family (`stylesheet`), with Web's setting applied. After the stylesheet, which comes first, it writes the files of
      // each served face the theme names (./fonts.ts).
      // Only when a build wrote fonts.css: the theme may name no served face, and then there is nothing to import.
      snippet: ({ fonts, fontsFrom }) => existsSync(join(process.cwd(), fonts, "fonts.css")) ? importLine({ path: fonts, from: fontsFrom }) : "",
      write: ({ platforms, options, warn }) => {
        const resolved = platforms.web!.permutations;
        const faces = fontFiles(resolved.flatMap((each) => each.tokens), options.fonts, process.cwd(), warn);
        return [{ path: options.path, content: stylesheet(resolved) }, ...faces];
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
      help: `breacan check [--json]\n\n${describeFlags(CHECK_FLAGS)}`,
      run: async ({ args, check, report }) => {
        const { flags } = readFlags("check", args, CHECK_FLAGS);
        if (!flags.json) return check();
        const found = await report();
        console.log(JSON.stringify(found));
        if (!found.ok) throw new Error(`check found ${found.problems.length} problem${found.problems.length === 1 ? "" : "s"}`);
      },
    }),
    defineCommand({
      name: "review",
      summary: "List each problem the check finds with its fixes, and fix or approve one.",
      help: REVIEW_HELP,
      run: review,
    }),
    defineCommand({
      name: "action",
      summary: "List the project's actions, or run one once you say yes.",
      help: `breacan action [<name>] [--yes]\n\nWith no name, lists each action an addon adds. With one, shows what it does and asks before it runs it.\n\n${describeFlags(ACTION_FLAGS)}`,
      run: async ({ args, actions, act }) => {
        const { flags, positionals } = readFlags("action", args, ACTION_FLAGS);
        if (positionals.length > 1) throw new Error(`action: give one action, not ${positionals.join(", ")}`);
        const [name] = positionals;
        if (name === undefined) {
          const listed = actions();
          return console.log(listed.length ? listed.map((each) => `${each.name}  ${each.summary} (${each.addon})`).join("\n") : "no addon adds an action");
        }
        // The confirm step: the person answers on the terminal, or --yes answers for them; with neither, nothing runs.
        const run = await act(name, (summary) => {
          if (flags.yes) return true;
          if (!process.stdin.isTTY) throw new Error(`action: ${name} asks before it runs, and there is no terminal to ask on; give --yes to answer for the person`);
          return /^y(es)?$/i.test(prompt(`${summary} Run ${name}? [y/N]`)?.trim() ?? "");
        });
        console.log(run.ran ? `ran ${name}${run.result ? `: ${run.result}` : ""}` : `did not run ${name}`);
      },
    }),
    defineCommand({
      name: "look",
      summary: "Show each platform's setting, or set how far it follows its design system.",
      help: LOOK_HELP,
      run: look,
    }),
    defineCommand({
      name: "lint",
      summary: "Flag a hand-typed value the theme defines in the files or folders given (default: here).",
      help: `breacan lint [<path>…] [--rules <file>…]\n\n${describeFlags(LINT_FLAGS)}`,
      run: ({ args, rules: addonRules }) => {
        const { flags, positionals } = readFlags("lint", args, LINT_FLAGS);
        const rules = [...addonRules(), ...(flags.rules ?? []).flatMap(loadRules)];
        const found = lint(positionals.length ? positionals : ["."], rules);
        if (found.length) {
          console.log(found.join("\n"));
          throw new Error(`lint found ${found.length} hand-typed value${found.length === 1 ? "" : "s"}`);
        }
      },
    }),
  ],
});
