// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// A project's own addon file, in the shape of an npm addon: its check fails in `breacan check --json` with the kind
// `<addon>/<check>` and ids the core mints, review fixes and approves its problems, and its action asks before it runs.
import { afterAll, expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CheckReport } from "../src/addon.ts";

const core = join(import.meta.dir, "..");
const fixture = join(import.meta.dir, "fixtures/project-addon");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// A built copy of the fixture with the core installed beside it.
const project = () => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-project-addon-"));
  dirs.push(dir);
  cpSync(fixture, dir, { recursive: true });
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  expect(breacan(dir, "build").exitCode).toBe(0);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const report = (dir: string) => JSON.parse(breacan(dir, "check", "--json").stdout) as CheckReport;
const brand = (dir: string) => readFileSync(join(dir, "brand.toml"), "utf8");
const ACCENT = "app/brand:brand.toml:accent";
const LINK = "app/brand:brand.toml:link";
const REASON = "the marketing site keeps its older red until the relaunch";

test("the project's check fails in check --json with the kind <addon>/<check>, and the core mints ids from each problem's place", () => {
  const dir = project();
  const { ok, problems } = report(dir);
  expect(ok).toBe(false);
  expect(problems).toEqual([
    {
      kind: "app/brand", id: ACCENT, file: "brand.toml", message: "app/brand: brand.toml accent is #c0392b, not the theme's accent #b4441c",
      fix: { file: "brand.toml", key: "accent", value: "#b4441c" },
      approve: { id: ACCENT, state: "open", key: "approvals.accent", file: "brand.toml", record: { was: "#c0392b" }, covers: [ACCENT] },
    },
    {
      kind: "app/brand", id: LINK, file: "brand.toml", message: "app/brand: brand.toml link is #2e86de, not the theme's accent #b4441c",
      fix: { file: "brand.toml", key: "link", value: "#b4441c" },
      approve: { id: LINK, state: "open", key: "approvals.link", file: "brand.toml", record: { was: "#2e86de" }, covers: [LINK] },
    },
  ]);
  const checked = breacan(dir, "check");
  expect(checked.exitCode).toBe(1);
  expect(checked.stderr).toContain("app/brand: brand.toml accent is #c0392b, not the theme's accent #b4441c");
});

test("review lists the check's problems, fixes one in its own file, and records a person's approval of the other", () => {
  const dir = project();
  const listed = breacan(dir, "review");
  expect(listed.exitCode).toBe(1);
  expect(listed.stdout).toContain(`${LINK}\n  app/brand: brand.toml link is #2e86de, not the theme's accent #b4441c\n  fix      breacan review --fix ${LINK}, which sets link = "#b4441c" in brand.toml\n  edit     brand.toml link, by hand or with the agent\n  approve  breacan review --approve ${LINK} --reason "…", which records approvals.link (was = "#2e86de") in brand.toml, clearing ${LINK}`);

  // An agent alone fixes, and never approves.
  const before = brand(dir);
  expect(breacan(dir, "review", "--approve", ACCENT, "--yes").stderr).toContain(`only a person approves, so nothing was written for ${ACCENT}`);
  expect(brand(dir)).toBe(before);
  const fixed = breacan(dir, "review", "--fix", LINK, "--yes");
  expect(fixed.stdout).toContain('set link = "#b4441c" in brand.toml');
  expect(brand(dir)).toContain('link = "#b4441c"');
  expect(report(dir).problems.map((each) => each.id)).toEqual([ACCENT]);

  const approved = breacan(dir, "review", "--approve", ACCENT, "--reason", REASON);
  expect(approved.exitCode).toBe(0);
  expect(approved.stdout).toContain("nothing to review: breacan check passes");
  expect(brand(dir)).toContain(`[approvals.accent]\nwas = "#c0392b"\nwhy = "${REASON}"\n`);
  // The approval is never silent: check names it and its reason.
  const checked = breacan(dir, "check");
  expect(checked.exitCode).toBe(0);
  expect(checked.stdout).toContain(`approved ${ACCENT} in brand.toml approvals.accent. Why: ${REASON}`);
});

test("an approval stored with no why is pending: the problem stays", () => {
  const dir = project();
  writeFileSync(join(dir, "brand.toml"), `${brand(dir)}\n[approvals.accent]\nwas = "#c0392b"\n`);
  const accent = report(dir).problems.find((each) => each.id === ACCENT)!;
  expect(accent.approve!.state).toBe("pending");
  expect(breacan(dir, "review").stdout).toContain(`approve  pending: [approvals.accent] in brand.toml has no why; a person approves it with breacan review --approve ${ACCENT} --reason "…"`);
});

