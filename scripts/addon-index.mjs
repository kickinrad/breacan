// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Checks the addon index (index/*.yaml, see index/README.md) and the copy the core bundles.
//   bun scripts/addon-index.mjs           fails on a bad entry or a stale bundle, one line per problem
//   bun scripts/addon-index.mjs --write   rewrites packages/core/src/addon-index.json from the entries
//   --root <dir>                          reads <dir>/index and <dir>/packages/core/src instead of this repo's
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";

export const TYPES = ["official", "verified", "community", "paid"];
const SEGMENT = "[a-z0-9][a-z0-9-]*";
const OFFICIAL = new RegExp(`^@breacan/${SEGMENT}$`);
const COMMUNITY = new RegExp(`^(?:breacan-${SEGMENT}|@(?!breacan/)${SEGMENT}/breacan-${SEGMENT})$`);
const PART = new RegExp(`^(?:input|base|output|command):${SEGMENT}$`);
const FIELDS = ["name", "type", "description", "repository", "parts"];

/** The file an addon's entry lives in: `@breacan/image` is `breacan__image.yaml`. */
export const fileFor = (name) => `${name.replace(/^@/, "").replace("/", "__")}.yaml`;

/** Reads every entry in `dir`. Returns the entries by file and the problems found, each naming its file. */
export const load = (dir) => {
  const entries = [];
  const problems = [];
  for (const file of readdirSync(dir).filter((each) => each.endsWith(".yaml")).sort()) {
    const fail = (message) => problems.push(`${file}: ${message}`);
    let entry;
    try { entry = Bun.YAML.parse(readFileSync(join(dir, file), "utf8")); }
    catch (error) { fail(`not valid YAML (${error.message})`); continue; }
    if (entry === null || typeof entry !== "object" || Array.isArray(entry)) { fail("must be a mapping of name, type, description, repository and parts"); continue; }
    for (const key of FIELDS) if (entry[key] === undefined) fail(`missing "${key}"`);
    for (const key of Object.keys(entry)) if (!FIELDS.includes(key)) fail(`unknown field "${key}"; the fields are ${FIELDS.join(", ")}`);
    for (const key of ["name", "description", "repository"]) if (entry[key] !== undefined && (typeof entry[key] !== "string" || !entry[key].trim())) fail(`"${key}" must be a non-empty string`);
    if (entry.type !== undefined && !TYPES.includes(entry.type)) fail(`unknown type ${JSON.stringify(entry.type)}; the types are ${TYPES.join(", ")}`);
    if (typeof entry.name === "string") {
      const rule = entry.type === "official" ? OFFICIAL : COMMUNITY;
      if (TYPES.includes(entry.type) && !rule.test(entry.name)) {
        fail(entry.type === "official"
          ? `official name ${JSON.stringify(entry.name)} must be @breacan/<name>`
          : `${entry.type} name ${JSON.stringify(entry.name)} must be breacan-<name> or @author/breacan-<name>, and not in the @breacan scope`);
      }
      if (entry.name && file !== fileFor(entry.name)) fail(`is named for ${JSON.stringify(entry.name)}; the file must be ${fileFor(entry.name)}`);
    }
    if (typeof entry.description === "string" && (entry.description.length > 120 || entry.description.includes("\n"))) fail('"description" must be one line of 120 characters or fewer');
    if (typeof entry.repository === "string" && !/^https:\/\/\S+$/.test(entry.repository)) fail('"repository" must be an https:// URL');
    if (entry.parts !== undefined) {
      if (!Array.isArray(entry.parts)) fail('"parts" must be a list, [] for none');
      else {
        for (const part of entry.parts) if (typeof part !== "string" || !PART.test(part)) fail(`part ${JSON.stringify(part)} must be input:<name>, base:<name>, output:<name> or command:<name>`);
        if (new Set(entry.parts).size !== entry.parts.length) fail('"parts" lists a part twice');
      }
    }
    entries.push({ file, entry });
  }
  const seen = new Map();
  for (const { file, entry } of entries) {
    if (typeof entry?.name !== "string") continue;
    if (seen.has(entry.name)) problems.push(`${file}: duplicates ${seen.get(entry.name)}, which is also ${JSON.stringify(entry.name)}`);
    else seen.set(entry.name, file);
  }
  return { entries: entries.map(({ entry }) => entry), problems };
};

/** The bundled copy's text: the entries by name, with fields in a fixed order. */
export const bundle = (entries) => `${JSON.stringify([...entries].sort((a, b) => a.name.localeCompare(b.name)).map((entry) => Object.fromEntries(FIELDS.map((key) => [key, entry[key]]))), null, 2)}\n`;

if (import.meta.main) {
  const at = process.argv.indexOf("--root");
  const root = at > 0 ? resolve(process.argv[at + 1]) : resolve(import.meta.dir, "..");
  const target = join(root, "packages/core/src/addon-index.json");
  const { entries, problems } = load(join(root, "index"));
  if (!problems.length && process.argv.includes("--write")) { writeFileSync(target, bundle(entries)); console.log(`wrote ${basename(target)}: ${entries.length} addons`); }
  else if (!problems.length && readFileSync(target, "utf8") !== bundle(entries)) problems.push(`${target.replace(`${root}/`, "")}: is out of date; run bun scripts/addon-index.mjs --write`);
  if (problems.length) { for (const problem of problems) console.error(problem); process.exit(1); }
  if (!process.argv.includes("--write")) console.log(`index ok: ${entries.length} addons`);
}
