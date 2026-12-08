// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Addon checks: each part's `checks`, run once the theme holds, with what they find placed as problems. The core names
// each one (`<addon>/<check>`), mints its id, and gives its approval a state from the store the approval names, so an
// addon never decides that a problem is approved.
import { readFile, realpath } from "node:fs/promises";
import { relative, resolve } from "node:path";
import type { Finding, OptionsOf, OptionsSchema, OutputContext, Problem, ThemeMode } from "./addon.ts";
import { climbs, leaves, realDestination } from "./paths.mjs";
import type { Holder, Project } from "./project.ts";
import { RECEIPT } from "./receipt.mjs";
import { problemId } from "./theme.ts";

// Local, not project.ts's: review imports this module, and project.ts's builtins import review, so a value import loops.
const isTable = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

const FIELDS = ["message", "token", "file", "mode", "platform", "bg", "at", "fix", "approve"];

/**
 * Where a fix or an approval may write `path`: a TOML file in the project, found by where it really is, every link on
 * the way followed (the file's own, or its folder's while it does not exist yet). It is never outside the project, the
 * receipt, or a file the build writes (`written`, paths from the root). It returns the path, or fails naming `where`.
 */
export const writable = async (root: string, written: Set<string>, where: string, path: unknown): Promise<string> => {
  if (typeof path !== "string" || !path.endsWith(".toml")) throw new Error(`${where} file must name a TOML file in the project, not ${JSON.stringify(path)}`);
  return inProject(root, written, where, path);
};

/**
 * `path`, once it holds no `..` and it and where it really is (every link on the way followed) are both inside the
 * project, and neither is the receipt or a file the build writes (`written`). It fails naming `where` otherwise. The real
 * path is taken of the path the readers and writers open, `resolve(root, path)`.
 */
export const inProject = async (root: string, written: Set<string>, where: string, path: string): Promise<string> => {
  const named = relative(root, resolve(root, path));
  if (named === "" || leaves(named)) throw new Error(`${where} file ${path} is outside the project`);
  if (climbs(path)) throw new Error(`${where} file ${path} holds ".."; give the path without it`);
  const real = relative(await realpath(root), await realDestination(resolve(root, path)));
  for (const at of [named, real]) {
    if (at === "" || leaves(at)) throw new Error(`${where} file ${path} ${at === named ? "is" : "leads"} outside the project`);
    if (at === RECEIPT || written.has(at)) throw new Error(`${where} file ${path} ${at === named ? "is" : "leads to"} ${at === RECEIPT ? "the receipt" : "a file the build writes"}`);
  }
  return path;
};

// The value at a dotted key of a TOML table.
const valueAt = (table: unknown, key: string) => key.split(".").reduce<unknown>((node, part) => (isTable(node) ? node[part] : undefined), table);

/**
 * What a store holds for an approval: its reason, once a person gave one for these facts; pending while the key is there
 * with no reason; nothing (open) when it is not there, or its record differs from the finding's, since a reason given for
 * other facts approves nothing.
 */
const stored = async (root: string, file: string, key: string, record: Record<string, string | number>, where: string): Promise<{ why: string } | "pending" | undefined> => {
  let text: string;
  try { text = await readFile(resolve(root, file), "utf8"); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw new Error(`${where}'s approval is stored in ${file}, which cannot be read (${(error as Error).message})`, { cause: error });
  }
  let table: unknown;
  try { table = Bun.TOML.parse(text); }
  catch (error) { throw new Error(`${where}'s approval is stored in ${file}, which is not valid TOML (${(error as Error).message})`, { cause: error }); }
  const entry = valueAt(table, key);
  if (entry === undefined) return undefined;
  if (!isTable(entry)) throw new Error(`${where}'s approval is stored in ${file} at ${key}, which holds ${JSON.stringify(entry)}, not a table of the record and its why`);
  const { why } = entry;
  if (typeof why !== "string" || !why.trim()) return "pending";
  return Object.entries(record).every(([name, value]) => entry[name] === value) ? { why } : undefined;
};

