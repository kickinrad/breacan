// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The agent-plugin output through a real build: the manifest, the skill and its references, the DESIGN.md copy that
// passes design.md lint, and the usage rules `breacan lint` enforces.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { HEADER_LINE } from "../../core/src/header.mjs";

const here = import.meta.dir;
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const THEME = 'name = "ember"\n\n[palette]\nink = "#1a1a2e"\npaper = "#fbf7f0"\nflame = "#b3410c"\n\n[roles]\n"color.surface.default" = "paper"\n"color.text.default" = "ink"\n"color.accent.default" = "flame"\n';
// A project with design-md and the plugin; `options` is the plugin's option block.
const project = (options = '{ path: "plugins/ember" }', addons = "[designMd, agentPlugin]") => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-agent-plugin-"));
  dirs.push(dir);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(join(here, "../../core"), join(dir, "node_modules/breacan"));
  for (const name of ["agent-plugin", "design-md"]) symlinkSync(join(here, "../..", name), join(dir, "node_modules/@breacan", name));
  writeFileSync(join(dir, "theme.toml"), THEME);
  writeFileSync(join(dir, "breacan.config.ts"), `import { defineConfig } from "breacan";\nimport designMd from "@breacan/design-md";\nimport agentPlugin from "@breacan/agent-plugin";\nexport default defineConfig({ addons: ${addons}, options: { "@breacan/agent-plugin": ${options} } });\n`);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(here, "../../core/bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const built = (options?: string) => {
  const dir = project(options);
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 0, stderr: "" });
  return dir;
};
const at = (dir: string, path: string) => readFileSync(join(dir, "plugins/ember", path), "utf8");
const references = "skills/ember/references";

test("builds the manifest, a starter skill and the references, each listed in the index, and the check passes", () => {
  const dir = built('{ path: "plugins/ember", author: "Wils", authorEmail: "w@example.com", repository: "https://example.com/ember" }');
  expect(JSON.parse(at(dir, ".claude-plugin/plugin.json"))).toEqual({
    name: "ember", description: "Build UI on the ember theme: its rules, components and token names.",
    author: { name: "Wils", email: "w@example.com" }, repository: "https://example.com/ember", keywords: ["ember", "design-system", "ui"],
  });
  expect(at(dir, "skills/ember/SKILL.md")).toContain("run `breacan lint` on the files you changed");
  const index = at(dir, `${references}/index.md`);
  for (const file of ["components.md", "DESIGN.md", "theme.toml"]) expect(index).toContain(`[${file}](${file})`);
  expect(at(dir, `${references}/components.md`)).toContain("| button | Starts an action.");
  expect(at(dir, `${references}/components.md`)).toContain("https://m3.material.io/components/buttons/overview");
  expect(at(dir, `${references}/theme.toml`).split("\n")[0]).toMatch(HEADER_LINE);
  expect(at(dir, `${references}/theme.toml`)).toContain(THEME);
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0, stderr: "" });
});

test("the plugin's DESIGN.md is the design-md output's, and passes design.md lint with no errors or warnings", () => {
  const dir = built();
  expect(at(dir, `${references}/DESIGN.md`)).toBe(readFileSync(join(dir, "DESIGN.md"), "utf8"));
  const result = Bun.spawnSync([join(here, "../../../node_modules/.bin/design.md"), "lint", join(dir, "plugins/ember", references, "DESIGN.md")], { stderr: "pipe" });
  expect(JSON.parse(result.stdout.toString()).summary).toMatchObject({ errors: 0, warnings: 0 });
});

test("ownSkill leaves the theme's SKILL.md alone, and fails when there is none", () => {
  const dir = project('{ path: "plugins/ember", ownSkill: true }');
  const missing = breacan(dir, "build");
  expect(missing.exitCode).not.toBe(0);
  expect(missing.stderr).toContain("plugins/ember/skills/ember/SKILL.md does not exist");
  mkdirSync(join(dir, "plugins/ember/skills/ember"), { recursive: true });
  writeFileSync(join(dir, "plugins/ember/skills/ember/SKILL.md"), "mine\n");
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 0, stderr: "" });
  expect(at(dir, "skills/ember/SKILL.md")).toBe("mine\n");
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("notes are copied into the references, and a changed notes file fails the check, naming it", () => {
  const dir = project('{ path: "plugins/ember", notes: "notes.md" }');
  writeFileSync(join(dir, "notes.md"), "- Use the flame sparingly.\n");
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(at(dir, `${references}/notes.md`)).toContain("\n- Use the flame sparingly.\n");
  expect(at(dir, `${references}/index.md`)).toContain("[notes.md](notes.md)");
  writeFileSync(join(dir, "notes.md"), "- Use the flame often.\n");
  const stale = breacan(dir, "check");
  expect(stale.exitCode).not.toBe(0);
  expect(stale.stderr).toContain("notes.md");
});

test("the usage rules flag a colour put on a background its contrast data does not allow, and pass the rest", () => {
  const dir = built();
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "src/clean.css"), ".a { background: var(--color-accent-default); color: var(--color-on-accent-default); }\n.b { background: var(--color-surface-raised); color: var(--color-text-muted); }\n");
  expect(breacan(dir, "lint", "src")).toMatchObject({ exitCode: 0, stdout: "" });
  writeFileSync(join(dir, "src/breach.css"), ".c {\n  background: var(--color-surface-default);\n  color: var(--color-on-accent-default);\n}\n");
  const result = breacan(dir, "lint", "src");
  expect(result.exitCode).toBe(1);
  expect(result.stdout).toContain("src/breach.css:3: usage: --color-on-accent-default sits on --color-surface-default; its rule allows --color-accent-default");
});

test("the build fails, naming the problem, for a bad description, an author field without author, or a theme name that is not kebab-case", () => {
  expect(breacan(project('{ path: "plugins/ember", description: " " }'), "build").stderr).toContain("agent-plugin's description must be a non-empty string");
  expect(breacan(project('{ path: "plugins/ember", authorUrl: "https://example.com" }'), "build").stderr).toContain("authorEmail and authorUrl need author");
  const dir = project();
  writeFileSync(join(dir, "theme.toml"), THEME.replace('name = "ember"', 'name = "ember_co"'));
  const result = breacan(dir, "build");
  expect(result.exitCode).not.toBe(0);
  expect(result.stderr).toContain('kebab-case of at most 64 characters, not "ember_co"');
  expect(existsSync(join(dir, "plugins"))).toBe(false);
});

test("the plugin needs the design-md output and the path option, and says so", () => {
  const without = breacan(project('{ path: "plugins/ember" }', "[agentPlugin]"), "build");
  expect(without.exitCode).not.toBe(0);
  expect(without.stderr).toContain('"design-md", which this project lacks');
  const bare = breacan(project("{}"), "build");
  expect(bare.exitCode).not.toBe(0);
  expect(bare.stderr).toContain("path");
});
