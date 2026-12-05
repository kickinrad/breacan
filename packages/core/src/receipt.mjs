// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The receipt: breacan.receipt.json, written by each build, holds the sha256 of every input the build read and every
// file it wrote. `breacan check` holds the working tree to it: an input changed since the build, or an output edited
// by hand, fails naming the file. A newer engine that would write different bytes does not fail a check; the next
// build takes it.
import { createHash } from "node:crypto";
import { readFile, rename, stat, writeFile } from "node:fs/promises";
import { relative, resolve } from "node:path";
import { leaves } from "./paths.mjs";
import { headerProblem } from "./header.mjs";

export const RECEIPT = "breacan.receipt.json";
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
// A file's bytes, or undefined when it is not there. Only a regular file is read: a pipe or a device would wait forever.
const readOrUndefined = async (path) => {
  try {
    if (!(await stat(path)).isFile()) throw Object.assign(new Error(`${path} is not a regular file`), { code: "ENOTFILE" });
    return await readFile(path);
  } catch (error) { if (error.code === "ENOENT") return undefined; throw error; }
};

// The receipt's text for a build: `inputs` are paths, `outputs` the files as written, `header` says which carry the
// generated header the check holds them to, `contrast` lists the theme's exceptions to a contrast floor and `lowered`
// the kit pairs it lowers, so none is silent. `owner` names the output that wrote a file, and `writers` lists every
// output that ran, so a reader can tell an output that wrote nothing from one the build never ran.
/**
 * @typedef {import("./addon.ts").OutputFile} OutputFile
 * @param {{ engine: string, inputs: (string | undefined)[], outputs: OutputFile[], header: (output: OutputFile) => boolean,
 *   owner: (output: OutputFile) => string | undefined, writers: string[], contrast?: readonly object[], lowered?: readonly object[] }} build
 */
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
    if (now.has(at) || at === "" || leaves(at)) continue;
    const text = await readOrUndefined(at);
    if (text !== undefined) stale.push({ path: at, edited: !isMap(entry) || sha(text) !== entry.sha256 });
  }
  return stale;
};

/** What a reader says of a receipt marked `building`: a build is writing, or the last one stopped before it finished. */
export const BUILDING = "a build is running, or the last one stopped partway; run breacan build";

// Before a build writes any output it marks the receipt `building: true`, the rest as it was (the files and inputs
// the last build held, so a reader that ignores the mark still reads a receipt). The build's last write is the receipt
// without the mark, so a build that stops partway leaves it. A reader that sees it knows the tree may be half written.
export const markBuilding = async () => {
  let held = {};
  // A receipt that is missing has nothing to keep; one that cannot be read fails the build, naming it.
  const text = await readOrUndefined(RECEIPT).catch((error) => { throw new Error(`${RECEIPT} cannot be read (${error.message}); move it, then build`, { cause: error }); });
  try {
    const parsed = JSON.parse(text?.toString() ?? "{}");
    if (isMap(parsed)) held = parsed;
  } catch { /* a receipt that is not JSON has nothing to keep */ }
  await save(`${JSON.stringify({ ...held, building: true }, null, 2)}\n`);
};

/** Writes the receipt whole: to a file of its own, then renamed over it, so a reader never sees half of it. */
export const save = async (text) => {
  const temporary = `${RECEIPT}.${process.pid}.tmp`;
  await writeFile(temporary, text);
  await rename(temporary, RECEIPT);
};