// One finding, held to the contract: a bad one fails, naming the check and the field.
const read = async (finding: unknown, where: string, modes: ThemeMode[], root: string, written: Set<string>): Promise<Finding> => {
  if (!isTable(finding)) throw new Error(`${where} returns a problem that is not an object`);
  for (const key of Object.keys(finding)) if (!FIELDS.includes(key)) throw new Error(`${where} returns a problem with the unknown field "${key}" (fields: ${FIELDS.join(", ")}); the core sets kind and id`);
  const { message, mode, fix, approve } = finding;
  if (typeof message !== "string" || !message.trim()) throw new Error(`${where} returns a problem with no message`);
  for (const key of ["token", "file", "platform", "bg", "at"]) if (finding[key] !== undefined && typeof finding[key] !== "string") throw new Error(`${where} returns a problem whose ${key} is not a string`);
  if (mode !== undefined && !modes.some((each) => each.name === mode)) throw new Error(`${where} returns a problem in the mode ${JSON.stringify(mode)}, which the theme lacks (modes: ${modes.map((each) => each.name).join(", ")})`);
  if (fix !== undefined) {
    if (!isTable(fix) || typeof fix.key !== "string" || !fix.key || typeof fix.value !== "string" || Object.keys(fix).some((key) => !["key", "value", "file"].includes(key))) throw new Error(`${where} returns a fix that is not { key, value, file? }, key and value strings`);
    if (fix.file !== undefined) await writable(root, written, `${where}'s fix`, fix.file);
  }
  if (approve !== undefined) {
    if (!isTable(approve) || typeof approve.key !== "string" || !approve.key || Object.keys(approve).some((key) => !["key", "file", "record"].includes(key))) throw new Error(`${where} returns an approval that is not { key, file, record? }, key the store key its why goes under`);
    await writable(root, written, `${where}'s approval`, approve.file);
    const { record } = approve;
    if (record !== undefined && (!isTable(record) || Object.entries(record).some(([key, value]) => key === "why" || !["string", "number"].includes(typeof value)))) throw new Error(`${where} returns an approval whose record is not a table of strings and numbers without why, which the person gives`);
  }
  return finding as unknown as Finding;
};

/**
 * Every addon check's problems, or those of each part `only` keeps, in addon and part order, and a line for each
 * approved one, which the check names and clears. A check that throws fails the check, naming it. Findings of one check
 * that share a store (file and key) share one approval, which lists every problem it clears.
 */
export const addonProblems = async (
  project: Project, contextFor: (holder: Holder) => OutputContext<OptionsOf<OptionsSchema>>, modes: ThemeMode[], written: Set<string>,
  only: (holder: Holder) => boolean = () => true,
): Promise<{ problems: Problem[]; approved: string[] }> => {
  const problems: Problem[] = [];
  const approved: string[] = [];
  for (const addon of project.addons) {
    // Each part's checks, then an own addon's own (`holders` in project.ts, which this module cannot import).
    for (const part of [...addon.parts, addon].filter(only)) {
      const own = contextFor(part);
      // A design system's checks are about the platforms it draws: with every one of them off, there is nothing to hold.
      if ("kind" in part && part.kind === "base" && part.draws?.length && !Object.keys(own.platforms).length) continue;
      for (const check of part.checks ?? []) {
        const kind = `${addon.name}/${check.name}`;
        const where = `the check ${kind}`;
        // A check runs on every check, so a file it reads is not a build input: its `read` leaves the receipt alone.
        const context = { ...own, read: (path: string) => readFile(resolve(project.root, path), "utf8") };
        const found = await Promise.resolve().then(() => check.run(context)).catch((error) => {
          throw new Error(`${where} failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
        });
        if (!Array.isArray(found)) throw new Error(`${where} must return a list of problems, empty when it passes`);
        // Each problem's id is its place, and `at` within it: two that still match are one place given twice.
        const placed: (Problem & { store?: NonNullable<Finding["approve"]> })[] = [];
        for (const each of found) {
          const { message, approve, at, ...finding } = await read(each, where, modes, project.root, written);
          const problem = { kind, message: `${kind}: ${message}`, ...finding };
          const id = `${problemId(problem, modes[0]?.name)}${at === undefined ? "" : `:${at}`}`;
          if (placed.some((other) => other.id === id)) throw new Error(`${where} returns two problems with the id ${id}; give each its own at${at === undefined ? "" : ` (both have at ${JSON.stringify(at)})`}`);
          placed.push({ id, ...problem, ...(approve && { store: approve }) });
        }
        // One approval per store, as one exception covers a pair: it lists every problem it clears, the first one's id its own.
        const stores = new Map<string, typeof placed>();
        for (const problem of placed) if (problem.store) stores.set(`${problem.store.file}\0${problem.store.key}`, [...(stores.get(`${problem.store.file}\0${problem.store.key}`) ?? []), problem]);
        for (const { store, ...problem } of placed) {
          if (!store) { problems.push(problem); continue; }
          const group = stores.get(`${store.file}\0${store.key}`)!;
          const record = store.record ?? {};
          if (group.some((other) => JSON.stringify(other.store!.record ?? {}) !== JSON.stringify(record))) throw new Error(`${where} returns problems that share the approval ${store.key} in ${store.file} with different records; one approval records one set of facts`);
          const state = await stored(project.root, store.file, store.key, record, where);
          if (typeof state === "object") { approved.push(`approved ${problem.id} in ${store.file} ${store.key}. Why: ${state.why}`); continue; }
          problems.push({ ...problem, approve: { id: group[0]!.id, state: state ?? "open", key: store.key, file: store.file, ...(store.record && { record: store.record }), covers: group.map((each) => each.id) } });
        }
      }
    }
  }
  return { problems, approved };
};
