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
const ID = "contrast:default:color.text.inverse:color.surface.inverse";
const PAIR = { fg: "color.text.inverse", bg: "color.surface.inverse" };

test("check --json gives the failing pair as data: its id, background, ratios, the pair to approve and the fix", () => {
  const dir = project();
  const { problems } = report(dir);
  expect(problems).toHaveLength(1);
  const [problem] = problems;
  expect(problem).toMatchObject({ id: ID, kind: "contrast", token: "color.text.inverse", bg: "color.surface.inverse", mode: "default", reads: 1.54, needs: 4.5, pair: PAIR });
  expect(problem!.fix!.key).toBe("roles.color.text.inverse");
  expect(problem!.fix!.value).toMatch(/^#[0-9a-f]{6}$/);
  // The id holds from run to run.
  expect(report(dir).problems[0]!.id).toBe(ID);
});

test("review lists the pair with fix, edit and approve; an approval with a reason records it and the check passes", () => {
  const dir = project();
  expect(breacan(dir, "check").exitCode).toBe(1);
  const listed = breacan(dir, "review");
  expect(listed.exitCode).toBe(1);
  expect(listed.stdout).toContain(ID);
  expect(listed.stdout).toContain(`fix      breacan review --fix ${ID}, which sets roles.color.text.inverse = "#`);
  expect(listed.stdout).toContain("edit     theme.toml roles.color.text.inverse, by hand or with the agent");
  expect(listed.stdout).toContain(`approve  breacan review --approve ${ID} --reason "…"`);
  expect(listed.stderr).toContain("review: 1 problem to resolve");

  // No reason, no approval.
  expect(breacan(dir, "review", "--approve", ID).stderr).toContain(`review: an approval needs a reason: --approve ${ID} --reason "…"`);
  const approved = breacan(dir, "review", "--approve", ID, "--reason", "a tooltip carries a short label");
  expect(approved.exitCode).toBe(0);
  expect(approved.stdout).toContain("nothing to review: breacan check passes");
  const theme = readFileSync(join(dir, "theme.toml"), "utf8");
  expect(theme).toContain('[contrast.exceptions.text-inverse-on-surface-inverse]\nfg = "color.text.inverse"\nbg = "color.surface.inverse"\nmin = 1.54\nwhy = "a tooltip carries a short label"\n');
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("with --yes no approval is recorded: the pair stays pending and the check still fails", () => {
  const dir = project();
  const before = readFileSync(join(dir, "theme.toml"), "utf8");
  const agent = breacan(dir, "review", "--approve", ID, "--reason", "an agent's guess", "--yes");
  expect(agent.exitCode).toBe(1);
  expect(agent.stderr).toContain(`only a person approves, so ${ID} stays pending and breacan check still fails`);
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe(before);
  expect(breacan(dir, "check").exitCode).toBe(1);
});

test("an exception with no why is pending: it lowers nothing, review says so, and a person's approval fills in the reason", () => {
  const dir = project(`\n[contrast.exceptions.inverse-label]\nfg = "color.text.inverse"\nbg = "color.surface.inverse"\nmin = 1.5\n`);
  expect(breacan(dir, "build").exitCode).toBe(1);
  const [problem] = report(dir).problems;
  expect(problem).toMatchObject({ id: ID, exception: "inverse-label", pending: true, needs: 4.5 });
  expect(problem!.message).toContain("[contrast.exceptions.inverse-label] has no why, so it lowers nothing until a person approves it");
  expect(breacan(dir, "review").stdout).toContain(`approve  pending: [contrast.exceptions.inverse-label] has no why; a person approves it with breacan review --approve ${ID} --reason "…"`);
  expect(breacan(dir, "review", "--approve", ID, "--reason", "a tooltip carries a short label").exitCode).toBe(0);
  const theme = readFileSync(join(dir, "theme.toml"), "utf8");
  expect(theme).toContain("[contrast.exceptions.inverse-label]");
  expect(theme).toContain('why = "a tooltip carries a short label"');
  expect(theme).not.toContain("text-inverse-on-surface-inverse");
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("review --fix sets the nearest passing value, and --yes may fix", () => {
  const dir = project();
  const { fix } = report(dir).problems[0]!;
  const fixed = breacan(dir, "review", "--fix", ID, "--yes");
  expect(fixed.exitCode).toBe(0);
  expect(fixed.stdout).toContain(`set roles.color.text.inverse = "${fix!.value}" in theme.toml`);
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toContain(`color.text.inverse = "${fix!.value}"`);
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("review refuses an unknown id, and a problem no exception covers", () => {
  const dir = project();
  expect(breacan(dir, "review", "--fix", "contrast:night:x").stderr).toContain(`review: there is no problem "contrast:night:x"; the problems are ${ID}`);
  const receipt = project();
  expect(breacan(receipt, "build").exitCode).toBe(1);
  writeFileSync(join(receipt, "theme.toml"), readFileSync(join(receipt, "theme.toml"), "utf8").replace('clay = "#c9a68a"', 'clay = "#3a2a1c"'));
  expect(breacan(receipt, "build").exitCode).toBe(0);
  writeFileSync(join(receipt, "styles/tokens.css"), "/* edited */\n");
  const [stale] = report(receipt).problems;
  expect(stale).toMatchObject({ kind: "receipt", id: "receipt:styles/tokens.css", file: "styles/tokens.css" });
  expect(breacan(receipt, "review", "--approve", stale!.id, "--reason", "r").stderr).toContain(`review: ${stale!.id} cannot be approved: only a contrast pair takes an exception`);
});

test("review on a theme.toml that does not read lists its build problem", () => {
  const dir = project("\n[roles\n");
  const listed = breacan(dir, "review");
  expect(listed.exitCode).toBe(1);
  expect(listed.stdout).toContain("build\n  theme.toml: not valid TOML");
  expect(listed.stdout).toContain("approve  only a contrast pair takes an exception");
});
