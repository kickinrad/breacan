#!/usr/bin/env bun

// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The core's command line. Each verb is a command part of the project's addons, the core's own build and check first.
import { buildProblem, commandContext } from "../src/build.ts";
import { builtins } from "../src/builtins.ts";
import { UsageError } from "../src/cli.ts";
import { emptyProject, loadProject, NoProject, partsOf } from "../src/project.ts";

const usage = (commands) => `usage: breacan <command> [options]\n\n${commands.map((each) => `  ${each.name.padEnd(8)}${each.summary}`).join("\n")}\n\nRun breacan <command> --help for a command's options.\n\nExamples:\n  breacan init --from "#3b5bdb" --yes\n  breacan add tailwind\n  breacan check --json`;
const fail = (message) => { console.error(`breacan: ${message}`); process.exit(1); };
// The first example in a command's --help, which a refused command line is answered with.
const exampleOf = (help) => help?.match(/^Examples:\n {2}(.*)$/m)?.[1];
// Help needs no project, so outside one it answers with the core's own commands. Any other failure is shown.
const orEmpty = (cwd) => loadProject(cwd).catch((error) => { if (error instanceof NoProject) return emptyProject(cwd); throw error; });
const helpFlag = (args) => args.includes("--help") || args.includes("-h");

const [verb, ...args] = process.argv.slice(2);
if (verb === undefined || verb === "--help" || verb === "-h") {
  try { console.log(usage(partsOf(await orEmpty(process.cwd()), "command"))); } catch (error) { fail(error.message); }
} else {
  let help;
  try {
    // `init` makes the project, so it runs where none exists. Help needs none either, nor does a bare `add`, which lists
    // the index. Lint reads a data rules file in a folder that only holds source, so it takes a project's addons when
    // there is one and the core's alone when not.
    const cwd = process.cwd();
    // `check --json` answers in JSON even when the project does not load: the failure is its one build problem.
    const json = verb === "check" && args.includes("--json") && !helpFlag(args);
    const loaded = (load) => (json ? load.catch((error) => { console.log(JSON.stringify({ ok: false, problems: [buildProblem(error)] })); process.exit(1); }) : load);
    const project = verb === "init" || (verb === "add" && !args.length) ? emptyProject(cwd) : helpFlag(args) || verb === "lint" ? await orEmpty(cwd) : await loaded(loadProject(cwd));
    const command = partsOf(project, "command").find((each) => each.name === verb);
    if (!command) fail(`unknown command "${verb}"\n${usage(partsOf(project, "command"))}`);
    help = command.help;
    if (helpFlag(args)) console.log(command.help ?? `usage: breacan ${command.name}\n\n${command.summary}`);
    else {
      process.chdir(project.root);
      await command.run(commandContext(project, command, args));
    }
  } catch (error) {
    const example = error instanceof UsageError ? exampleOf(help) : undefined;
    fail(example ? `${error.message}\nexample: ${example}` : error.message);
  }
}
