// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan review` on a project whose inverse text fails its floor: the CLI run as a consumer runs it, listing the
// problem with its ways out, fixing it, and approving it only for a person who gives a reason.
import { afterAll, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CheckReport } from "../src/addon.ts";

const core = join(import.meta.dir, "..");
const fixture = join(import.meta.dir, "fixtures/review");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// A copy of the fixture with the core installed beside it. `extra` is added to its theme.toml.
const project = (extra = "") => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-review-"));
  dirs.push(dir);
  cpSync(fixture, dir, { recursive: true });
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  if (extra) writeFileSync(join(dir, "theme.toml"), `${readFileSync(join(dir, "theme.toml"), "utf8")}${extra}`);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const report = (dir: string) => JSON.parse(breacan(dir, "check", "--json").stdout) as CheckReport;
const ID = "contrast:role:default:color.text.inverse:color.surface.inverse";
const NIGHT = "contrast:role:night:color.text.inverse:color.surface.inverse";
const PAIR = "pair:color.text.inverse:color.surface.inverse";
const REASON = "a tooltip carries a short label";
// A night mode whose inverse text reads lower than the day's.
const MODES = `
[modes]
default = "day"
scheme = "light"

[modes.night]
scheme = "dark"
media = "(prefers-color-scheme: dark)"

[modes.night.roles]
color.surface.default = "ink"
color.text.default = "paper"
color.accent.default = "#e07850"
color.surface.inverse = "#8a7a6a"
color.text.inverse = "#a09080"
`;
const theme = (dir: string) => readFileSync(join(dir, "theme.toml"), "utf8");

