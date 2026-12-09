// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The coding-agent addons together, through the real CLI: Claude, Codex and AGY in one plugin folder write one skill
// and a manifest each, in separate folders a skill each, and two that would write a shared skill differently fail.
// The retired @breacan/agent-plugin fails with its upgrade message, and studio's Files lists each agent on its own.
import { afterEach, expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { root, scratch } from "./helpers.ts";

const THEME = 'name = "ember"\n\n[palette]\nink = "#1a1a2e"\npaper = "#fbf7f0"\nflame = "#b3410c"\n\n[roles]\n"color.surface.default" = "paper"\n"color.text.default" = "ink"\n"color.accent.default" = "flame"\n';
const IMPORTS: Record<string, string> = {
  web: 'import web from "breacan/web";',
  designMd: 'import designMd from "@breacan/design-md";',
  claude: 'import claude from "@breacan/claude";',
  codex: 'import codex from "@breacan/codex";',
  agy: 'import agy from "@breacan/agy";',
  agentPlugin: 'import agentPlugin from "@breacan/agent-plugin";',
  studio: 'import studio from "@breacan/studio";',
};
// A project with the addons named in `addons` (keys of IMPORTS), each addon's options as `options` gives them.
const project = (addons: string[], options: Record<string, string>) => {
  const dir = scratch("breacan-agents-");
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(join(root, "packages/core"), join(dir, "node_modules/breacan"));
  for (const name of ["claude", "codex", "agy", "agent-plugin", "design-md", "studio"]) symlinkSync(join(root, "packages", name), join(dir, "node_modules/@breacan", name));
  writeFileSync(join(dir, "theme.toml"), THEME);
  writeFileSync(join(dir, "VERSION"), "2.1.0\n");
  writeFileSync(join(dir, "breacan.config.ts"), [
    'import { defineConfig } from "breacan";',
    ...addons.map((addon) => IMPORTS[addon]!),
    `export default defineConfig({ paths: { version: "VERSION" }, addons: [${addons.join(", ")}], options: { ${Object.entries(options).map(([name, block]) => `${JSON.stringify(name)}: ${block}`).join(", ")} } });`,
    "",
  ].join("\n"));
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(root, "packages/core/bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const SHARED = '{ path: "plugins/ember" }';
const ALL = { "@breacan/claude": SHARED, "@breacan/codex": SHARED, "@breacan/agy": SHARED };
// path → the output the receipt says wrote it.
const writers = (dir: string): Record<string, string> => Object.fromEntries((JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")).outputs as { path: string; output: string }[]).map((entry) => [entry.path, entry.output]));
const skillFiles = (owners: Record<string, string>, folder = "plugins/ember") => Object.entries(owners).filter(([path]) => path.startsWith(`${folder}/skills/`));

test("Claude, Codex and AGY in one folder: a manifest each, the skill written once by Claude, and the check passes", () => {
  const dir = project(["web", "designMd", "claude", "codex", "agy"], ALL);
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 0, stderr: "" });
  const owners = writers(dir);
  expect(owners["plugins/ember/.claude-plugin/plugin.json"]).toBe("claude");
  expect(owners["plugins/ember/.codex-plugin/plugin.json"]).toBe("codex");
  expect(owners["plugins/ember/.antigravity-plugin/plugin.json"]).toBe("agy");
  const skill = skillFiles(owners);
  expect(skill.map(([path]) => path)).toContain("plugins/ember/skills/ember/SKILL.md");
  expect(skill.length).toBeGreaterThan(5);
  expect(new Set(skill.map(([, output]) => output))).toEqual(new Set(["claude"]));
  expect(Object.keys(owners).some((path) => path.startsWith("plugins/ember/claude-design/"))).toBe(true);
  const manifest = (folder: string) => JSON.parse(readFileSync(join(dir, "plugins/ember", folder, "plugin.json"), "utf8"));
  expect(manifest(".codex-plugin")).toEqual({ ...manifest(".claude-plugin"), version: "2.1.0", skills: "./skills/" });
  expect(manifest(".antigravity-plugin")).toEqual({ ...manifest(".claude-plugin"), version: "2.1.0" });
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0, stderr: "" });
});

test("in one folder the skill is Claude's if listed, else Codex's, else AGY's, whatever their order in addons", () => {
  const cases: [string[], string][] = [[["codex", "claude", "agy"], "claude"], [["agy", "codex", "claude"], "claude"], [["agy", "codex"], "codex"], [["agy"], "agy"]];
  for (const [agents, owner] of cases) {
    // Codex's path is written another way, which the build reads as the same folder.
    const dir = project(["web", "designMd", ...agents], Object.fromEntries(agents.map((agent) => [`@breacan/${agent}`, agent === "codex" ? '{ path: "./plugins/ember/" }' : SHARED])));
    expect(breacan(dir, "build"), agents.join()).toMatchObject({ exitCode: 0, stderr: "" });
    const owners = writers(dir);
    expect(new Set(skillFiles(owners).map(([, output]) => output)), agents.join()).toEqual(new Set([owner]));
    expect(Object.entries(owners).filter(([path]) => path.endsWith("plugin.json")).map(([, output]) => output).sort(), agents.join()).toEqual([...agents].sort());
  }
});

test("agents in separate folders each write the whole skill", () => {
  const dir = project(["web", "designMd", "claude", "codex"], { "@breacan/claude": SHARED, "@breacan/codex": '{ path: "plugins/ember-codex" }' });
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 0, stderr: "" });
  const owners = writers(dir);
  const relative = (folder: string) => skillFiles(owners, folder).map(([path]) => path.slice(folder.length)).sort();
  expect(relative("plugins/ember-codex")).toEqual(relative("plugins/ember"));
  expect(new Set(skillFiles(owners, "plugins/ember-codex").map(([, output]) => output))).toEqual(new Set(["codex"]));
});

