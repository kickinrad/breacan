// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The core's own addon, the same shape as any other: the tartan base (Tartan, the built-in design system, with its
// renderer and web layer) and the commands. Every project has it, first. It writes no file: the stylesheet is the Web
// output's (breacan/web), which a project lists in its addons. It takes no options.
import { defineAddon, defineBase, defineCommand } from "./addon.ts";
import { add, ADD_HELP } from "./add.ts";
import { init, INIT_HELP } from "./init.ts";
import { describeFlags, readFlags, readOnlyFlags, UsageError } from "./cli.ts";
import { lint } from "./lint.ts";
import { blend, BLEND_HELP } from "./blend.ts";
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
  rules: { type: "string", multiple: true, value: "file", description: "A data rules file an addon wrote, such as a coding-agent addon's breacan.rules.json. Repeat it for each file." },
} as const;

export const builtins = defineAddon({
  name: "breacan",
  parts: [
    // Tartan is the root every design system starts from, not a system a theme declares (`system` stays unset), and it
    // draws every platform, so a platform whose system has no renderer of its own is drawn, and no output need be installed.
    defineBase({ name: "tartan", modes: { default: "light" }, tokens: ({ scheme }) => ({ tokens: tartanTokens(scheme), mapping }), draws: ["web", "ios", "android"], render: renderTartan, webLayer: tartanLayer }),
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
      help: `breacan build\n\nBuild every output from theme.toml and write ${RECEIPT}.\n\nExamples:\n  breacan build`,
      run: async ({ args, build }) => {
        readOnlyFlags("build", args, {});
        for (const { path } of await build()) console.log(`wrote ${path}`);
        console.log(`wrote ${RECEIPT}`);
      },
    }),
    defineCommand({
      name: "check",
      summary: "Fail when an output or input differs from breacan.receipt.json.",
      help: `breacan check [--json]\n\n${describeFlags(CHECK_FLAGS)}\n\nExamples:\n  breacan check\n  breacan check --json`,
      run: async ({ args, check, report }) => {
        const flags = readOnlyFlags("check", args, CHECK_FLAGS);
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
      help: `breacan action [<name>] [--yes]\n\nWith no name, lists each action an addon adds. With one, shows what it does and asks before it runs it.\n\n${describeFlags(ACTION_FLAGS)}\n\nExamples:\n  breacan action\n  breacan action publish --yes`,
      run: async ({ args, actions, act }) => {
        const { flags, positionals } = readFlags("action", args, ACTION_FLAGS);
        if (positionals.length > 1) throw new UsageError(`action: give one action, not ${positionals.join(", ")}`);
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
      name: "blend",
      summary: "Show each platform's blend, or set how much of its design system it mixes in.",
      help: BLEND_HELP,
      run: blend,
    }),
    defineCommand({
      name: "lint",
      summary: "Flag a hand-typed value the theme defines in the files or folders given (default: here).",
      help: `breacan lint [<path>…] [--rules <file>…]\n\n${describeFlags(LINT_FLAGS)}\n\nExamples:\n  breacan lint src\n  breacan lint --rules plugins/acme/skills/acme/references/breacan.rules.json src`,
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
