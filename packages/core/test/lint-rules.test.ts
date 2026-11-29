// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan lint --rules <file>` through the CLI, from a folder that is no project: a data rules file's usage,
// variables and emoji-icon records are enforced, and a record of any other kind refuses the whole file.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const RULES = {
  rules: [
    { kind: "usage", variable: "--color-on-accent-default", on: ["--color-accent-default"] },
    { kind: "usage", variable: "--color-text-muted", on: ["--color-surface-default", "--color-surface-raised"] },
    { kind: "variables", names: ["--color-accent-default", "--color-on-accent-default", "--color-surface-default", "--color-surface-raised", "--color-text-muted", "--space-md"] },
    { kind: "emoji-icon" },
  ],
};
// A consumer folder: no theme.toml, no config, only a rules file and some source.
const consumer = (files: Record<string, string>, rules: unknown = RULES) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-rules-"));
  dirs.push(dir);
  for (const [path, content] of Object.entries({ "plugin/breacan.rules.json": JSON.stringify(rules), ...files })) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
};
const lint = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "lint", ...args], { cwd: dir });
  return { code: exitCode, out: stdout.toString(), err: stderr.toString() };
};
const withRules = (dir: string, path: string) => lint(dir, "--rules", "plugin/breacan.rules.json", path);

test("usage: a text colour on a background its rule does not list is flagged, one on a listed background passes", () => {
  const dir = consumer({
    "src/ok.css": ".a { background: var(--color-accent-default); color: var(--color-on-accent-default); }\n.b { background: var(--color-surface-raised); color: var(--color-text-muted); }\n",
    "src/bad.css": ".c {\n  background: var(--color-surface-default);\n  color: var(--color-on-accent-default);\n}\n",
  });
  expect(withRules(dir, "src/ok.css")).toMatchObject({ code: 0, out: "", err: "" });
  const bad = withRules(dir, "src/bad.css");
  expect(bad.code).toBe(1);
  expect(bad.out.trim()).toBe("src/bad.css:3: usage: --color-on-accent-default sits on --color-surface-default; its rule allows --color-accent-default");
});

test("variables: a var() in a namespace the theme owns that it does not define is flagged; another namespace and a defined one pass", () => {
  const dir = consumer({
    "src/a.css": ".a { margin: var(--space-md); color: var(--brand-ink); width: var(--layout-gutter); }\n.b { color: var(--color-accent-primary); }\n",
  });
  const result = withRules(dir, "src/a.css");
  expect(result.code).toBe(1);
  expect(result.out.trim()).toBe("src/a.css:2: theme ref: --color-accent-primary is not one of the theme's variables");
});

test("emoji-icon: an emoji in markup is flagged, outside a comment, and none is flagged in a stylesheet", () => {
  const dir = consumer({ "src/a.html": "<p>ok</p>\n<!-- 🔥 note -->\n<button>🔍 Search</button>\n", "src/a.css": '.a::before { content: "🔍"; }\n' });
  const result = withRules(dir, "src/a.html");
  expect(result.code).toBe(1);
  expect(result.out.trim()).toBe("src/a.html:3: icon: 🔍 stands in for an icon; use the theme's icon set");
  expect(withRules(dir, "src/a.css").code).toBe(0);
});

test("a comment hides a reference and an emoji, on one line or across lines, in each file type, and offsets stay true", () => {
  const dir = consumer({
    "src/a.css": "/* var(--color-nope) */\n/*\n  color: var(--color-nope);\n*/\n.a { color: var(--color-gone); }\n",
    "src/a.html": "<!--\n🔥 note var(--color-nope)\n-->\n<p>🔥 live</p>\n<style>/* var(--color-nope) */ .a { color: var(--color-gone); }</style>\n",
    "src/a.jinja": "{# 🔥\n#}\n<p>ok</p>\n<p>🔥</p>\n",
  });
  expect(withRules(dir, "src/a.css").out.trim()).toBe("src/a.css:5: theme ref: --color-gone is not one of the theme's variables");
  expect(withRules(dir, "src/a.html").out.trim().split("\n")).toEqual([
    "src/a.html:5: theme ref: --color-gone is not one of the theme's variables",
    "src/a.html:4: icon: 🔥 stands in for an icon; use the theme's icon set",
  ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })));
  expect(withRules(dir, "src/a.jinja").out.trim()).toBe("src/a.jinja:4: icon: 🔥 stands in for an icon; use the theme's icon set");
});

test("emoji-icon: ©, ® and ™ in a footer are text, while an emoji and a symbol with the emoji selector are icons", () => {
  const dir = consumer({ "src/footer.html": "<footer>Copyright © 2026 Acme® Cloud™</footer>\n", "src/icon.html": "<b>\u2714\uFE0F Done</b>\n" });
  expect(withRules(dir, "src/footer.html")).toMatchObject({ code: 0, out: "" });
  expect(withRules(dir, "src/icon.html").out).toContain("src/icon.html:1: icon:");
});

test("the rules add to the built-in ones, and --rules repeats", () => {
  const dir = consumer({ "src/a.css": "a { color: #fff; background: var(--color-surface-default); }\n", "other.json": JSON.stringify({ rules: [{ kind: "emoji-icon" }] }) });
  expect(lint(dir, "--rules", "plugin/breacan.rules.json", "--rules", "other.json", "src/a.css").out.trim()).toBe("src/a.css:1: colour: #fff");
});

test("an unknown rule kind refuses the whole file, naming the file, the kind and the known kinds", () => {
  const dir = consumer({ "src/a.css": "a { color: var(--color-text-muted); }\n" }, { rules: [{ kind: "emoji-icon" }, { kind: "magic" }] });
  const result = withRules(dir, "src/a.css");
  expect(result.code).toBe(1);
  expect(result.out).toBe("");
  expect(result.err).toContain('plugin/breacan.rules.json has an unknown kind "magic" in rule 2; the known kinds are usage, variables, emoji-icon');
});

test("a missing file, bad JSON, no rules list and a malformed record each fail, naming the file", () => {
  const dir = consumer({ "bad.json": "{", "none.json": "{}", "src/a.css": "a {}\n", "usage.json": JSON.stringify({ rules: [{ kind: "usage", variable: "color" }] }) });
  const fails = (file: string, message: string) => {
    const result = lint(dir, "--rules", file, "src");
    expect(result.code, file).toBe(1);
    expect(result.out, file).toBe("");
    expect(result.err, file).toContain(message);
  };
  fails("nope.json", "nope.json");
  fails("bad.json", "bad.json cannot be read as JSON");
  fails("none.json", 'none.json has no "rules" list');
  fails("usage.json", "usage.json rule 1 (usage) needs a variable");
});

test("an unknown flag fails and lists the known ones, and --help lists --rules", () => {
  const dir = consumer({});
  const unknown = lint(dir, "--rule", "x");
  expect(unknown.code).toBe(1);
  expect(unknown.err).toContain("the known options are --rules");
  expect(lint(dir, "--help").out).toContain("--rules <file>");
});
