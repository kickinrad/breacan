// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Drift guard: flag a value a consumer hand-typed that the theme defines. Text scanning, line by line, so it reads any
// source file. The built-in rules cover colour, motion, type size, radius, spacing and z-index; an addon adds its own
// through a part's `rules`. The checks follow the static gates of ux-ui-agent-skills (MIT): no hard-coded values.
import { readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import type { LintRule } from "./addon.ts";
import { UsageError } from "./cli.ts";
import { hasHeader } from "./header.mjs";

export const EXTENSIONS = new Set([
  ".css", ".scss", ".yaml", ".yml", ".py", ".js", ".mjs", ".ts", ".jinja", ".html", ".kt", ".kts",
  ".astro", ".tsx", ".jsx", ".vue", ".svelte",
]);
const OWN = /lint: own\s+[^\s*/>-]/; // a reason, not just a comment closer
const NUM = String.raw`(?<![\w.])\d*\.?\d+`;

// Every match of `regex` over the whole text, so a declaration split across lines still matches. A match whose number
// is zero is not a finding, and `keep` drops a match that is not a value.
const pattern = (name: string, regex: RegExp, keep: (text: string, at: number, match: string) => boolean = () => true): LintRule => ({
  name,
  check: (text) => [...text.matchAll(regex)]
    .filter(([match]) => parseFloat(match) !== 0)
    .filter((found) => keep(text, found.index, found[0]))
    .map((found) => ({ index: found.index, value: found[0] })),
});
// A `#abc` that names an element is not a colour: a link or `url(#abc)` reference, or an id selector. A selector is
// unquoted and sits before the next `{`; a quoted or `=`-assigned hex is a value, even before a `{`.
const REFERENCE = /(?:href\s*=\s*|url\(\s*)["']?$/;
const colour = (text: string, at: number) => {
  if (REFERENCE.test(text.slice(Math.max(0, at - 40), at))) return false;
  if (/["'=]\s*$/.test(text.slice(Math.max(0, at - 4), at))) return true;
  return !/^[^{;}]*\{/.test(text.slice(at, at + 200));
};
export const BUILTIN_RULES: LintRule[] = [
  pattern("colour", /(?<!\w)#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![0-9a-zA-Z])/g, colour), // not repo#123
  pattern("colour", /\b(?:rgba?|hsla?)\(\s*\d/g),
  pattern("colour", /\bColor\(\s*0x[0-9a-fA-F]+/g),
  pattern("motion", new RegExp(String.raw`(?<=\b(?:transition|animation)[\w-]*\s*:[^;}]*?)${NUM}m?s\b`, "g")),
  pattern("motion", /cubic-bezier\(/g),
  pattern("motion", /(?<=\btween\(\s*)\d+/g),
  pattern("type size", new RegExp(String.raw`(?<=font-size\s*:\s*)${NUM}px\b`, "g")),
  pattern("type size", /(?<![\w.])\d+(?:\.\d+)?\.sp\b/g),
  pattern("radius", new RegExp(String.raw`(?<=border-radius\s*:[^;}]*?)${NUM}px\b`, "g")),
  pattern("radius", /(?<=RoundedCornerShape\(\s*)\d+(?:\.\d+)?\.dp\b/g),
  pattern("spacing", new RegExp(String.raw`(?<=\b(?:margin|padding|gap|row-gap|column-gap)[\w-]*\s*:[^;}]*?)${NUM}px\b`, "g")),
  pattern("spacing", /(?<=\b(?:padding|spacedBy)\([^)]*?)\d+(?:\.\d+)?\.dp\b/g),
  pattern("z-index", /(?<=z-index\s*:\s*)-?\d+/g),
  pattern("z-index", /(?<=\.zIndex\(\s*)-?\d+/g),
];

// A file, or every file under a directory with a linted extension, skipping hidden folders and node_modules.
const files = (path: string): string[] => {
  let stat;
  try { stat = statSync(path); } catch { throw new UsageError(`${path}: no such file or directory`); }
  if (!stat.isFile()) {
    return [...new Bun.Glob("**/*").scanSync({ cwd: path })].sort()
      .filter((file) => EXTENSIONS.has(extname(file)) && !file.split("/").includes("node_modules")).map((file) => join(path, file));
  }
  return EXTENSIONS.has(extname(path)) ? [path] : [];
};

/** One `path:line: rule: text` string per finding; throws on a missing path. `extra` is the addons' rules. */
export const lint = (paths: string[], extra: LintRule[] = []): string[] => {
  const rules = [...BUILTIN_RULES, ...extra];
  const found: string[] = [];
  for (const file of paths.flatMap(files)) {
    const text = readFileSync(file, "utf8");
    if (hasHeader(text)) continue;
    const lines = text.split("\n");
    const starts = lines.reduce<number[]>((all, line) => [...all, all.at(-1)! + line.length + 1], [0]);
    const hits = rules.filter((rule) => !rule.extensions || rule.extensions.includes(extname(file)))
      .flatMap((rule) => rule.check(text, file).map(({ index, value }) => ({ rule: rule.name, value, line: starts.findLastIndex((start) => start <= index) })))
      .filter(({ line }) => !OWN.test(lines[line]))
      .sort((a, b) => a.line - b.line);
    for (const { rule, value, line } of hits) found.push(`${file}:${line + 1}: ${rule}: ${value.replace(/\(\s+/g, "(").replace(/\s+/g, " ")}`);
  }
  return found;
};
