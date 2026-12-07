// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The agent-plugin output through a real build: the manifest, the skill and its references, the DESIGN.md copy that
// passes design.md lint, and the usage rules `breacan lint` enforces.
import { afterAll, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
  for (const name of ["agent-plugin", "design-md", "material"]) symlinkSync(join(here, "../..", name), join(dir, "node_modules/@breacan", name));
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
  expect(at(dir, "skills/ember/SKILL.md")).toContain("run `breacan lint --rules <this skill's folder>/references/breacan.rules.json <the files you changed>`");
  const index = at(dir, `${references}/index.md`);
  for (const file of ["components.md", "DESIGN.md", "breacan.rules.json", "theme.toml"]) expect(index).toContain(`[${file}](${file})`);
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

test("the rules file holds the usage, variables and emoji-icon records, in the kinds the core reads", () => {
  const { rules } = JSON.parse(at(built(), `${references}/breacan.rules.json`));
  expect(rules.find((rule: any) => rule.variable === "--color-on-accent-default")).toEqual({ kind: "usage", variable: "--color-on-accent-default", on: ["--color-accent-default"] });
  expect(rules.find((rule: any) => rule.variable === "--color-text-subtle").on).toContain("--color-fill-default");
  const names = rules.find((rule: any) => rule.kind === "variables").names as string[];
  expect(names).toContain("--color-accent-default");
  expect(names).toContain("--comp-button-root-corner");
  expect(names).toEqual([...names].sort());
  expect(rules.at(-1)).toEqual({ kind: "emoji-icon" });
  expect(new Set(rules.map((rule: any) => rule.kind))).toEqual(new Set(["usage", "variables", "emoji-icon"]));
});

// The consumer holds only the plugin: no theme.toml, no config, no addon.
const consumerOf = (dir: string, files: Record<string, string>) => {
  const consumer = mkdtempSync(join(tmpdir(), "breacan-consumer-"));
  dirs.push(consumer);
  cpSync(join(dir, "plugins/ember"), join(consumer, ".claude/plugins/ember"), { recursive: true });
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(consumer, path, ".."), { recursive: true });
    writeFileSync(join(consumer, path), content);
  }
  return consumer;
};
const RULES = ".claude/plugins/ember/skills/ember/references/breacan.rules.json";
const consumerLint = (consumer: string, path: string) => breacan(consumer, "lint", "--rules", RULES, path);

test("a consumer that holds only the plugin lints against it: a colour on a background its rule does not allow, a variable the theme lacks and an emoji icon are flagged, and clean code passes", () => {
  const consumer = consumerOf(built(), {
    "src/clean.css": ".a { background: var(--color-accent-default); color: var(--color-on-accent-default); }\n.b { background: var(--color-surface-raised); color: var(--color-text-muted); }\n",
    "src/breach.css": ".c {\n  background: var(--color-surface-default);\n  color: var(--color-on-accent-default);\n}\n.d { color: var(--color-accent-primary); }\n",
    "src/page.html": "<button>🔍 Search</button>\n",
  });
  expect(consumerLint(consumer, "src/clean.css")).toMatchObject({ exitCode: 0, stdout: "", stderr: "" });
  const breach = consumerLint(consumer, "src/breach.css");
  expect(breach.exitCode).toBe(1);
  expect(breach.stdout).toContain("src/breach.css:3: usage: --color-on-accent-default sits on --color-surface-default; its rule allows --color-accent-default");
  expect(breach.stdout).toContain("src/breach.css:5: theme ref: --color-accent-primary is not one of the theme's variables");
  expect(consumerLint(consumer, "src/page.html").stdout).toContain("src/page.html:1: icon: 🔍 stands in for an icon; use the theme's icon set");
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

const manifestsOf = (dir: string) => [".claude-plugin", ".codex-plugin", ".antigravity-plugin"].filter((folder) => existsSync(join(dir, "plugins/ember", folder, "plugin.json")));

test("a config that names no agent gets Claude's manifest alone", () => {
  expect(manifestsOf(built())).toEqual([".claude-plugin"]);
});

test("each agent the config names gets a manifest over the same skill folder", () => {
  expect(manifestsOf(built('{ path: "plugins/ember", codex: true }'))).toEqual([".claude-plugin", ".codex-plugin"]);
  const dir = built('{ path: "plugins/ember", codex: true, agy: true }');
  expect(manifestsOf(dir)).toEqual([".claude-plugin", ".codex-plugin", ".antigravity-plugin"]);
  const claude = JSON.parse(at(dir, ".claude-plugin/plugin.json"));
  expect(JSON.parse(at(dir, ".codex-plugin/plugin.json"))).toEqual({ ...claude, skills: "./skills/" });
  expect(JSON.parse(at(dir, ".antigravity-plugin/plugin.json"))).toEqual(claude);
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0, stderr: "" });
});

