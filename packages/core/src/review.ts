// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan review`: every problem the check finds, each with its ways out. Fix sets the nearest value that passes, edit
// points at the file and key, and approve records an exception with a reason in [contrast.exceptions]. Only a person
// approves: `--yes`, an agent with no person, leaves an approval pending, so the check still fails.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { CommandContext, Problem } from "./addon.ts";
import { describeFlags, readFlags, type FlagSpec } from "./cli.ts";
import { setValue } from "./toml-edit.ts";

export const REVIEW_FLAGS = {
  fix: { type: "string", value: "id", description: "Set the problem's nearest passing value in theme.toml, then build." },
  approve: { type: "string", value: "id", description: "Record the problem's pair as an exception in [contrast.exceptions], then build. It needs --reason." },
  reason: { type: "string", value: "text", description: "Why the approved pair is safe to read below its floor." },
  yes: { type: "boolean", description: "Run with no person to ask, as an agent working alone does: a fix runs, and an approval stays pending." },
} satisfies Record<string, FlagSpec>;
export const REVIEW_HELP = `usage: breacan review [--fix <id> | --approve <id> --reason "…"] [--yes]

Lists every problem breacan check finds, each with its id and the ways out: fix, edit and approve.

${describeFlags(REVIEW_FLAGS)}`;

// An exception's name for a role pair: the paths without `color.` and `.default`, as `on-accent-2-on-accent-2`.
const nameFor = ({ fg, bg }: { fg: string; bg: string }) => [fg, bg].map((path) => path.replace(/^color\./, "").replace(/\.default$/, "").replaceAll(".", "-")).join("-on-");

// Where a problem is edited by hand: the theme.toml key a fix would set, else the file the problem names.
const editOf = (problem: Problem, theme: string | undefined) => {
  if (problem.fix) return `${theme} ${problem.fix.key}, by hand or with the agent`;
  if (problem.kind === "receipt") return `${problem.file} differs from the last build: run breacan build, or undo the edit`;
  if (problem.token) return `${theme}, where ${problem.token} is set, by hand or with the agent`;
  return "the file its message names, by hand or with the agent";
};

// Whether a problem can be approved, and how; a pending exception says it waits for a person.
const approveOf = (problem: Problem) => {
  const how = `breacan review --approve ${problem.id} --reason "…"`;
  if (problem.pair && problem.pending) return `pending: [contrast.exceptions.${problem.exception}] has no why; a person approves it with ${how}`;
  if (problem.pair) return `${how}, which lets ${problem.pair.fg} on ${problem.pair.bg} read ${problem.reads}:1`;
  if (problem.kind === "contrast") return "no exception covers it: it is a required pair, or a component that draws its own colours";
  return "only a contrast pair takes an exception";
};

const listed = (problems: Problem[], theme: string | undefined) => problems.map((problem) => [
  problem.id,
  `  ${problem.message}`,
  `  fix      ${problem.fix ? `breacan review --fix ${problem.id}, which sets ${problem.fix.key} = "${problem.fix.value}"` : "no value passes on its own; edit it"}`,
  `  edit     ${editOf(problem, theme)}`,
  `  approve  ${approveOf(problem)}`,
].join("\n")).join("\n\n");

const find = (problems: Problem[], id: string) => {
  const found = problems.find((problem) => problem.id === id);
  if (!found) throw new Error(`review: there is no problem ${JSON.stringify(id)}; ${problems.length ? `the problems are ${problems.map((each) => each.id).join(", ")}` : "the check finds none"}`);
  return found;
};

// The values to set in theme.toml for an action: a fix's one key, or an approval's exception, its floor the lowest ratio
// the pair reads in any mode or family.
const writesFor = (problems: Problem[], flags: { fix?: string; approve?: string; reason?: string; yes?: boolean }): [string, string | number][] => {
  if (flags.fix !== undefined) {
    const problem = find(problems, flags.fix);
    if (!problem.fix) throw new Error(`review: ${problem.id} has no value that passes on its own; edit it`);
    return [[problem.fix.key, problem.fix.value]];
  }
  const problem = find(problems, flags.approve!);
  if (!problem.pair) throw new Error(`review: ${problem.id} cannot be approved: ${approveOf(problem)}`);
  if (flags.yes) throw new Error(`review: only a person approves, so ${problem.id} stays pending and breacan check still fails; a person runs breacan review --approve ${problem.id} --reason "…" without --yes`);
  const { fg, bg } = problem.pair;
  const same = problems.filter((each) => each.pair?.fg === fg && each.pair.bg === bg);
  const min = Math.min(...same.map((each) => each.reads!));
  const at = `contrast.exceptions.${problem.exception ?? nameFor(problem.pair)}`;
  return [[`${at}.fg`, fg], [`${at}.bg`, bg], [`${at}.min`, min], [`${at}.why`, flags.reason!.trim()]];
};

export const review = async (context: CommandContext<Record<string, unknown>>) => {
  const { flags } = readFlags("review", context.args, REVIEW_FLAGS);
  if (flags.fix !== undefined && flags.approve !== undefined) throw new Error("review: give --fix or --approve, not both");
  if (flags.reason !== undefined && flags.approve === undefined) throw new Error("review: --reason goes with --approve");
  if (flags.approve !== undefined && !flags.reason?.trim() && !flags.yes) throw new Error(`review: an approval needs a reason: --approve ${flags.approve} --reason "…"`);
  // A theme.toml that does not read has only its build problem to list, which names the file itself.
  const theme = await context.theme().then((layers) => layers.file, () => undefined);
  if (flags.fix !== undefined || flags.approve !== undefined) {
    const writes = writesFor((await context.report()).problems, flags);
    // A problem with a fix or a pair comes from a theme that reads.
    const path = resolve(context.root, theme!);
    let text = await readFile(path, "utf8");
    for (const [key, value] of writes) text = setValue(text, key, value);
    await writeFile(path, text);
    console.log(writes.map(([key, value]) => `set ${key} = ${JSON.stringify(value)} in ${theme}`).join("\n"));
    // A build that still fails leaves its problems to the list below.
    await context.build().catch(() => undefined);
  }
  const { problems } = await context.report();
  if (!problems.length) return console.log("nothing to review: breacan check passes");
  console.log(listed(problems, theme));
  throw new Error(`review: ${problems.length} problem${problems.length === 1 ? "" : "s"} to resolve`);
};