test("the action asks before it runs: with no terminal it runs only with --yes", () => {
  const dir = project();
  expect(breacan(dir, "action").stdout).toContain("push-brand  Write the theme's accent to pushed.txt, as a design tool push would. (app)");
  const asked = breacan(dir, "action", "push-brand");
  expect(asked.exitCode).toBe(1);
  expect(asked.stderr).toContain("action: push-brand asks before it runs, and there is no terminal to ask on; give --yes to answer for the person");
  expect(existsSync(join(dir, "pushed.txt"))).toBe(false);
  const ran = breacan(dir, "action", "push-brand", "--yes");
  expect(ran.stdout).toContain("ran push-brand: pushed the accent");
  expect(existsSync(join(dir, "pushed.txt"))).toBe(true);
  // The project's own addon is marked, and its screen is listed and drawn like a panel.
  const shown = breacan(dir, "screens");
  expect(shown.stdout.trim()).toBe(JSON.stringify({ listed: [{ name: "app-brand", title: "Home", addon: "app", own: true }], html: "<h1>home in default</h1>", panels: [] }));
  expect(breacan(dir, "action", "pull").stderr).toContain('there is no action "pull" (actions: push-brand)');
});

test("a check that breaks the contract fails the check, naming it and the field", () => {
  const dir = project();
  const addon = join(dir, "design/addon.ts");
  const edit = (from: string, to: string) => writeFileSync(addon, readFileSync(addon, "utf8").replace(from, to));
  edit('approve: { file: "brand.toml", ', "approve: { ");
  expect(report(dir).problems).toEqual([expect.objectContaining({ kind: "build", message: 'the check app/brand\'s approval file must name a TOML file in the project, not undefined' })]);
  edit("approve: { ", 'approve: { file: "styles/tokens.css", ');
  expect(report(dir).problems[0]!.message).toBe('the check app/brand\'s approval file must name a TOML file in the project, not "styles/tokens.css"');
  edit('file: "styles/tokens.css", ', 'file: "../brand.toml", ');
  expect(report(dir).problems[0]!.message).toBe("the check app/brand's approval file ../brand.toml is outside the project");
  edit('file: "../brand.toml", ', 'file: "brand.toml", id: "mine", ');
  expect(report(dir).problems[0]!.message).toBe("the check app/brand returns an approval that is not { key, file, record? }, key the store key its why goes under");
  edit('id: "mine", ', "");
  edit("message:", 'kind: "mine", message:');
  expect(report(dir).problems[0]!.message).toBe('the check app/brand returns a problem with the unknown field "kind" (fields: message, token, file, mode, platform, bg, at, fix, approve); the core sets kind and id');
});

test("a check or an action with a bad shape fails the project's load, naming it", () => {
  const dir = project();
  const addon = join(dir, "design/addon.ts");
  const original = readFileSync(addon, "utf8");
  writeFileSync(addon, original.replace('name: "brand"', 'name: "brand check"'));
  expect(report(dir).problems[0]!.message).toBe('app: a check of the part "app-brand" must be { name, run }, its name letters, digits and "-" ("brand check")');
  writeFileSync(addon, original.replace('summary: "Write', 'summary: "", note: "Write'));
  expect(report(dir).problems[0]!.message).toContain('app: an action of the part "app-brand" must be { name, summary, run }');
});

test("an output's summary and group must be a line of text and one of apps, tools or agents", () => {
  const dir = project();
  const addon = join(dir, "design/addon.ts");
  const original = readFileSync(addon, "utf8");
  const output = 'name: "app-brand",';
  writeFileSync(addon, original.replace(output, `${output} group: "apps", summary: "A stylesheet.",`));
  expect(report(dir).problems.filter((each) => each.kind === "build")).toEqual([]);
  writeFileSync(addon, original.replace(output, `${output} group: "plugins",`));
  expect(report(dir).problems[0]!.message).toContain('the group of the output "app-brand" must be one of apps, themes, tools, agents, not "plugins"');
  writeFileSync(addon, original.replace(output, `${output} summary: " ",`));
  expect(report(dir).problems[0]!.message).toContain('the summary of the output "app-brand" must be one line of text');
  writeFileSync(addon, original.replace(output, `${output} summary: "One.\\nTwo.",`));
  expect(report(dir).problems[0]!.message).toContain('the summary of the output "app-brand" must be one line of text saying what it is for, with no line break');
  writeFileSync(addon, original.replace(output, `${output} title: "Brand\\nmodule",`));
  expect(report(dir).problems[0]!.message).toContain('the title of the output "app-brand" must be one line of text, with no line break');
  writeFileSync(addon, original.replace(output, `${output} title: "Brand module",`));
  expect(report(dir).problems.filter((each) => each.kind === "build")).toEqual([]);
});