// What differs on disk from the receipt, reading no addon code: each input gone or changed since the build, then each
// output missing, without its header or edited by hand. With `only`, the outputs in that set; an output outside it is
// not read. `known` holds the bytes a build already read of some inputs, by path: those are hashed as read, so the
// check holds the receipt to what the build parsed, and reads none of them again.
const unreadable = (path, error) => (error.code === "ENOTFILE" ? error.message : `${path} cannot be read (${error.message})`);
// Each input gone or changed since the build.
/** @param {any} held @param {Map<string, Uint8Array>} [known] */
const driftedInputs = async (held, known = new Map()) => {
  const found = [];
  const taken = new Map([...known].map(([path, bytes]) => [rel(path), bytes]));
  for (const [path, hash] of Object.entries(held.inputs)) {
    const text = taken.has(path) ? taken.get(path) : await readOrUndefined(path).catch((error) => error);
    if (text instanceof Error) found.push({ file: path, message: unreadable(path, text) });
    else if (text === undefined) found.push({ file: path, message: `${path} is gone since the last build; run breacan build` });
    else if (sha(text) !== hash) found.push({ file: path, message: `${path} changed since the last build; run breacan build` });
  }
  return found;
};
// Each output missing, without its header or edited by hand; with `only`, the outputs in that set.
/** @param {any} held @param {Set<string>} [only] */
const driftedOutputs = async (held, only) => {
  const found = [];
  for (const [path, { sha256, header }] of Object.entries(held.outputs)) {
    if (only && !only.has(path)) continue;
    const text = await readOrUndefined(path).catch((error) => error);
    const unheaded = text !== undefined && !(text instanceof Error) && header && headerProblem(path, text.toString());
    if (text instanceof Error) found.push({ file: path, message: unreadable(path, text) });
    else if (text === undefined) found.push({ file: path, message: `${path} is missing; run breacan build` });
    else if (unheaded) found.push({ file: path, message: unheaded });
    else if (sha(text) !== sha256) found.push({ file: path, message: `${path} was edited by hand; change the kit's inputs and run breacan build` });
  }
  return found;
};
/** @param {any} held @param {Set<string>} [only] @param {Map<string, Uint8Array>} [known] */
export const drift = async (held, only, known) => [...await driftedInputs(held, known), ...await driftedOutputs(held, only)];

/**
 * The tree held to the receipt, in the order a check lists it: `listed`, each output the receipt and this build
 * disagree on, which reads nothing; `inputs`, each input new since the build (of `candidates`, the input files that
 * exist now), gone or changed; `outputs`, each output of `written` missing, without its header or edited by hand.
 * `known` is as `drift` takes it. `read` names the parts read from disk; a part it leaves out is empty.
 * @param {any} held @param {string[]} candidates @param {string[]} written @param {Map<string, Uint8Array>} [known]
 * @param {{ inputs?: boolean, outputs?: boolean }} [read]
 */
export const receiptParts = async (held, candidates, written, known, read = { inputs: true, outputs: true }) => {
  if (!isMap(held) || !isMap(held.inputs) || !isMap(held.outputs) || Object.values(held.outputs).some((entry) => !isMap(entry) || typeof entry.sha256 !== "string")) {
    throw one(RECEIPT, `${RECEIPT} is not a receipt this engine reads; run breacan build`);
  }
  const outputs = new Set(Object.keys(held.outputs));
  const now = new Set(written.map(rel));
  const listed = [
    ...[...now].sort().filter((path) => !outputs.has(path)).map((path) => ({ file: path, message: `${path} is not in the receipt; run breacan build` })),
    ...[...outputs].sort().filter((path) => !now.has(path)).map((path) => ({ file: path, message: `${path} is in the receipt, but the build no longer writes it; run breacan build` })),
  ];
  const added = [...new Set(candidates.map(rel))].filter((each) => !outputs.has(each) && each !== RECEIPT && !(each in held.inputs)).sort()
    .map((path) => ({ file: path, message: `${path} is new since the last build; run breacan build` }));
  return {
    listed,
    inputs: read.inputs ? [...added, ...await driftedInputs(held, known)] : [],
    outputs: read.outputs ? await driftedOutputs(held, now) : [],
  };
};

// Holds the tree to the receipt: every file is checked before any fails, so the error lists each one that differs, once.
/** @param {any} held @param {string[]} candidates @param {string[]} written @param {Map<string, Uint8Array>} [known] */
export const checkReceipt = async (held, candidates, written, known) => {
  const { listed, inputs, outputs } = await receiptParts(held, candidates, written, known);
  const stale = [...listed, ...inputs, ...outputs];
  if (stale.length) throw new Stale(stale);
};