test("two agents in one folder that would write the skill differently fail, naming the files, and write nothing", () => {
  const dir = project(["web", "designMd", "claude", "codex"], { "@breacan/claude": '{ path: "plugins/ember", notes: "notes.md" }', "@breacan/codex": SHARED });
  writeFileSync(join(dir, "notes.md"), "- Use the flame sparingly.\n");
  const failed = breacan(dir, "build");
  expect(failed.exitCode).toBe(1);
  expect(failed.stderr).toBe("breacan: codex and claude share the plugin folder plugins/ember and would write its skill differently (references/index.md, references/notes.md); give both the same ownSkill, notes and theme options, or each its own path\n");
  expect(existsSync(join(dir, "plugins"))).toBe(false);
});

const RETIRED = "breacan: breacan.config.ts: @breacan/agent-plugin is retired: each coding agent is its own addon, @breacan/claude, @breacan/codex and @breacan/agy. To write what it wrote, replace\n  import agentPlugin from \"@breacan/agent-plugin\";\nwith\n";

test("a config that lists @breacan/agent-plugin fails, naming the three addons and the import to write", () => {
  const failed = breacan(project(["web", "designMd", "agentPlugin"], {}), "build");
  expect(failed.exitCode).toBe(1);
  expect(failed.stderr).toBe(`${RETIRED}  import claude from "@breacan/claude";\nlist claude in addons in its place, and give "@breacan/claude" its options. Add another agent the same way, such as bunx breacan add codex.\n`);
});

test("options under @breacan/agent-plugin fail with the same message, even with the addon gone from addons", () => {
  const failed = breacan(project(["web", "designMd", "claude"], { "@breacan/agent-plugin": SHARED, "@breacan/claude": SHARED }), "build");
  expect(failed.exitCode).toBe(1);
  expect(failed.stderr).toStartWith(`${RETIRED}  import claude from "@breacan/claude";\n`);
});

test("its old switches codex: true and agy: true are named, each with the addon to add", () => {
  const failed = breacan(project(["web", "designMd", "agentPlugin"], { "@breacan/agent-plugin": '{ path: "plugins/ember", codex: true, agy: true }' }), "build");
  expect(failed.exitCode).toBe(1);
  expect(failed.stderr).toBe(`${RETIRED}  import claude from "@breacan/claude";\n  import codex from "@breacan/codex";\n  import agy from "@breacan/agy";\nlist claude, codex and agy in addons in its place, and give "@breacan/claude", "@breacan/codex" and "@breacan/agy" its options without codex and agy (codex: true is the Codex addon now, agy: true is the AGY addon now).\n`);
});