test("an output may write bytes: they land as written, with no header, and the receipt holds them", () => {
  const dir = project();
  const bytes = new Uint8Array([0, 255, 10, 47, 42]);
  writeFileSync(join(dir, "design/face.ts"), 'import { defineAddon, defineOutput } from "breacan";\nexport default defineAddon({ name: "face", parts: [defineOutput({ name: "face", write: () => [{ path: "src/face.js", content: new Uint8Array([0, 255, 10, 47, 42]) }] })] });\n');
  const config = join(dir, "breacan.config.ts");
  writeFileSync(config, readFileSync(config, "utf8").replace('import app from "./design/addon.ts";', 'import app from "./design/addon.ts";\nimport face from "./design/face.ts";').replace("addons: [web, app]", "addons: [web, app, face]"));
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(new Uint8Array(readFileSync(join(dir, "src/face.js")))).toEqual(bytes);
  expect(report(dir).problems.map((each) => each.kind)).toEqual(["app/brand", "app/brand"]);
  writeFileSync(join(dir, "src/face.js"), new Uint8Array([1]));
  expect(report(dir).problems.map((each) => each.message)).toContain("src/face.js was edited by hand; change the kit's inputs and run breacan build");
});

test("an approval lapses when its facts change: the problem returns, open", () => {
  const dir = project();
  expect(breacan(dir, "review", "--approve", ACCENT, "--reason", REASON).exitCode).toBe(1);
  expect(report(dir).problems.map((each) => each.id)).toEqual([LINK]);
  // The accent drifts again: the reason was for #c0392b, not for this colour.
  writeFileSync(join(dir, "brand.toml"), brand(dir).replace('accent = "#c0392b"', 'accent = "#111111"'));
  const accent = report(dir).problems.find((each) => each.id === ACCENT)!;
  expect(accent.approve).toMatchObject({ state: "open", record: { was: "#111111" } });
});

test("two problems of one check with one id fail the check, naming the id", () => {
  const dir = project();
  const addon = join(dir, "design/addon.ts");
  writeFileSync(addon, readFileSync(addon, "utf8").replace("at: key,", ""));
  expect(report(dir).problems[0]!.message).toBe("the check app/brand returns two problems with the id app/brand:brand.toml; give each its own at");
});

test("problems that share a store share one approval, which covers each of them", () => {
  const dir = project();
  const addon = join(dir, "design/addon.ts");
  writeFileSync(addon, readFileSync(addon, "utf8").replace("key: `approvals.${key}`, record: { was: brand[key]! }", 'key: "approvals.brand"'));
  const { problems } = report(dir);
  for (const problem of problems) expect(problem.approve).toEqual({ id: ACCENT, state: "open", key: "approvals.brand", file: "brand.toml", covers: [ACCENT, LINK] });
  expect(breacan(dir, "review", "--approve", LINK, "--reason", REASON).stderr).toContain(`review: an approval names its id: ${LINK} is covered by ${ACCENT}, which also clears ${ACCENT}`);
  expect(breacan(dir, "review", "--approve", ACCENT, "--reason", REASON).exitCode).toBe(0);
});

test("a store reached through a link is checked where it leads: out of the project, or onto an output", () => {
  const dir = project();
  const outside = mkdtempSync(join(tmpdir(), "breacan-outside-"));
  dirs.push(outside);
  const addon = join(dir, "design/addon.ts");
  writeFileSync(addon, readFileSync(addon, "utf8").replace('approve: { file: "brand.toml"', 'approve: { file: "approvals.toml"'));
  symlinkSync(join(outside, "approvals.toml"), join(dir, "approvals.toml"));
  expect(report(dir).problems[0]!.message).toBe("the check app/brand's approval file approvals.toml leads outside the project");
  rmSync(join(dir, "approvals.toml"));
  symlinkSync(join(dir, "styles/tokens.css"), join(dir, "approvals.toml"));
  expect(report(dir).problems[0]!.message).toBe("the check app/brand's approval file approvals.toml leads to a file the build writes");
});

test("a store named with .. is refused before anything is written, since the reader and the writer would take it apart", () => {
  const dir = project();
  mkdirSync(join(dir, "nest"));
  mkdirSync(join(dir, "sub"));
  symlinkSync("../sub", join(dir, "nest/l"));
  const addon = join(dir, "design/addon.ts");
  writeFileSync(addon, readFileSync(addon, "utf8").replace('approve: { file: "brand.toml"', 'approve: { file: "nest/l/../approvals.toml"'));
  expect(report(dir).problems[0]!.message).toBe(`the check app/brand's approval file nest/l/../approvals.toml holds ".."; give the path without it`);
  expect(breacan(dir, "review", "--approve", ACCENT, "--reason", REASON).exitCode).toBe(1);
  for (const file of ["approvals.toml", "nest/approvals.toml", "sub/approvals.toml"]) expect(existsSync(join(dir, file))).toBe(false);
});

test("an approval stored as a bare value, not a table, fails naming its file and key", () => {
  const dir = project();
  writeFileSync(join(dir, "brand.toml"), `${brand(dir)}\n[approvals]\naccent = "yes"\n`);
  expect(report(dir).problems[0]!.message).toBe(`the check app/brand's approval is stored in brand.toml at approvals.accent, which holds "yes", not a table of the record and its why`);
});