test("a theme's version goes in Codex's and AGY's manifests, not Claude's", () => {
  const dir = project('{ path: "plugins/ember", codex: true, agy: true }');
  writeFileSync(join(dir, "VERSION"), "2.1.0\n");
  const config = join(dir, "breacan.config.ts");
  writeFileSync(config, readFileSync(config, "utf8").replace("defineConfig({", 'defineConfig({ paths: { version: "VERSION" },'));
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 0, stderr: "" });
  expect(JSON.parse(at(dir, ".claude-plugin/plugin.json")).version).toBeUndefined();
  expect(JSON.parse(at(dir, ".codex-plugin/plugin.json")).version).toBe("2.1.0");
  expect(JSON.parse(at(dir, ".antigravity-plugin/plugin.json")).version).toBe("2.1.0");
});

test.skipIf(!Bun.which("agy"))("agy plugin validate passes on the built folder", () => {
  const dir = built('{ path: "plugins/ember", agy: true }');
  const result = Bun.spawnSync(["agy", "plugin", "validate", join(dir, "plugins/ember")], { stderr: "pipe" });
  expect(result.exitCode, `${result.stdout}${result.stderr}`).toBe(0);
});

test("on a theme that stands on Material 3, the skill folder holds Material's reference, listed in the index", () => {
  const dir = project(undefined, "[material, designMd, agentPlugin]");
  const config = join(dir, "breacan.config.ts");
  writeFileSync(config, `import material from "@breacan/material";\n${readFileSync(config, "utf8")}`);
  writeFileSync(join(dir, "theme.toml"), 'name = "ember"\nfoundation = "material"\n');
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 0, stderr: "" });
  const reference = at(dir, `${references}/foundation.md`);
  expect(reference).toContain("# From Material 3");
  expect(reference).toContain("Answer from Material's sources, in this order, and cite each value.");
  expect(reference).toContain("https://m3.material.io/_dsm/content/m3/<build>/sitemap.json");
  expect(at(dir, `${references}/index.md`)).toContain("[foundation.md](foundation.md)");
});

test("a theme with no foundation gets no reference file", () => {
  const dir = built();
  expect(existsSync(join(dir, "plugins/ember", references, "foundation.md"))).toBe(false);
  expect(at(dir, `${references}/index.md`)).not.toContain("foundation.md");
});

test("with Web switched off, the skill folder and every manifest are written, and no Claude Design file is", () => {
  const dir = project('{ path: "plugins/ember", codex: true, agy: true }');
  const config = join(dir, "breacan.config.ts");
  writeFileSync(config, readFileSync(config, "utf8").replace("defineConfig({", "defineConfig({ platforms: { web: false },"));
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 0, stderr: "" });
  expect(manifestsOf(dir)).toEqual([".claude-plugin", ".codex-plugin", ".antigravity-plugin"]);
  expect(existsSync(join(dir, "plugins/ember/skills/ember/SKILL.md"))).toBe(true);
  expect(existsSync(join(dir, "plugins/ember", references, "DESIGN.md"))).toBe(true);
  expect(existsSync(join(dir, "plugins/ember/claude-design"))).toBe(false);
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0, stderr: "" });
});

test("with the css output left out of the project, the build still fails, naming it", () => {
  const dir = project();
  const config = join(dir, "breacan.config.ts");
  writeFileSync(config, readFileSync(config, "utf8").replace('options: {', 'options: { breacan: { css: false },'));
  const result = breacan(dir, "build");
  expect(result.exitCode).not.toBe(0);
  expect(result.stderr).toContain('output agent-plugin asks for the output "css", which this project lacks');
  expect(existsSync(join(dir, "plugins/ember"))).toBe(false);
});
