// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan review`: every problem the check finds, each with its ways out. Fix sets the value its problem names, edit
// points at the file and key, and approve records the reason under the approval's store key: a contrast pair's in
// [contrast.exceptions], an addon check's in the file it names. Only a person approves: with `--yes`, an agent with no
// person, nothing is written, so the approval's state stays as it was and the check still fails.
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { CommandContext, Problem } from "./addon.ts";
import { describeFlags, readOnlyFlags, type FlagSpec, UsageError } from "./cli.ts";
import { writable } from "./checks.ts";
import { setValue } from "./toml-edit.ts";

// A store's text: empty while the file does not exist yet, which the write creates. Any other failure is the file's.
const readStore = (root: string, file: string) => readFile(resolve(root, file), "utf8").catch((error: NodeJS.ErrnoException) => {
  if (error.code === "ENOENT") return "";
  throw new Error(`review: ${file} cannot be read (${error.message})`, { cause: error });
});

export const REVIEW_FLAGS = {
  fix: { type: "string", value: "id", description: "Set the value the problem's fix names, such as its nearest passing colour in theme.toml, then build." },
  approve: { type: "string", value: "id", description: "Record an approval, by the id the listing gives (a role pair's covers it in every mode and family), then build. It needs --reason." },
  reason: { type: "string", value: "text", description: "Why the approved problem is safe to keep." },
  yes: { type: "boolean", description: "Run with no person to ask, as an agent working alone does: a fix runs, and an approval writes nothing, so its state stays as it was." },
} satisfies Record<string, FlagSpec>;
export const REVIEW_HELP = `usage: breacan review [--fix <id> | --approve <id> --reason "…"] [--yes]

Lists every problem breacan check finds, each with its id and the ways out: fix, edit and approve.

${describeFlags(REVIEW_FLAGS)}

Examples:
  breacan review
  breacan review --fix <id>
  breacan review --approve <id> --reason "decorative only, never carries text"`;

// Where a problem is edited by hand: the key a fix would set, else the file the problem names.
const editOf = (problem: Problem, theme: string | undefined) => {
  if (problem.fix) return `${problem.fix.file ?? theme} ${problem.fix.key}, by hand or with the agent`;
  if (problem.kind === "receipt") return `${problem.file} differs from the last build: run breacan build, or undo the edit`;
  if (problem.token && !problem.kind.includes("/")) return `${theme}, where ${problem.token} is set, by hand or with the agent`;
  return `${problem.file ?? "the file its message names"}, by hand or with the agent`;
};

// Whether a problem can be approved, and how: where the reason goes, what it records, and every problem it clears. A
// pending approval says it waits for a person.
const approveOf = (problem: Problem, theme: string | undefined) => {
  if (!problem.approve) return problem.kind === "contrast" ? "no exception covers it: it is a required pair, or a component that draws its own colours" : "its check takes no approval";
  const { id, key, file = theme, record, covers } = problem.approve;
  const how = `breacan review --approve ${id} --reason "…"`;
  // A contrast pair's record says how low it may then read; any other's lists what it records.
  const what = record && typeof record.fg === "string" && typeof record.bg === "string" && typeof record.min === "number" && problem.kind === "contrast"
    ? `lets ${record.fg} on ${record.bg} read down to ${record.min}:1 in every mode and family`
    : `records ${key}${record ? ` (${Object.entries(record).map(([name, value]) => `${name} = ${JSON.stringify(value)}`).join(", ")})` : ""} in ${file}`;
  const reach = `${what}, clearing ${covers.join(", ")}`;
  return problem.approve.state === "pending" ? `pending: [${key}] in ${file} has no why; a person approves it with ${how}, which ${reach}` : `${how}, which ${reach}`;
};

// The fix a problem has: the value it sets and what else moves with a palette entry, or why there is none.
const fixOf = (problem: Problem, theme: string | undefined) => {
  if (problem.fix) {
    const { key, value, file, moves = [] } = problem.fix;
    return `breacan review --fix ${problem.id}, which sets ${key} = "${value}"${file ? ` in ${file}` : ""}${moves.length ? ` and so moves ${moves.join(", ")}` : ""}`;
  }
  if (problem.kind === "contrast") return "no value passes in every mode and family; edit it";
  return `no automatic fix; edit ${problem.file ?? theme ?? "the file its message names"}`;
};

const listed = (problems: Problem[], theme: string | undefined) => problems.map((problem) => [
  problem.id,
  `  ${problem.message}`,
  `  fix      ${fixOf(problem, theme)}`,
  `  edit     ${editOf(problem, theme)}`,
  `  approve  ${approveOf(problem, theme)}`,
].join("\n")).join("\n\n");

const find = (problems: Problem[], id: string) => {
  const found = problems.find((problem) => problem.id === id);
  if (!found) throw new UsageError(`review: there is no problem ${JSON.stringify(id)}; ${problems.length ? `the problems are ${problems.map((each) => each.id).join(", ")}` : "the check finds none"}`);
  return found;
};

