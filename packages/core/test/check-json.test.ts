// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan check --json` on a project with a foundation, a kit and its own tables: the CLI run as a consumer runs it,
// reporting the foundation and where each value comes from.
import { afterAll, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CheckReport } from "../src/addon.ts";

const core = join(import.meta.dir, "..");
const fixture = join(import.meta.dir, "fixtures/foundation");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// A copy of the fixture with the core installed beside it. `theme` replaces its theme.toml.
const project = (theme?: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-foundation-"));
  dirs.push(dir);
  cpSync(fixture, dir, { recursive: true });
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  if (theme !== undefined) writeFileSync(join(dir, "theme.toml"), theme);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const checkJson = (dir: string) => {
  const { exitCode, stdout } = breacan(dir, "check", "--json");
  return { exitCode, report: JSON.parse(stdout) as CheckReport };
};
const KIT = { source: "kit", kit: "kit/theme.toml" };

test("check --json reports the foundation, the kits and each value's source, a text style split by field", () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { exitCode, report } = checkJson(dir);
  expect(exitCode).toBe(0);
  expect(report.ok).toBe(true);
  expect(report.problems).toEqual([]);
  expect(report.theme!.foundation).toBe("plat");
  expect(report.theme!.kits).toEqual(["kit/theme.toml"]);
  const { light, dark } = report.theme!.sources;
  // The kit's default text colour, and its own in dark mode; the theme's accent in both modes.
  expect(light["color.text.default"]).toEqual(KIT);
  expect(dark["color.text.default"]).toEqual(KIT);
  expect(dark["palette.paper"]).toEqual(KIT);
  expect(light["palette.paper"]).toBeUndefined();
  expect(light["color.accent.default"]).toEqual({ source: "yours" });
  expect(dark["color.accent.default"]).toEqual({ source: "yours" });
  expect(light["palette.rust"]).toEqual({ source: "yours" });
  // The platform base's corner, and the neutral base's surface under it, are the foundation's.
  expect(light["corner.control"]).toEqual({ source: "foundation" });
  expect(light["color.surface.default"]).toEqual({ source: "foundation" });
  // The platform's own tokens: one the theme sets in [platform.plat.roles], one it leaves.
  expect(light["plat.radius"]).toEqual({ source: "yours" });
  expect(light["plat.gap"]).toEqual({ source: "foundation" });
  // A text style has one entry per field, each with one source, and none for the style as a whole.
  expect(light["type.body"]).toBeUndefined();
  expect(light["type.body.family"]).toEqual({ source: "foundation" });
  expect(light["type.body.size"]).toEqual({ source: "yours" });
  expect(light["type.body.weight"]).toEqual(KIT);
  expect(light["type.body.line-height"]).toEqual({ source: "foundation" });
});

test("check --json without a receipt fails with the problem as data and still reports the sources", () => {
  const { exitCode, report } = checkJson(project());
  expect(exitCode).toBe(1);
  expect(report.ok).toBe(false);
  expect(report.problems).toEqual([{ kind: "receipt", file: "breacan.receipt.json", message: "breacan.receipt.json is missing; run breacan build to make it, then commit it" }]);
  expect(report.theme!.foundation).toBe("plat");
});

test("base alone still names the foundation, and a chain with no platform base stands on breacan", () => {
  const listed = project('name = "listed"\nbase = ["plat", "./kit/theme.toml"]\n');
  expect(breacan(listed, "build").exitCode).toBe(0);
  expect(checkJson(listed).report.theme!.foundation).toBe("plat");
  const plain = project('name = "plain"\nbase = "./kit/theme.toml"\n');
  expect(breacan(plain, "build").exitCode).toBe(0);
  expect(checkJson(plain).report.theme!.foundation).toBe("breacan");
  const named = project('name = "named"\nfoundation = "breacan"\nbase = "./kit/theme.toml"\n');
  expect(breacan(named, "build").exitCode).toBe(0);
  expect(checkJson(named).report.theme!.foundation).toBe("breacan");
});

test("a foundation the chain contradicts, or one that is no platform base, fails and names why", () => {
  const says = (theme: string) => {
    const { exitCode, report } = checkJson(project(theme));
    expect(exitCode).toBe(1);
    expect(report.theme).toBeUndefined();
    expect(report.problems.map((each) => each.kind)).toEqual(["build"]);
    return report.problems[0]!.message;
  };
  expect(says('foundation = "breacan"\nbase = "plat"\n')).toContain('foundation is "breacan", but the theme starts from the platform base plat; a theme has one foundation');
  expect(says('foundation = "neutral"\n')).toContain('foundation "neutral" names a base that is not a platform base (platform bases: plat)');
  expect(says('foundation = "material"\n')).toContain('foundation "material" is not a base this project has (bases: neutral, plat); name "breacan", or add the addon that gives it');
  expect(says('foundation = ""\n')).toContain('foundation must name one, "breacan" or a platform base such as "material", not ""');
});

test("check --help lists --json, and check refuses an unknown flag", () => {
  const dir = project();
  expect(breacan(dir, "check", "--help").stdout).toContain("--json");
  expect(breacan(dir, "check", "--jsn").stderr).toContain('check: unknown option "--jsn"; the known options are --json');
});
