// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Codex output alone through a real build: its manifest, and the whole skill with its references, which it writes
// itself where no other agent shares its folder. tests/agents.test.ts builds it beside the others.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const here = import.meta.dir;
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const THEME = 'name = "ember"\n\n[palette]\nink = "#1a1a2e"\npaper = "#fbf7f0"\nflame = "#b3410c"\n\n[roles]\n"color.surface.default" = "paper"\n"color.text.default" = "ink"\n"color.accent.default" = "flame"\n';
const project = (options = '{ path: "plugins/ember" }', addons = "[web, designMd, codex]") => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-codex-"));
  dirs.push(dir);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(join(here, "../../core"), join(dir, "node_modules/breacan"));
  for (const name of ["codex", "design-md"]) symlinkSync(join(here, "../..", name), join(dir, "node_modules/@breacan", name));
  writeFileSync(join(dir, "theme.toml"), THEME);
  writeFileSync(join(dir, "VERSION"), "2.1.0\n");
  writeFileSync(join(dir, "breacan.config.ts"), `import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport designMd from "@breacan/design-md";\nimport codex from "@breacan/codex";\nexport default defineConfig({ paths: { version: "VERSION" }, addons: ${addons}, options: { "@breacan/codex": ${options} } });\n`);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(here, "../../core/bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const at = (dir: string, path: string) => readFileSync(join(dir, "plugins/ember", path), "utf8");

test("writes Codex's manifest with its own fields, the starter skill and every reference, and the check passes", () => {
  const dir = project('{ path: "plugins/ember", author: "Wils", repository: "https://example.com/ember" }');
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 0, stderr: "" });
  expect(JSON.parse(at(dir, ".codex-plugin/plugin.json"))).toEqual({
    name: "ember", description: "Build UI on the ember theme: its rules, components and token names.",
    author: { name: "Wils" }, repository: "https://example.com/ember", keywords: ["ember", "design-system", "ui"], version: "2.1.0", skills: "./skills/",
  });
  expect([".claude-plugin", ".codex-plugin", ".antigravity-plugin"].filter((each) => existsSync(join(dir, "plugins/ember", each)))).toEqual([".codex-plugin"]);
  expect(at(dir, "skills/ember/SKILL.md")).toContain("breacan lint --rules");
  for (const file of ["index.md", "components.md", "DESIGN.md", "breacan.rules.json", "theme.toml"]) expect(existsSync(join(dir, "plugins/ember/skills/ember/references", file)), file).toBe(true);
  expect(at(dir, "skills/ember/references/DESIGN.md")).toBe(readFileSync(join(dir, "DESIGN.md"), "utf8"));
  expect(existsSync(join(dir, "plugins/ember/claude-design"))).toBe(false);
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0, stderr: "" });
});

test("Codex fails by name without design-md, with a blank description, or with ownSkill and no SKILL.md", () => {
  expect(breacan(project(undefined, "[codex]"), "build").stderr).toContain('output codex asks for the output "design-md", which this project lacks');
  expect(breacan(project('{ path: "plugins/ember", description: " " }'), "build").stderr).toContain("codex's description must be a non-empty string");
  expect(breacan(project('{ path: "plugins/ember", ownSkill: true }'), "build").stderr).toContain("codex: ownSkill is true but plugins/ember/skills/ember/SKILL.md does not exist");
});
