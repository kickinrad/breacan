// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The core's own addon, the same shape as any other: the tartan base (Tartan, the built-in design system, with its
// renderer and web layer) and the commands. Every project has it, first. It writes no file: the stylesheet is the Web
// output's (breacan/web), which a project lists in its addons. Its options block in the config is `breacan`, and it takes
// no option now; the ones the css output took fail with the line to write.
import { basename, dirname, relative } from "node:path";
import { defineAddon, defineBase, defineCommand } from "./addon.ts";
import { add, ADD_HELP } from "./add.ts";
import { init, INIT_HELP } from "./init.ts";
import { describeFlags, readFlags } from "./cli.ts";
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

// The css output's options, under `breacan` until the Web output took the stylesheet. Each fails with the block to write
// under `web`, from the values the config gives: `path` was the stylesheet's file and `fonts` a folder from the project root,
// where the Web output's `path` is a folder, `stylesheet` a file in it and `fonts` a folder in it.
const OLD_PATH = "src/styles/tokens.css";
const WEB_LINE = 'add web (import web from "breacan/web") to addons';
const webBlock = (given: Record<string, unknown>): string => {
  // A value that is no path names no folder to move, so the line says what each key holds.
  if ((given.path !== undefined && typeof given.path !== "string") || (given.fonts !== undefined && typeof given.fonts !== "string")) return `${WEB_LINE}, and under options write web: { path: "<folder>", stylesheet: "<file in it>", fonts: "<folder in it>" }`;
  const path = typeof given.path === "string" ? given.path : OLD_PATH;
  const folder = dirname(path);
  // A stylesheet named components.css takes the components' stylesheet's place, so the line leaves that one out, as
  // the css output had no components' stylesheet beside it.
  const fields = [`path: ${JSON.stringify(folder)}`, `stylesheet: ${JSON.stringify(basename(path))}`, ...(basename(path) === "components.css" ? ["components: false"] : [])];
  const line = `${WEB_LINE}, and under options write web: { ${fields.join(", ")}`;
  // Fonts the config left at the old default go to the Web output's own default, fonts inside its folder.
  if (typeof given.fonts !== "string") return `${line} }`;
  const inside = relative(folder, given.fonts);
  if (inside === "fonts") return `${line} }`;
  if (inside !== "" && !inside.startsWith("..")) return `${line}, fonts: ${JSON.stringify(inside)} }`;
  // The Web output's fonts folder lies inside its own, so fonts from elsewhere move.
  return `${line} }; the Web output keeps its fonts in a folder inside its path, so they move from ${given.fonts} to ${folder === "." ? "" : `${folder}/`}fonts`;
};

const REMOVED = {
  // css: false left the stylesheet out. With the Web output listed, which wrote only components.css then, the stylesheet
  // is now Web's own file, so keeping Web keeps components.css and adds the stylesheet beside it.
  css: (given: Record<string, unknown>, { addons }: { addons: string[] }) => given.css !== false
    ? `the stylesheet is the Web output's now, so remove css and ${WEB_LINE}`
    : addons.includes("web")
      ? "remove css: false and keep web in addons: the Web output writes the stylesheet now too, beside components.css in its folder, options.web.path, which is src/styles unless set (the old Web output's was ports/web)"
      : "the core writes no stylesheet unless a project lists the Web output, so remove css: false and leave breacan/web out of addons",
  path: (given: Record<string, unknown>) => `the stylesheet is the Web output's now; move it: ${webBlock(given)}`,
  fonts: (given: Record<string, unknown>) => `the fonts are the Web output's now; move them: ${webBlock(given)}`,
  fontsFrom: 'it only fed a usage line, which is gone; remove it, and import fonts.css in your own stylesheet with a path from its folder, such as @import "./fonts/fonts.css";',
};

export const builtins = defineAddon({
  name: "breacan",
  parts: [
    // Tartan is the root every design system starts from, not a system a theme declares (`system` stays unset), and it
    // draws every platform, so a platform whose system has no renderer of its own is drawn, and no output need be installed.
    // It carries the `breacan` block's removed options, since the core has no output to carry them.
    defineBase({ name: "tartan", modes: { default: "light" }, tokens: ({ scheme }) => ({ tokens: tartanTokens(scheme), mapping }), draws: ["web", "ios", "android"], render: renderTartan, webLayer: tartanLayer, removed: REMOVED }),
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
      name: "blend",
      summary: "Show each platform's blend, or set how much of its design system it mixes in.",
      help: BLEND_HELP,
      run: blend,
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
