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
import { readTheme, type Theme } from "./theme.ts";
import { setValue } from "./toml-edit.ts";

export const REVIEW_FLAGS = {
  fix: { type: "string", value: "id", description: "Set the problem's nearest passing value in theme.toml, then build." },
  approve: { type: "string", value: "pair", description: "Record a role pair, by the pair id the listing gives, as an exception in [contrast.exceptions] in every mode and family, then build. It needs --reason." },
  reason: { type: "string", value: "text", description: "Why the approved pair is safe to read below its floor." },
  yes: { type: "boolean", description: "Run with no person to ask, as an agent working alone does: a fix runs, and an approval stays pending." },
} satisfies Record<string, FlagSpec>;
export const REVIEW_HELP = `usage: breacan review [--fix <id> | --approve <pair> --reason "…"] [--yes]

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

// Whether a problem can be approved, and how. An approval is of the role pair, in every mode and family, so it says
// how low the pair may then read and every problem it clears. A pending exception says it waits for a person.
const approveOf = (problem: Problem) => {
  if (!problem.pair) return problem.kind === "contrast" ? "no exception covers it: it is a required pair, or a component that draws its own colours" : "only a contrast pair takes an exception";
  const { id, fg, bg, min, covers } = problem.pair;
  const how = `breacan review --approve ${id} --reason "…"`;
  const reach = `lets ${fg} on ${bg} read down to ${min}:1 in every mode and family, clearing ${covers.join(", ")}`;
  return problem.pending ? `pending: [contrast.exceptions.${problem.exception}] has no why; a person approves it with ${how}, which ${reach}` : `${how}, which ${reach}`;
};

// The fix a problem has: the value it sets and what else moves with a palette entry, or why there is none.
const fixOf = (problem: Problem, theme: string | undefined) => {
  if (problem.fix) {
    const { key, value, moves = [] } = problem.fix;
    return `breacan review --fix ${problem.id}, which sets ${key} = "${value}"${moves.length ? ` and so moves ${moves.join(", ")}` : ""}`;
  }
  if (problem.kind === "contrast") return "no value passes in every mode and family; edit it";
  return `no automatic fix; edit ${problem.file ?? theme ?? "the file its message names"}`;
};

const listed = (problems: Problem[], theme: string | undefined) => problems.map((problem) => [
  problem.id,
  `  ${problem.message}`,
  `  fix      ${fixOf(problem, theme)}`,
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
const writesFor = (problems: Problem[], flags: { fix?: string; approve?: string; reason?: string; yes?: boolean }, exceptions: Theme["contrast"] = {}): [string, string | number][] => {
  if (flags.fix !== undefined) {
    const problem = find(problems, flags.fix);
    if (!problem.fix) throw new Error(`review: ${problem.id} has no value that passes in every mode and family; edit it`);
    return [[problem.fix.key, problem.fix.value]];
  }
  // An approval names the pair it records, so it covers no more than the listing shows.
  const asked = flags.approve!;
  const problem = problems.find((each) => each.pair?.id === asked);
  if (!problem) {
    const named = problems.find((each) => each.id === asked);
    if (named?.pair) throw new Error(`review: an approval names its pair: ${named.id} is covered by ${named.pair.id}, which also clears ${named.pair.covers.filter((id) => id !== named.id).join(", ") || "nothing else"}`);
    if (named) throw new Error(`review: ${named.id} cannot be approved: ${approveOf(named)}`);
    const pairs = [...new Set(problems.flatMap((each) => (each.pair ? [each.pair.id] : [])))];
    throw new Error(`review: there is no pair ${JSON.stringify(asked)} to approve; ${pairs.length ? `the pairs are ${pairs.join(", ")}` : "no problem takes an approval"}`);
  }
  const { id, fg, bg, min } = problem.pair!;
  if (flags.yes) throw new Error(`review: only a person approves, so ${id} stays pending and breacan check still fails; a person runs breacan review --approve ${id} --reason "…" without --yes`);
  // A new exception takes a name no exception of another pair has, the kits' included, so it replaces none.
  const taken = (name: string) => Object.hasOwn(exceptions, name);
  let name = problem.exception ?? nameFor({ fg, bg });
  for (let n = 2; !problem.exception && taken(name); n++) name = `${nameFor({ fg, bg })}-${n}`;
  const at = `contrast.exceptions.${name}`;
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
    if (theme === undefined) {
      const failed = (await context.report()).problems.find((problem) => problem.kind === "build");
      throw new Error(`review: nothing was written, since the theme does not read: ${failed?.message ?? "run breacan check"}`);
    }
    // The text is read before the report, so a change made while it runs (studio, an editor, an input) shows as a
    // conflict. shortcut: a change in the moment between that last read and the write is not caught; lock the file
    // when two writers share a project.
    const path = resolve(context.root, theme);
    const read = await readFile(path, "utf8");
    const held = await readTheme(context.root, theme, context.parts("base").map((base) => base.name));
    const writes = writesFor((await context.report()).problems, flags, held.contrast);
    let text = read;
    for (const [key, value] of writes) text = setValue(text, key, value);
    if (await readFile(path, "utf8") !== read) throw new Error(`review: ${theme} changed while review read it, so nothing was written; run breacan review again`);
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
