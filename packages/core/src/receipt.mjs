// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The receipt: breacan.receipt.json, written by each build, holds the sha256 of every input the build read and every
// file it wrote. `breacan check` holds the working tree to it: an input changed since the build, or an output edited
// by hand, fails naming the file. A newer engine that would write different bytes does not fail a check; the next
// build takes it.
import { createHash } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { headerProblem } from "./header.mjs";

export const RECEIPT = "breacan.receipt.json";
// The file a build holds, with its process id, while it writes the outputs and the receipt: a check or a read of the
// tree that sees it says a build is running, instead of reporting the half-written tree as edited by hand.
export const LOCK = ".breacan.lock";

/** The tree no longer matches the receipt: `stale` lists each file that differs, or the receipt itself, as `{ file, message }`. */
export class Stale extends Error {
  constructor(stale) {
    super(stale.map((each) => each.message).join("\n"));
    this.stale = stale;
  }
}
const one = (file, message) => new Stale([{ file, message }]);

const sha = (text) => createHash("sha256").update(text).digest("hex");
const rel = (path) => relative(".", resolve(path)).split("\\").join("/");
const sorted = (entries) => Object.fromEntries(entries.sort(([a], [b]) => a.localeCompare(b)));
const readOrUndefined = async (path) => {
  try { return await readFile(path); }
  catch (error) { if (error.code === "ENOENT") return undefined; throw error; }
};

// The receipt's text for a build: `inputs` are paths, `outputs` the files as written, `header` says which carry the
// generated header the check holds them to, `contrast` lists the theme's exceptions to a contrast floor and `lowered`
// the kit pairs it lowers, so none is silent. `owner` names the output that wrote a file, and `writers` lists every
// output that ran, so a reader can tell an output that wrote nothing from one the build never ran.
export const receipt = async ({ engine, inputs, outputs, header, owner, writers, contrast = [], lowered = [] }) => {
  const written = new Set(outputs.map((output) => rel(output.path)));
  const read = [...new Set(inputs.filter(Boolean).map(rel))].filter((path) => !written.has(path) && path !== RECEIPT);
  const hashed = await Promise.all(read.map(async (path) => [path, (await readOrUndefined(path)) ?? ""]));
  // Lists of { path, sha256 }, not path-to-digest maps: a path such as "tokens.json" beside a digest reads to secret
  // scanners (gitleaks' generic-api-key) as a key and its value, and would block every consumer's commit.
  const byPath = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  return `${JSON.stringify({
    engine,
    writers,
    inputs: hashed.filter(([, text]) => text !== "").map(([path, text]) => ({ path, sha256: sha(text) })).sort(byPath),
    outputs: outputs.map((output) => ({ path: rel(output.path), sha256: sha(output.content), ...(header(output) && { header: true }), output: owner(output) })).sort(byPath),
    ...(contrast.length && { contrast }),
    ...(lowered.length && { lowered }),
  }, null, 2)}\n`;
};

const isMap = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
// A receipt's lists as path-keyed maps; anything else is no receipt.
const asMap = (list, value) => Array.isArray(list) && list.every((entry) => isMap(entry) && typeof entry.path === "string")
  ? Object.fromEntries(list.map((entry) => [entry.path, value(entry)])) : undefined;

export const readReceipt = async () => {
  const text = await readOrUndefined(RECEIPT);
  if (text === undefined) return undefined;
  let held;
  try { held = JSON.parse(text); }
  catch (error) { throw one(RECEIPT, `${RECEIPT} is not valid JSON (${error.message}); run breacan build`); }
  if (!isMap(held)) return held;
  return { ...held, inputs: asMap(held.inputs, (entry) => entry.sha256), outputs: asMap(held.outputs, ({ path, ...entry }) => entry) };
};

// The outputs the last build wrote that this one does not (`written`), which are still on disk: each with whether it
// was edited since, so a build removes only a file it can prove it wrote. A path outside the project is never one.
export const staleOutputs = async (held, written) => {
  if (!isMap(held) || !isMap(held.outputs)) return [];
  const now = new Set(written.map(rel));
  const stale = [];
  for (const [path, entry] of Object.entries(held.outputs)) {
    // Only a file inside the project, as the path resolves: `src/../../x` is outside it.
    const at = rel(path);
    if (now.has(at) || at === "" || at.startsWith("..") || isAbsolute(at)) continue;
    const text = await readOrUndefined(at);
    if (text !== undefined) stale.push({ path: at, edited: !isMap(entry) || sha(text) !== entry.sha256 });
  }
  return stale;
};

