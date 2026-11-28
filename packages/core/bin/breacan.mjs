#!/usr/bin/env bun

// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The core's command line. Each verb is a command part of the project's addons, the core's own build and check first.
import { commandContext } from "../src/build.ts";
import { builtins } from "../src/builtins.ts";
import { emptyProject, loadProject, partsOf } from "../src/project.ts";

const usage = (commands) => `usage: breacan <command> [options]\n\n${commands.map((each) => `  ${each.name.padEnd(8)}${each.summary}`).join("\n")}\n\nRun breacan <command> --help for a command's options.`;
const fail = (message) => { console.error(`breacan: ${message}`); process.exit(1); };
const helpFlag = (args) => args.includes("--help") || args.includes("-h");

const [verb, ...args] = process.argv.slice(2);
if (verb === undefined || verb === "--help" || verb === "-h") {
  // Help needs no project: outside one it lists the core's commands.
  let commands = partsOf({ addons: [builtins] }, "command");
  try { commands = partsOf(await loadProject(process.cwd()), "command"); } catch {}
  console.log(usage(commands));
} else {
  try {
    // `init` makes the project, so it runs where none exists. Help needs none either.
    const cwd = process.cwd();
    const project = verb === "init" ? emptyProject(cwd) : helpFlag(args) ? await loadProject(cwd).catch(() => emptyProject(cwd)) : await loadProject(cwd);
    const command = partsOf(project, "command").find((each) => each.name === verb);
    if (!command) fail(`unknown command "${verb}"\n${usage(partsOf(project, "command"))}`);
    if (helpFlag(args)) console.log(command.help ?? `usage: breacan ${command.name}\n\n${command.summary}`);
    else {
      process.chdir(project.root);
      await command.run(commandContext(project, command, args));
    }
  } catch (error) { fail(error.message); }
}
