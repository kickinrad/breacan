// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Runs only the tests that cover a change, leaving the full suite to CI.
//   bun scripts/test-changed.mjs --pre-push   reads git pre-push refs from stdin
//   bun scripts/test-changed.mjs [base]       diffs against base (default: merge-base with origin/main)
//
// A change under `packages/core/` runs `bun test --changed=<base>` on `packages/core` (falling back to all core tests
// except `registry.test.ts` when `--changed` finds no static importers, e.g. CLI entry points). Any other changed
// package under `packages/<name>/` runs that package's tests in parallel. Non-Markdown files outside `packages/`, or a
// base that cannot be diffed, fall back to the full suite (`mise run test`).
import { readFileSync } from "node:fs";

const ZERO = "0".repeat(40);
const args = process.argv.slice(2);
const prePush = args[0] === "--pre-push";
const label = prePush ? "pre-push" : "test-changed";
const workers = process.env.BREACAN_TEST_WORKERS || "4";
const testEnv = { ...process.env, NO_COLOR: "1" };

const git = (...cmd) => {
  const result = Bun.spawnSync(["git", ...cmd], { stderr: "pipe", stdout: "pipe" });
  return result.exitCode === 0 ? result.stdout.toString().trim() : undefined;
};

const runInherit = (cmd, env = testEnv) => {
  const result = Bun.spawnSync(cmd, { env, stdin: "inherit", stdout: "inherit", stderr: "inherit" });
  return result.exitCode ?? 1;
};

const runCoreChanged = (base) => {
  const cmd = ["bun", "test", `--changed=${base}`, `--parallel=${workers}`, "packages/core"];
  const result = Bun.spawnSync(cmd, { env: testEnv, stdout: "pipe", stderr: "pipe" });
  const out = result.stdout.toString();
  const err = result.stderr.toString();
  if (out) process.stdout.write(out);
  if (err) process.stderr.write(err);
  if (result.exitCode !== 0) return result.exitCode ?? 1;
  const combined = `${out}\n${err}`;
  if (combined.includes("no test files are affected") || combined.includes("Ran 0 tests across 0 files")) {
    console.log(`${label}: no core test statically imports the changed file; running core unit tests`);
    return runInherit(["bun", "test", `--parallel=${workers}`, "--path-ignore-patterns=**/registry.test.ts", "packages/core"]);
  }
  return 0;
};

let runFull = false;
const files = [];
const bases = new Set();
const localShas = new Set();

if (prePush) {
  const stdin = readFileSync(0, "utf8");
  for (const raw of stdin.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const [, localSha, , remoteSha] = line.split(/\s+/);
    if (!localSha || localSha === ZERO) continue;
    localShas.add(localSha);
    const base = remoteSha === ZERO ? git("merge-base", "origin/main", localSha) : remoteSha;
    if (!base) { runFull = true; break; }
    const diff = git("diff", "--name-only", base, localSha);
    if (diff === undefined) { runFull = true; break; }
    bases.add(base);
    if (diff) files.push(...diff.split(/\r?\n/).filter(Boolean));
  }
} else {
  const base = args[0] ?? git("merge-base", "origin/main", "HEAD");
  if (!base) {
    runFull = true;
  } else {
    bases.add(base);
    const diff = git("diff", "--name-only", base);
    const untracked = git("ls-files", "--others", "--exclude-standard");
    if (diff === undefined || untracked === undefined) {
      runFull = true;
    } else {
      if (diff) files.push(...diff.split(/\r?\n/).filter(Boolean));
      if (untracked) files.push(...untracked.split(/\r?\n/).filter(Boolean));
    }
  }
}

if (!runFull && files.length === 0) {
  console.log(`${label}: nothing to test`);
  process.exit(0);
}

let coreChanged = false;
const packageDirs = new Set();

if (!runFull) {
  for (const file of files) {
    if (file.startsWith("packages/core/")) {
      coreChanged = true;
    } else if (file.startsWith("packages/")) {
      const pkg = file.split("/")[1];
      if (pkg) packageDirs.add(`packages/${pkg}`);
    } else if (file.endsWith(".md") || file.startsWith("docs/") || file.startsWith("plans/")) {
      // Markdown-only change: no tests required.
    } else {
      runFull = true;
      break;
    }
  }
}

if (runFull) {
  process.exit(runInherit(["mise", "run", "test"], process.env));
}

if (!coreChanged && packageDirs.size === 0) {
  console.log(`${label}: only Markdown changed, no tests`);
  process.exit(0);
}

if (coreChanged) {
  const head = git("rev-parse", "HEAD");
  const singleBase = bases.size === 1 ? [...bases][0] : undefined;
  const pushedIsHead = !prePush || (localShas.size === 1 && head && localShas.has(head));
  const rc = singleBase && pushedIsHead
    ? runCoreChanged(singleBase)
    : runInherit(["bun", "test", `--parallel=${workers}`, "--path-ignore-patterns=**/registry.test.ts", "packages/core"]);
  if (rc !== 0) process.exit(rc);
}

if (packageDirs.size > 0) {
  const dirs = [...packageDirs].sort();
  process.exit(runInherit(["bun", "test", `--parallel=${workers}`, ...dirs]));
}
