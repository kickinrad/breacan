// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The first two acceptance checks, run as a user would from an empty folder, against a local registry that holds
// the workspace packages (scripts/local-registry.mjs). It needs the network once, for Verdaccio and for the
// packages the core depends on; it never publishes to npm. The studio, design-md and tailwind packages are still
// stubs, so init and add wire them but they build no files of their own.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startRegistry } from "../../../scripts/local-registry.mjs";

// The registry publishes a package as it is once it has an entry point, and as a stub until then.
const tailwind = JSON.parse(readFileSync(join(import.meta.dir, "../../tailwind/package.json"), "utf8"));
const tailwindIsReal = Boolean(tailwind.exports || tailwind.main);
if (!tailwindIsReal) test.todo("add tailwind builds its file (waiting on #189, the real @breacan/tailwind)");

let registry: Awaited<ReturnType<typeof startRegistry>>;
const dirs: string[] = [];
beforeAll(async () => { registry = await startRegistry(); }, 240_000);
afterAll(() => {
  registry?.stop();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

// `bunx breacan@latest`, because a breacan on the PATH would answer a bare `bunx breacan` first.
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bunx", "breacan@latest", ...args], { cwd: dir, env: registry.env });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};

test("init sets up an empty folder, and check passes; add tailwind wires its package", () => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-registry-project-"));
  dirs.push(dir);
  const init = breacan(dir, "init", "--seed", "#3b5bdb", "--yes");
  expect(init.stderr).not.toContain("error");
  expect(init.exitCode).toBe(0);
  const name = dir.split("/").pop();
  expect(init.stdout).toContain("installed breacan, @breacan/studio, @breacan/design-md");
  for (const file of ["package.json", "bun.lock", "breacan.receipt.json"]) expect(init.stdout.split("\n")).toContain(`wrote ${file}`);
  for (const line of ["wrote theme.toml", "wrote breacan.config.ts", "wrote src/styles/tokens.css", `wrote ports/tokens/${name}.tokens.json`, `wrote ports/tokens/${name}.resolver.json`]) expect(init.stdout).toContain(line);
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe(`name = "${name}"\nbase = "scheme"\n`);
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  expect(config).toContain("addons: [scheme, dtcg, studio, designMd]");
  expect(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).devDependencies).toHaveProperty(["@breacan/design-md"]);
  expect(JSON.parse(readFileSync(join(dir, `ports/tokens/${name}.tokens.json`), "utf8")).color.accent.default.$value.hex).toMatch(/^#[0-9a-f]{6}$/);
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0 });
  expect(breacan(dir, "init", "--yes").stderr).toContain("already has theme.toml");

  const added = breacan(dir, "add", "tailwind");
  expect(added.stderr).not.toContain("error");
  expect(added.exitCode).toBe(0);
  expect(added.stdout).toContain("added @breacan/tailwind to breacan.config.ts");
  expect(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).devDependencies).toHaveProperty(["@breacan/tailwind"]);
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain("addons: [scheme, dtcg, studio, designMd, tailwind]");
  // A stub has no parts, so the build writes nothing of tailwind's own; the real package writes its file.
  if (tailwindIsReal) expect(added.stdout).toMatch(/wrote .*tailwind/i);
  else expect(added.stdout).not.toMatch(/wrote .*tailwind/i);
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0 });

  // A misspelled option fails, lists the known ones, and leaves the config as it was.
  const before = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  writeFileSync(join(dir, "breacan.config.ts"), before.replace("seed:", "sed:"));
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 1, stderr: expect.stringContaining('scheme: unknown option "sed"; the known options are seed, file, dark') });
  writeFileSync(join(dir, "breacan.config.ts"), before);
  const refused = breacan(dir, "add", "scheme", "--option", "sed=#000000");
  expect(refused.stderr).toContain('scheme: unknown option "sed"; the known options are seed, file, dark');
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(before);
}, 240_000);