// studio's Files answer, from a studio on a free port.
let server: { kill(): void } | undefined;
afterEach(() => { server?.kill(); server = undefined; });
const files = async (dir: string) => {
  const started = Bun.spawn(["bun", join(root, "packages/core/bin/breacan.mjs"), "studio", "--port", "0"], { cwd: dir, stdout: "pipe", stderr: "pipe" });
  server = started;
  const reader = started.stdout.getReader();
  let text = "";
  for (let chunk; !(chunk = await reader.read()).done; ) {
    text += new TextDecoder().decode(chunk.value);
    const url = text.match(/studio: (http:\/\/127\.0\.0\.1:\d+\/)/);
    if (url) return (await fetch(`${url[1]}api/files`)).json() as Promise<{ groups: { key: string; title: string; outputs: { name: string; title: string; files: { path: string }[]; state: string }[] }[] }>;
  }
  throw new Error(`studio did not start: ${text}`);
};

test("studio's Files lists Claude, Codex and AGY as separate entries under Agents, each with its own files", async () => {
  const dir = project(["web", "designMd", "claude", "codex", "agy", "studio"], ALL);
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 0, stderr: "" });
  const agents = (await files(dir)).groups.find((group) => group.key === "agents")!;
  expect(agents.title).toBe("Agents");
  expect(agents.outputs.map((each) => each.title)).toEqual(["DESIGN.md", "Claude", "Codex", "AGY"]);
  const of = (name: string) => agents.outputs.find((each) => each.name === name)!;
  expect(of("codex").files).toEqual([{ path: "plugins/ember/.codex-plugin/plugin.json" }]);
  expect(of("agy").files).toEqual([{ path: "plugins/ember/.antigravity-plugin/plugin.json" }]);
  expect(of("claude").files).toContainEqual({ path: "plugins/ember/skills/ember/SKILL.md" });
  for (const each of agents.outputs) expect(each.state).toBe("current");
}, 60_000);

// The project a reader of the retirement message writes by following it: the addons its import lines name, each given
// the old options block, without codex and agy where the message says so, and the web options without components:
// false where the message says so.
const follow = (message: string, given: Record<string, unknown>, web: Record<string, unknown> = {}) => {
  const agents = [...message.matchAll(/^ {2}import (\w+) from "@breacan\/\1";$/gm)].map((match) => match[1]!);
  const block = { ...given };
  if (message.includes("without codex and agy")) { delete block.codex; delete block.agy; }
  const webBlock = { ...web };
  if (message.includes("remove components: false from the web options")) delete webBlock.components;
  const options: Record<string, string> = Object.fromEntries(agents.map((agent) => [`@breacan/${agent}`, JSON.stringify(block)]));
  if (Object.keys(webBlock).length) options.web = JSON.stringify(webBlock);
  return project(["web", "designMd", ...agents], options);
};
const retired = (given: Record<string, unknown>, web?: Record<string, unknown>) => {
  const failed = breacan(project(["web", "designMd", "agentPlugin"], { "@breacan/agent-plugin": JSON.stringify(given), ...(web && { web: JSON.stringify(web) }) }), "build");
  expect(failed.exitCode).toBe(1);
  expect(failed.stderr).toStartWith(RETIRED);
  return failed.stderr;
};

test("with components: false in the web options, the retirement message says to remove it, and the project that follows it builds", () => {
  const given = { path: "plugins/ember" };
  const message = retired(given, { components: false });
  expect(message).toContain("Also remove components: false from the web options: Claude Design bundles the Web output's components.css.");
  expect(breacan(follow(message, given, { components: false }), "build")).toMatchObject({ exitCode: 0, stderr: "" });
});

test("codex or agy set to any value: the retirement message says to drop both, and the project that follows it builds", () => {
  for (const switches of [{ codex: false }, { agy: false }, { codex: false, agy: false }, { codex: true, agy: false }]) {
    const given = { path: "plugins/ember", ...switches };
    const message = retired(given);
    expect(message, JSON.stringify(switches)).toContain("its options without codex and agy");
    expect(breacan(follow(message, given), "build"), JSON.stringify(switches)).toMatchObject({ exitCode: 0, stderr: "" });
  }
});
