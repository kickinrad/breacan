// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Addon checks: each part's `checks`, run once the theme holds, with what they find placed as problems. The core names
// each one (`<addon>/<check>`), mints its id, and gives its approval a state from the store the approval names, so an
// addon never decides that a problem is approved.
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import type { Finding, OutputContext, Part, Problem, ThemeMode } from "./addon.ts";
import { leaves } from "./paths.mjs";
import { isTable, type Project } from "./project.ts";
import { RECEIPT } from "./receipt.mjs";
import { problemId } from "./theme.ts";

const FIELDS = ["message", "token", "file", "mode", "platform", "bg", "fix", "approve"];

// A file a fix or an approval writes: a TOML file in the project that no build writes.
const writable = (root: string, written: Set<string>, where: string, path: unknown) => {
  if (typeof path !== "string" || !path.endsWith(".toml")) throw new Error(`${where} file must name a TOML file in the project, not ${JSON.stringify(path)}`);
  const at = relative(root, resolve(root, path));
  if (at === "" || leaves(at)) throw new Error(`${where} file ${path} is outside the project`);
  if (at === RECEIPT || written.has(at)) throw new Error(`${where} file ${path} is ${at === RECEIPT ? "the receipt" : "a file the build writes"}`);
  return path;
};

// The value at a dotted key of a TOML table.
const at = (table: unknown, key: string) => key.split(".").reduce<unknown>((node, part) => (isTable(node) ? node[part] : undefined), table);

// What a store holds for an approval: its reason once a person gave one, pending when the key is there with none.
const stored = async (root: string, file: string, key: string, where: string): Promise<{ why: string } | "pending" | undefined> => {
  const path = resolve(root, file);
  if (!existsSync(path)) return undefined;
  let table: unknown;
  try { table = Bun.TOML.parse(await readFile(path, "utf8")); }
  catch (error) { throw new Error(`${where} approval is stored in ${file}, which is not valid TOML (${(error as Error).message})`, { cause: error }); }
  const entry = at(table, key);
  if (entry === undefined) return undefined;
  const why = isTable(entry) ? entry.why : undefined;
  return typeof why === "string" && why.trim() ? { why } : "pending";
};

// One finding, held to the contract: a bad one fails, naming the check and the field.
const read = (finding: unknown, where: string, modes: ThemeMode[], root: string, written: Set<string>): Finding => {
  if (!isTable(finding)) throw new Error(`${where} returns a problem that is not an object`);
  for (const key of Object.keys(finding)) if (!FIELDS.includes(key)) throw new Error(`${where} returns a problem with the unknown field "${key}" (fields: ${FIELDS.join(", ")}); the core sets kind and id`);
  const { message, mode, fix, approve } = finding;
  if (typeof message !== "string" || !message.trim()) throw new Error(`${where} returns a problem with no message`);
  for (const key of ["token", "file", "platform", "bg"]) if (finding[key] !== undefined && typeof finding[key] !== "string") throw new Error(`${where} returns a problem whose ${key} is not a string`);
  if (mode !== undefined && !modes.some((each) => each.name === mode)) throw new Error(`${where} returns a problem in the mode ${JSON.stringify(mode)}, which the theme lacks (modes: ${modes.map((each) => each.name).join(", ")})`);
  if (fix !== undefined) {
    if (!isTable(fix) || typeof fix.key !== "string" || !fix.key || typeof fix.value !== "string" || Object.keys(fix).some((key) => !["key", "value", "file"].includes(key))) throw new Error(`${where} returns a fix that is not { key, value, file? }, key and value strings`);
    if (fix.file !== undefined) writable(root, written, `${where}'s fix`, fix.file);
  }
  if (approve !== undefined) {
    if (!isTable(approve) || typeof approve.key !== "string" || !approve.key || Object.keys(approve).some((key) => !["key", "file", "record"].includes(key))) throw new Error(`${where} returns an approval that is not { key, file, record? }, key the store key its why goes under`);
    writable(root, written, `${where}'s approval`, approve.file);
    const { record } = approve;
    if (record !== undefined && (!isTable(record) || Object.entries(record).some(([key, value]) => key === "why" || !["string", "number"].includes(typeof value)))) throw new Error(`${where} returns an approval whose record is not a table of strings and numbers without why, which the person gives`);
  }
  return finding as unknown as Finding;
};

/**
 * Every addon check's problems, in addon and part order, and a line for each approved one, which the check names and clears. A check that throws
 * fails the check, naming it.
 */
export const addonProblems = async (
  project: Project, contextFor: (part: Part) => OutputContext<Record<string, unknown>>, modes: ThemeMode[], written: Set<string>,
): Promise<{ problems: Problem[]; approved: string[] }> => {
  const problems: Problem[] = [];
  const approved: string[] = [];
  for (const addon of project.addons) {
    for (const part of addon.parts) {
      for (const check of part.checks ?? []) {
        const kind = `${addon.name}/${check.name}`;
        const where = `the check ${kind}`;
        // A check runs on every check, so a file it reads is not a build input: its `read` leaves the receipt alone.
        const context = { ...contextFor(part), read: (path: string) => readFile(resolve(project.root, path), "utf8") };
        const found = await Promise.resolve().then(() => check.run(context)).catch((error) => {
          throw new Error(`${where} failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
        });
        if (!Array.isArray(found)) throw new Error(`${where} must return a list of problems, empty when it passes`);
        // Two problems of one check in one place take `:2`, `:3` and on, in the order the check gives them.
        const taken = new Map<string, number>();
        for (const each of found) {
          const { message, approve, ...finding } = read(each, where, modes, project.root, written);
          const placed = { kind, message: `${kind}: ${message}`, ...finding };
          const first = problemId(placed, modes[0]?.name);
          const seen = (taken.get(first) ?? 0) + 1;
          taken.set(first, seen);
          const id = seen === 1 ? first : `${first}:${seen}`;
          if (!approve) { problems.push({ id, ...placed }); continue; }
          const state = await stored(project.root, approve.file, approve.key, where);
          if (typeof state === "object") { approved.push(`approved ${id} in ${approve.file} ${approve.key}. Why: ${state.why}`); continue; }
          problems.push({ id, ...placed, approve: { id, state: state ?? "open", key: approve.key, file: approve.file, ...(approve.record && { record: approve.record }), covers: [id] } });
        }
      }
    }
  }
  return { problems, approved };
};