// The file to write and the values to set in it: a fix's one key, or an approval's record and then its reason.
const writesFor = (problems: Problem[], flags: { fix?: string; approve?: string; reason?: string; yes?: boolean }, theme: string): { file: string; writes: [string, string | number][] } => {
  if (flags.fix !== undefined) {
    const problem = find(problems, flags.fix);
    if (!problem.fix) throw new Error(`review: ${problem.id} has ${problem.kind === "contrast" ? "no value that passes in every mode and family" : "no automatic fix"}; edit it`);
    return { file: problem.fix.file ?? theme, writes: [[problem.fix.key, problem.fix.value]] };
  }
  // An approval names its own id, so it covers no more than the listing shows.
  const asked = flags.approve!;
  const problem = problems.find((each) => each.approve?.id === asked);
  if (!problem) {
    const named = problems.find((each) => each.id === asked);
    if (named?.approve) throw new Error(`review: an approval names its ${named.kind === "contrast" ? "pair" : "id"}: ${named.id} is covered by ${named.approve.id}, which also clears ${named.approve.covers.filter((id) => id !== named.id).join(", ") || "nothing else"}`);
    if (named) throw new Error(`review: ${named.id} cannot be approved: ${approveOf(named, theme)}`);
    const ids = [...new Set(problems.flatMap((each) => (each.approve ? [each.approve.id] : [])))];
    throw new UsageError(`review: there is no approval ${JSON.stringify(asked)}; ${ids.length ? `the approvals are ${ids.join(", ")}` : "no problem takes an approval"}`);
  }
  const { id, key, file = theme, record = {} } = problem.approve!;
  if (flags.yes) throw new Error(`review: only a person approves, so nothing was written for ${id} and breacan check still fails; a person runs breacan review --approve ${id} --reason "…" without --yes`);
  return { file, writes: [...Object.entries(record).map(([name, value]): [string, string | number] => [`${key}.${name}`, value]), [`${key}.why`, flags.reason!.trim()]] };
};

/** What one write of review asks for: a fix or an approval by id, and an approval's reason. */
export interface ReviewChoice { fix?: string; approve?: string; reason?: string; yes?: boolean }

/**
 * Writes one fix or one approval, the same write `breacan review` makes and studio asks for, and returns the lines it
 * set. It builds nothing: the caller builds, so each says its own failure. An approval is a person's answer, so with
 * `yes` it writes nothing and fails.
 */
export const applyReview = async (context: CommandContext<Record<string, unknown>>, choice: ReviewChoice): Promise<string[]> => {
  if (choice.fix !== undefined && choice.approve !== undefined) throw new UsageError("review: give --fix or --approve, not both");
  if (choice.reason !== undefined && choice.approve === undefined) throw new UsageError("review: --reason goes with --approve");
  if (choice.approve !== undefined && !choice.reason?.trim() && !choice.yes) throw new UsageError(`review: an approval needs a reason: --approve ${choice.approve} --reason "…"`);
  // A theme.toml that does not read has only its build problem to list, which names the file itself.
  const theme = await context.theme().then((layers) => layers.file, () => undefined);
  if (theme === undefined) {
    const failed = (await context.report()).problems.find((problem) => problem.kind === "build");
    throw new Error(`review: nothing was written, since the theme does not read: ${failed?.message ?? "run breacan check"}`);
  }
  // The text is read before the report, so a change made while it runs (studio, an editor, an input) shows as a
  // conflict. An addon's store, which no build or editor writes, is read once the report names it.
  // shortcut: a change in the moment between that last read and the write is not caught; lock the file when two
  // writers share a project.
  const own = await readFile(resolve(context.root, theme), "utf8");
  const { file, writes } = writesFor((await context.report()).problems, choice, theme);
  // An addon's store is checked where it really is, at the write: a link there may lead out of the project or onto an output.
  if (file !== theme) await writable(context.root, new Set((await context.outputs()).flatMap((each) => each.files ?? [])), "review: the", file);
  // A check's key is the addon's own claim, so one under the theme's old table is refused before anything is written.
  const read = file === theme ? own : await readStore(context.root, file);
  let text = read;
  for (const [key, value] of writes) text = setValue(text, key, value, file);
  if (await readStore(context.root, file) !== read) throw new Error(`review: ${file} changed while review read it, so nothing was written; run breacan review again`);
  await writeFile(resolve(context.root, file), text);
  return writes.map(([key, value]) => `set ${key} = ${JSON.stringify(value)} in ${file}`);
};

export const review = async (context: CommandContext<Record<string, unknown>>) => {
  const flags = readOnlyFlags("review", context.args, REVIEW_FLAGS);
  const theme = await context.theme().then((layers) => layers.file, () => undefined);
  if (flags.fix !== undefined || flags.approve !== undefined) {
    console.log((await applyReview(context, flags)).join("\n"));
    // A build that still fails leaves its problems to the list below.
    await context.build().catch(() => undefined);
  } else if (flags.reason !== undefined) throw new UsageError("review: --reason goes with --approve");
  const { problems } = await context.report();
  if (!problems.length) return console.log("nothing to review: breacan check passes");
  console.log(listed(problems, theme));
  throw new Error(`review: ${problems.length} problem${problems.length === 1 ? "" : "s"} to resolve`);
};
