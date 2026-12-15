// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The golden harness: build a frozen kit with the core and hold its files to the golden. tests/kits/golden/<output>.json
// maps kit → path → sha256, one file for each output part. A byte change needs `bun scripts/golden.mjs` and a PR that says
// why. Used by tests/kits.test.ts and scripts/golden.mjs, so it imports nothing from bun:test.
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { migrateTheme } from "./migrate-theme.ts";

export const root = resolve(import.meta.dir, "..");
/** output → path → sha256, for one kit. */
export type Golden = Record<string, Record<string, string>>;
export interface Kit {
  name: string;
  /** The kit's checkout; undefined when its env var is unset. */
  source: string | undefined;
  /** Top-level entries of the checkout to copy; all of it when unset. */
  inputs?: string[];
  /** Where the Web stylesheet goes, when the checkout has no breacan.config.ts of its own. */
  css?: string;
  /** The addon packages (`@breacan/react-native`) the new core's config lists, when the checkout has no breacan.config.ts of its own. */
  addons?: string[];
}

// Boombox's inputs stay in its private repo: BOOMBOX_DESIGN names a checkout of its `pre-breacan` tag.
export const kits: Kit[] = [
  { name: "tokyo-mono", source: join(root, "tests/kits/tokyo-mono") },
  { name: "tokyo-material", source: join(root, "tests/kits/tokyo-material") },
  { name: "boombox-design", source: process.env.BOOMBOX_DESIGN, inputs: ["design", "preview", "VERSION"], css: "docs/playground/boombox-design.css", addons: ["@breacan/react-native"] },
];

const command = ["bun", join(root, "packages/core/bin/breacan.mjs")];

/** Copy the kit into `dir` and migrate what the checkout lacks: the new project (theme.toml, breacan.config.ts, the
 * core in node_modules) from design/theme.toml. */
export const prepare = (kit: Kit, dir: string) => {
  const source = kit.source!;
  cpSync(source, dir, {
    recursive: true,
    filter: (path) => {
      const rel = relative(source, path);
      return !kit.inputs || rel === "" || kit.inputs.includes(rel.split(sep)[0]);
    },
  });
  if (!existsSync(join(dir, "theme.toml"))) writeFileSync(join(dir, "theme.toml"), migrateTheme(source));
  if (!existsSync(join(dir, "breacan.config.ts")) && kit.css) {
    const names = (kit.addons ?? []).map((addon) => addon.split("/").at(-1)!.replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase()));
    const [folder, stylesheet] = [dirname(kit.css), basename(kit.css)];
    writeFileSync(join(dir, "breacan.config.ts"), [
      `import { defineConfig } from "breacan";`,
      `import web from "breacan/web";`,
      ...(kit.addons ?? []).map((addon, index) => `import ${names[index]} from ${JSON.stringify(addon)};`),
      `export default defineConfig({ addons: [web, ${names.join(", ")}], options: { web: { path: ${JSON.stringify(folder)}, stylesheet: ${JSON.stringify(stylesheet)}, components: false } } });`,
      "",
    ].join("\n"));
  }
  mkdirSync(join(dir, "node_modules"), { recursive: true });
  symlinkSync(join(root, "packages/core"), join(dir, "node_modules/breacan"));
  // Every addon package, linked as npm would install it.
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  for (const addon of readdirSync(join(root, "packages")).filter((name) => name !== "core" && existsSync(join(root, "packages", name, "src/index.ts")))) {
    symlinkSync(join(root, "packages", addon), join(dir, "node_modules/@breacan", addon));
  }
};

const sha = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");

/** Run `breacan build` in the prepared `dir` and return each output's files, path → sha256. Fails on a nonzero exit or
 * any stderr. */
export const build = (kit: Kit, dir: string): Golden => {
  const result = Bun.spawnSync([...command, "build"], { cwd: dir, stderr: "pipe" });
  const stderr = result.stderr.toString();
  if (result.exitCode !== 0 || stderr !== "") throw new Error(`breacan build of ${kit.name} exited ${result.exitCode}: ${stderr}`);
  const { outputs } = JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")) as { outputs: { path: string; output: string }[] };
  const built: Golden = {};
  for (const { path, output } of outputs) (built[output] ??= {})[path] = sha(join(dir, path));
  return built;
};

const folder = join(root, "tests/kits/golden");
const goldenFile = (output: string) => join(folder, `${output}.json`);
const read = (output: string): Record<string, Record<string, string>> => existsSync(goldenFile(output)) ? JSON.parse(readFileSync(goldenFile(output), "utf8")) : {};
const goldenOutputs = () => existsSync(folder) ? readdirSync(folder).filter((name) => name.endsWith(".json")).map((name) => name.slice(0, -5)).sort() : [];

/** The kit's golden: each output's files. */
export const readGolden = (kit: string): Golden => Object.fromEntries(goldenOutputs().flatMap((output) => {
  const files = read(output)[kit];
  return files ? [[output, files]] : [];
}));

/** Replace the kit's golden with `built`; a file left with no kit is removed. */
export const writeGolden = (kit: string, built: Golden) => {
  const sort = <T>(object: Record<string, T>) => Object.fromEntries(Object.entries(object).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  mkdirSync(folder, { recursive: true });
  for (const output of new Set([...goldenOutputs(), ...Object.keys(built)])) {
    const golden = read(output);
    if (built[output]) golden[kit] = sort(built[output]); else delete golden[kit];
    if (Object.keys(golden).length === 0) rmSync(goldenFile(output), { force: true });
    else writeFileSync(goldenFile(output), `${JSON.stringify(sort(golden), null, 2)}\n`);
  }
};