const alive = (pid) => {
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code === "EPERM"; }
};

/** The process id of the build now writing, or undefined when none is. A lock whose process is gone is cleared. */
export const building = async () => {
  const text = await readOrUndefined(LOCK);
  if (text === undefined) return undefined;
  const pid = Number.parseInt(text.toString(), 10);
  if (Number.isInteger(pid) && pid > 0 && alive(pid)) return pid;
  // Not a live build's: a crashed one, or a lock being written. Clear it only when it is still the same file.
  if (text.toString() === ((await readOrUndefined(LOCK)) ?? "").toString()) await unlink(LOCK).catch(() => {});
  return undefined;
};

/** Takes the lock for this process, and returns the function that gives it back. It fails when a build is running. */
export const hold = async () => {
  for (let attempt = 0; ; attempt++) {
    try {
      await writeFile(LOCK, String(process.pid), { flag: "wx" });
      return () => unlink(LOCK).catch(() => {});
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      const pid = await building();
      if (pid !== undefined) throw new Error(`a build is running (process ${pid}); wait for it, then build again`);
      if (attempt > 2) throw error;
    }
  }
};

// What differs on disk from the receipt, reading no addon code: each input gone or changed since the build, then each
// output missing, without its header or edited by hand. With `only`, the outputs in that set; an output outside it is
// not read.
export const drift = async (held, only) => {
  const found = [];
  for (const [path, hash] of Object.entries(held.inputs)) {
    const text = await readOrUndefined(path).catch((error) => error);
    if (text instanceof Error) found.push({ file: path, message: `${path} cannot be read (${text.message})` });
    else if (text === undefined) found.push({ file: path, message: `${path} is gone since the last build; run breacan build` });
    else if (sha(text) !== hash) found.push({ file: path, message: `${path} changed since the last build; run breacan build` });
  }
  for (const [path, { sha256, header }] of Object.entries(held.outputs)) {
    if (only && !only.has(path)) continue;
    const text = await readOrUndefined(path).catch((error) => error);
    const unheaded = text !== undefined && !(text instanceof Error) && header && headerProblem(path, text.toString());
    if (text instanceof Error) found.push({ file: path, message: `${path} cannot be read (${text.message})` });
    else if (text === undefined) found.push({ file: path, message: `${path} is missing; run breacan build` });
    else if (unheaded) found.push({ file: path, message: unheaded });
    else if (sha(text) !== sha256) found.push({ file: path, message: `${path} was edited by hand; change the kit's inputs and run breacan build` });
  }
  return found;
};

// Holds the tree to the receipt. `candidates` are the input files that exist now, so a new one is caught too;
// `written` are the paths this build writes, which must be exactly the receipt's outputs.
export const checkReceipt = async (held, candidates, written) => {
  if (!isMap(held) || !isMap(held.inputs) || !isMap(held.outputs) || Object.values(held.outputs).some((entry) => !isMap(entry) || typeof entry.sha256 !== "string")) {
    throw one(RECEIPT, `${RECEIPT} is not a receipt this engine reads; run breacan build`);
  }
  // Every file is checked before any fails, so the error lists each one that differs, once.
  const stale = [];
  const differs = (file, message) => stale.push({ file, message });
  const outputs = new Set(Object.keys(held.outputs));
  const now = new Set(written.map(rel));
  for (const path of [...now].sort()) if (!outputs.has(path)) differs(path, `${path} is not in the receipt; run breacan build`);
  for (const path of [...outputs].sort()) if (!now.has(path)) differs(path, `${path} is in the receipt, but the build no longer writes it; run breacan build`);
  for (const path of [...new Set(candidates.map(rel))].filter((each) => !outputs.has(each) && each !== RECEIPT).sort()) {
    if (!(path in held.inputs)) differs(path, `${path} is new since the last build; run breacan build`);
  }
  stale.push(...await drift(held, now));
  if (stale.length) throw new Stale(stale);
};