test("check --json gives the failing pair as data: its id, check, background, ratios, approval and fix", () => {
  const dir = project();
  const { problems } = report(dir);
  expect(problems).toHaveLength(1);
  expect(problems[0]).toMatchObject({
    id: ID, kind: "contrast", check: "role", token: "color.text.inverse", bg: "color.surface.inverse", mode: "default", reads: 1.54, needs: 4.5,
    approve: { id: PAIR, state: "open", key: "contrast.exceptions.text-inverse-on-surface-inverse", record: { fg: "color.text.inverse", bg: "color.surface.inverse", min: 1.54 }, covers: [ID] },
  });
  // The role names the palette's sand, so the fix changes sand and keeps the name.
  expect(problems[0]!.fix!.key).toBe("palette.sand");
  expect(problems[0]!.fix!.moves).toEqual(["roles.color.text.inverse"]);
  expect(problems[0]!.fix!.value).toMatch(/^#[0-9a-f]{6}$/);
  expect(report(dir).problems[0]!.id).toBe(ID);
});

test("review lists the pair with fix, edit and approve; approving the pair with a reason records it and the check passes", () => {
  const dir = project();
  expect(breacan(dir, "check").exitCode).toBe(1);
  const listed = breacan(dir, "review");
  expect(listed.exitCode).toBe(1);
  expect(listed.stdout).toContain(ID);
  expect(listed.stdout).toMatch(new RegExp(`fix      breacan review --fix ${ID}, which sets palette.sand = "#[0-9a-f]{6}" and so moves roles.color.text.inverse\n`));
  expect(listed.stdout).toContain("edit     theme.toml palette.sand, by hand or with the agent");
  expect(listed.stdout).toContain(`approve  breacan review --approve ${PAIR} --reason "…", which lets color.text.inverse on color.surface.inverse read down to 1.54:1 in every mode and family, clearing ${ID}`);
  expect(listed.stderr).toContain("review: 1 problem to resolve");

  expect(breacan(dir, "review", "--approve", PAIR).stderr).toContain(`review: an approval needs a reason: --approve ${PAIR} --reason "…"`);
  const approved = breacan(dir, "review", "--approve", PAIR, "--reason", REASON);
  expect(approved.exitCode).toBe(0);
  expect(approved.stdout).toContain("nothing to review: breacan check passes");
  expect(theme(dir)).toContain(`[contrast.exceptions.text-inverse-on-surface-inverse]\nfg = "color.text.inverse"\nbg = "color.surface.inverse"\nmin = 1.54\nwhy = "${REASON}"\n`);
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("an approval names its pair and shows every place it covers, with the lowest ratio as its min", () => {
  const dir = project(MODES);
  const { problems } = report(dir);
  expect(problems.map((each) => each.id)).toEqual([ID, NIGHT]);
  for (const problem of problems) expect(problem.approve).toEqual({ id: PAIR, state: "open", key: "contrast.exceptions.text-inverse-on-surface-inverse", record: { fg: "color.text.inverse", bg: "color.surface.inverse", min: 1.33 }, covers: [ID, NIGHT] });
  expect(breacan(dir, "review").stdout).toContain(`read down to 1.33:1 in every mode and family, clearing ${ID}, ${NIGHT}`);
  // A problem's id is not an approval: it names the pair, and what else the pair clears.
  expect(breacan(dir, "review", "--approve", NIGHT, "--reason", REASON).stderr).toContain(`review: an approval names its pair: ${NIGHT} is covered by ${PAIR}, which also clears ${ID}`);
  expect(breacan(dir, "review", "--approve", PAIR, "--reason", REASON).exitCode).toBe(0);
  expect(theme(dir)).toContain("min = 1.33\n");
});

test("with --yes no approval is recorded: the pair stays open and the check still fails", () => {
  const dir = project();
  const before = theme(dir);
  const agent = breacan(dir, "review", "--approve", PAIR, "--reason", "an agent's guess", "--yes");
  expect(agent.exitCode).toBe(1);
  expect(agent.stderr).toContain(`only a person approves, so nothing was written for ${PAIR} and breacan check still fails`);
  expect(theme(dir)).toBe(before);
  expect(breacan(dir, "check").exitCode).toBe(1);
});

test("an exception with no why is pending: it lowers nothing, its approval says so, and a person's approval fills in the reason", () => {
  const dir = project(`\n[contrast.exceptions.inverse-label]\nfg = "color.text.inverse"\nbg = "color.surface.inverse"\nmin = 1.5\n`);
  expect(breacan(dir, "build").exitCode).toBe(1);
  const { problems } = report(dir);
  expect(problems[0]).toMatchObject({ id: ID, approve: { state: "pending", key: "contrast.exceptions.inverse-label" }, needs: 4.5 });
  expect(problems[0]!.message).toContain("approval pending: add a reason for the inverse-label exception, which lowers nothing until a person gives one");
  expect(breacan(dir, "review").stdout).toContain(`approve  pending: [contrast.exceptions.inverse-label] in theme.toml has no why; a person approves it with breacan review --approve ${PAIR} --reason "…"`);
  expect(breacan(dir, "review", "--approve", PAIR, "--reason", REASON).exitCode).toBe(0);
  expect(theme(dir)).toContain("[contrast.exceptions.inverse-label]");
  expect(theme(dir)).toContain(`why = "${REASON}"`);
  expect(theme(dir)).not.toContain("text-inverse-on-surface-inverse");
  expect(report(dir).problems).toEqual([]);
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("a pending or approved exception whose pair passes excepts nothing, and fails", () => {
  // A dark clay under the inverse text, so every pair passes.
  const passing = (why: string) => {
    const dir = project(`\n[contrast.exceptions.inverse-label]\nfg = "color.text.inverse"\nbg = "color.surface.inverse"\nmin = 3${why}\n`);
    writeFileSync(join(dir, "theme.toml"), theme(dir).replace('clay = "#c9a68a"', 'clay = "#3a2a1c"'));
    return dir;
  };
  for (const why of ["", `\nwhy = "${REASON}"`]) {
    const [problem] = report(passing(why)).problems;
    expect(problem).toMatchObject({ kind: "build", id: "build" });
    expect(problem!.message).toContain("the inverse-label exception color.text.inverse on color.surface.inverse reads");
    expect(problem!.message).toContain("so it excepts nothing; remove it");
  }
});

test("review --fix sets the nearest passing value, and --yes may fix", () => {
  const dir = project();
  const { fix } = report(dir).problems[0]!;
  const fixed = breacan(dir, "review", "--fix", ID, "--yes");
  expect(fixed.exitCode).toBe(0);
  expect(fixed.stdout).toContain(`set palette.sand = "${fix!.value}" in theme.toml`);
  expect(theme(dir)).toContain(`sand = "${fix!.value}"`);
  expect(theme(dir)).toContain('color.text.inverse = "sand"');
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("no fix is offered when setting it would add a problem elsewhere", () => {
  // The label on the dark accent also reads sand: the darker sand the inverse text needs would fail there.
  const dir = project();
  writeFileSync(join(dir, "theme.toml"), theme(dir).replace('color.accent.default = "rust"', 'color.accent.default = "ink"\ncolor.on-accent.default = "sand"'));
  const { problems } = report(dir);
  expect(problems.map((each) => each.id)).toEqual([ID]);
  expect(problems[0]!.fix).toBeUndefined();
  expect(breacan(dir, "review").stdout).toContain("fix      no value passes in every mode and family; edit it");
  expect(breacan(dir, "review", "--fix", ID).stderr).toContain(`review: ${ID} has no value that passes in every mode and family; edit it`);
});

test("a required pair on a role's own pair is a problem of its own, and ids hold when the theme gains [modes]", () => {
  const required = project(`\n[[contrast.pairs]]\nfg = "color.text.inverse"\nbg = "color.surface.inverse"\nmin = 7\n`);
  const { problems } = report(required);
  expect(problems.map(({ id, needs }) => [id, needs])).toEqual([[ID, 4.5], ["contrast:required:default:color.text.inverse:color.surface.inverse", 7]]);
  expect(problems[1]!.approve).toBeUndefined();
  expect(report(project(MODES)).problems[0]!.id).toBe(ID);
});

test("in a platform's family the pair is a problem of its own, the approval covers both families, and the fix holds in both", () => {
  const dir = project(`\n[system.plat.roles]\nplat.radius = "10px"\n`);
  cpSync(join(import.meta.dir, "fixtures/foundation/plat.ts"), join(dir, "plat.ts"));
  writeFileSync(join(dir, "breacan.config.ts"), 'import { defineConfig } from "breacan";\nimport plat from "./plat.ts";\n\nexport default defineConfig({ addons: [plat], options: { breacan: { path: "styles/tokens.css" } } });\n');
  const PLAT = "contrast:role:plat/default:color.text.inverse:color.surface.inverse";
  const { problems } = report(dir);
  expect(problems.map((each) => each.id)).toEqual([ID, PLAT]);
  expect(problems[1]).toMatchObject({ platform: "plat", approve: { id: PAIR, covers: [ID, PLAT] } });
  expect(problems[1]!.fix).toEqual(problems[0]!.fix!);
  expect(breacan(dir, "review", "--fix", PLAT).exitCode).toBe(0);
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("a fix for a system's own colour is written under its [system.<name>.roles] table", () => {
  const dir = project(`\n[system.mint.roles]\nmint.ink = "#f4f4f4"\n\n[[contrast.pairs]]\nfg = "mint.ink"\nbg = "color.surface.default"\nmin = 4.5\n`);
  writeFileSync(join(dir, "mint.ts"), `import { defineAddon, defineBase } from "breacan";
export default defineAddon({ name: "mint", parts: [defineBase({ name: "mint", base: "neutral", system: true, tokens: () => ({ tokens: { mint: { $type: "color", ink: { $value: { colorSpace: "srgb", components: [0, 0, 0], hex: "#000000" } } } } }) })] });
`);
  writeFileSync(join(dir, "breacan.config.ts"), 'import { defineConfig } from "breacan";\nimport mint from "./mint.ts";\n\nexport default defineConfig({ addons: [mint], options: { breacan: { path: "styles/tokens.css" } } });\n');
  const problem = report(dir).problems.find((each) => each.token === "mint.ink")!;
  expect(problem.fix!.key).toBe("system.mint.roles.mint.ink");
  breacan(dir, "review", "--fix", problem.id);
  expect(theme(dir)).toContain(`[system.mint.roles]\nmint.ink = "${problem.fix!.value}"`);
});

test("an addon's key under the old platform table is refused before theme.toml is written", () => {
  const dir = project();
  // A check runs once the theme holds.
  writeFileSync(join(dir, "theme.toml"), 'name = "held"\n');
  writeFileSync(join(dir, "breacan.config.ts"), `import { defineAddon, defineConfig, defineOutput } from "breacan";

const old = defineAddon({ name: "old", parts: [defineOutput({ name: "old", write: () => [], checks: [{ name: "ink", run: () => [{
  message: "ink is low", fix: { key: "platform.mint.roles.mint.ink", value: "#000000" }, approve: { file: "./theme.toml", key: "modes.night.platform.mint.roles" },
}] }] })] });
export default defineConfig({ addons: [old], options: { breacan: { path: "styles/tokens.css" } } });
`);
  const before = theme(dir);
  const id = report(dir).problems.find((each) => each.kind === "old/ink")!.id;
  const fix = breacan(dir, "review", "--fix", id);
  expect(fix.exitCode).toBe(1);
  expect(fix.stderr).toContain("review: [platform.mint.roles] is now [system.mint.roles]; rename every platform table to system. Hand over system.mint.roles.mint.ink, not platform.mint.roles.mint.ink");
  const approval = breacan(dir, "review", "--approve", id, "--reason", REASON);
  expect(approval.stderr).toContain("Hand over modes.night.system.mint.roles.why, not modes.night.platform.mint.roles.why");
  expect(theme(dir)).toBe(before);
});

test("review writes nothing when theme.toml changes while it reads", () => {
  const dir = project();
  // An input that edits theme.toml each time the theme is read, as an editor saving in the meantime would.
  writeFileSync(join(dir, "breacan.config.ts"), `import { appendFileSync } from "node:fs";
import { defineAddon, defineConfig, defineInput } from "breacan";

const touch = defineAddon({ name: "touch", parts: [defineInput({ name: "touch", load: () => { appendFileSync("theme.toml", "# saved elsewhere\\n"); return {}; } })] });
export default defineConfig({ addons: [touch], options: { breacan: { path: "styles/tokens.css" } } });
`);
  const conflict = breacan(dir, "review", "--approve", PAIR, "--reason", REASON);
  expect(conflict.exitCode).toBe(1);
  expect(conflict.stderr).toContain("review: theme.toml changed while review read it, so nothing was written; run breacan review again");
  expect(theme(dir)).not.toContain("[contrast.exceptions");
  expect(theme(dir)).toContain("# saved elsewhere");
});

test("review refuses an unknown id, and a problem no exception covers", () => {
  const dir = project();
  expect(breacan(dir, "review", "--fix", "contrast:night:x").stderr).toContain(`review: there is no problem "contrast:night:x"; the problems are ${ID}`);
  expect(breacan(dir, "review", "--approve", "pair:x:y", "--reason", "r").stderr).toContain(`review: there is no approval "pair:x:y"; the approvals are ${PAIR}`);
  const receipt = project();
  writeFileSync(join(receipt, "theme.toml"), theme(receipt).replace('clay = "#c9a68a"', 'clay = "#3a2a1c"'));
  expect(breacan(receipt, "build").exitCode).toBe(0);
  writeFileSync(join(receipt, "styles/tokens.css"), "/* edited */\n");
  const [stale] = report(receipt).problems;
  expect(stale).toMatchObject({ kind: "receipt", id: "receipt:styles/tokens.css", file: "styles/tokens.css" });
  expect(breacan(receipt, "review").stdout).toContain("fix      no automatic fix; edit styles/tokens.css");
  expect(breacan(receipt, "review", "--approve", stale!.id, "--reason", "r").stderr).toContain(`review: ${stale!.id} cannot be approved: its check takes no approval`);
});

test("review on a theme.toml that does not read lists its build problem", () => {
  const dir = project("\n[roles\n");
  const listed = breacan(dir, "review");
  expect(listed.exitCode).toBe(1);
  expect(listed.stdout).toContain("build\n  theme.toml: not valid TOML");
  expect(listed.stdout).toContain("approve  its check takes no approval");
  const fix = breacan(dir, "review", "--fix", ID);
  expect(fix.exitCode).toBe(1);
  expect(fix.stderr).toContain("review: nothing was written, since the theme does not read: theme.toml: not valid TOML");
});

test("an approval never takes the name of another pair's exception", () => {
  // A pending exception for the label on the accent already has the name the inverse pair would take.
  const dir = project(`\n[contrast.exceptions.text-inverse-on-surface-inverse]\nfg = "color.on-accent.default"\nbg = "color.accent.default"\nmin = 3\n`);
  writeFileSync(join(dir, "theme.toml"), theme(dir).replace('color.accent.default = "rust"', 'color.accent.default = "rust"\ncolor.on-accent.default = "sand"'));
  const approved = breacan(dir, "review", "--approve", PAIR, "--reason", REASON);
  expect(approved.stdout).toContain("set contrast.exceptions.text-inverse-on-surface-inverse-2.fg");
  expect(theme(dir)).toContain('[contrast.exceptions.text-inverse-on-surface-inverse]\nfg = "color.on-accent.default"\nbg = "color.accent.default"\nmin = 3\n');
  expect(theme(dir)).toContain(`[contrast.exceptions.text-inverse-on-surface-inverse-2]\nfg = "color.text.inverse"\nbg = "color.surface.inverse"\nmin = 1.54\nwhy = "${REASON}"\n`);
  expect(report(dir).problems.some((each) => each.approve?.id === PAIR)).toBe(false);
});
