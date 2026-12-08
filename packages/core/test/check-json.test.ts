// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan check --json` on a project with a foundation, a kit and its own tables: the CLI run as a consumer runs it,
// reporting the foundation and where each value comes from.
import { afterAll, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
const KIT = { source: "kit", kit: "kit/theme.toml" } as const;

test("check --json reports the foundation, the kits and who supplied each value, a text style split by field", () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  const { exitCode, report } = checkJson(dir);
  expect(exitCode).toBe(0);
  expect(report.ok).toBe(true);
  expect(report.problems).toEqual([]);
  expect(report.theme!.foundation).toBe("plat");
  expect(report.theme!.kits).toEqual([{ file: "kit/theme.toml", name: "kit" }]);
  const { light, dark } = report.theme!.sources!;
  // The kit binds the text to ink, and the project gives ink its own colour, so the value is the project's. In dark
  // mode the kit binds it to its own paper.
  expect(light["color.text.default"]).toEqual({ source: "theme" });
  expect(light["palette.ink"]).toEqual({ source: "theme" });
  expect(dark["color.text.default"]).toEqual(KIT);
  expect(dark["palette.paper"]).toEqual(KIT);
  expect(light["palette.paper"]).toBeUndefined();
  expect(light["color.accent.default"]).toEqual({ source: "theme" });
  expect(dark["color.accent.default"]).toEqual({ source: "theme" });
  // The tartan base aliases the accent text and the focus ring to the accent, which the project sets.
  expect(light["color.text.accent"]).toEqual({ source: "theme" });
  expect(light["color.focus"]).toEqual({ source: "theme" });
  // The foundation's values have no entry: the platform's corner, and the tartan surface under it.
  expect(light["corner.control"]).toBeUndefined();
  expect(light["color.surface.default"]).toBeUndefined();
  expect(new Set(Object.values(light).map((each) => each.source))).toEqual(new Set(["theme", "kit"]));
  // The platform's own tokens: one the theme sets in [system.plat.roles], one it leaves.
  expect(light["plat.radius"]).toEqual({ source: "theme" });
  expect(light["plat.gap"]).toBeUndefined();
  // An input's palette colour and its own token are the theme's, as is the display face, which follows the body face the
  // theme sets alone.
  expect(light["palette.swatch-1"]).toEqual({ source: "theme" });
  expect(light["swatch.gap"]).toEqual({ source: "theme" });
  expect(light["font.body"]).toEqual({ source: "theme" });
  expect(light["font.display"]).toEqual({ source: "theme" });
  // A text style has one entry per field that is not the foundation's, and none for the style as a whole.
  expect(light["type.body"]).toBeUndefined();
  expect(light["type.body.family"]).toBeUndefined();
  expect(light["type.body.size"]).toEqual({ source: "theme" });
  expect(light["type.body.weight"]).toEqual(KIT);
  expect(light["type.body.line-height"]).toBeUndefined();
});

test("check --json without a receipt fails with the problem as data and still reports the sources", () => {
  const { exitCode, report } = checkJson(project());
  expect(exitCode).toBe(1);
  expect(report.ok).toBe(false);
  expect(report.problems).toEqual([{ kind: "receipt", id: "receipt:breacan.receipt.json", file: "breacan.receipt.json", message: "breacan.receipt.json is missing; run breacan build to make it, then commit it" }]);
  expect(report.theme!.foundation).toBe("plat");
  expect(report.theme!.sources!.light!["color.accent.default"]).toEqual({ source: "theme" });
});

test("check --json on a failing contrast pair keeps the foundation, the kits and the sources", () => {
  const dir = project(readFileSync(join(fixture, "theme.toml"), "utf8").replace(`type.body.size = "17px"`, `type.body.size = "17px"\ncolor.text.default = "#c8c8c8"`));
  const { exitCode, report } = checkJson(dir);
  expect(exitCode).toBe(1);
  const failing = report.problems.find((each) => each.id === "contrast:role:default:color.text.default:color.surface.default");
  expect(failing).toMatchObject({ kind: "contrast", token: "color.text.default", bg: "color.surface.default", mode: "light", check: "role", needs: 4.5, approve: expect.objectContaining({ id: "pair:color.text.default:color.surface.default", record: expect.objectContaining({ fg: "color.text.default", bg: "color.surface.default" }) }) });
  expect(failing!.reads).toBeLessThan(4.5);
  // Every problem has its own id, though one token fails on several backgrounds in one mode.
  expect(new Set(report.problems.map((each) => each.id)).size).toBe(report.problems.length);
  expect(report.theme!.foundation).toBe("plat");
  expect(report.theme!.kits).toEqual([{ file: "kit/theme.toml", name: "kit" }]);
  expect(report.theme!.sources!.light!["color.text.default"]).toEqual({ source: "theme" });
  expect(report.theme!.sources!.dark!["color.text.default"]).toEqual(KIT);
});

test("check --json on an alias cycle fails with the build's problem, and keeps the layers but no sources", () => {
  const dir = project(`${readFileSync(join(fixture, "theme.toml"), "utf8")}\n[tokens]\n"loop.a" = { value = "{loop.b}", type = "dimension" }\n"loop.b" = { value = "{loop.a}", type = "dimension" }\n`);
  const { exitCode, report } = checkJson(dir);
  expect(exitCode).toBe(1);
  expect(report.problems.map((each) => each.kind)).toEqual(["build"]);
  expect(report.problems[0]!.message).toContain("loop.a");
  expect(report.theme!.foundation).toBe("plat");
  expect(report.theme!.sources).toBeUndefined();
});

test("check --json keeps the sources of the modes that compile when one mode's tables fail", () => {
  const dir = project(readFileSync(join(fixture, "theme.toml"), "utf8").replace("[modes.dark.roles]\n", '[modes.dark.roles]\ncolor.nothing = "#000000"\n'));
  const { exitCode, report } = checkJson(dir);
  expect(exitCode).toBe(1);
  expect(report.problems).toHaveLength(1);
  expect(report.problems[0]).toMatchObject({ kind: "build", id: "build" });
  expect(report.problems[0]!.message).toContain("modes.dark.roles color.nothing is not a role");
  expect(report.theme!.sources!.light!["color.accent.default"]).toEqual({ source: "theme" });
  expect(report.theme!.sources!.dark).toBeUndefined();
});

test("check --json on a breacan.config.ts that does not load prints its build problem as JSON", () => {
  const dir = project();
  writeFileSync(join(dir, "breacan.config.ts"), "export default {\n");
  const { exitCode, stdout, stderr } = breacan(dir, "check", "--json");
  expect(exitCode).toBe(1);
  expect(stderr).toBe("");
  const report = JSON.parse(stdout) as CheckReport;
  expect(report.ok).toBe(false);
  expect(report.problems).toHaveLength(1);
  expect(report.problems[0]).toMatchObject({ kind: "build", id: "build" });
  expect(report.problems[0]!.message).toContain("breacan.config.ts");
});

test("a foundation and themes name the foundation, and a theme that names none on a chain with no platform base stands on tartan", () => {
  const listed = project('name = "listed"\nfoundation = "plat"\ntheme = "./kit/theme.toml"\n');
  expect(breacan(listed, "build").exitCode).toBe(0);
  expect(checkJson(listed).report.theme!.foundation).toBe("plat");
  const plain = project('name = "plain"\ntheme = "./kit/theme.toml"\n');
  expect(breacan(plain, "build").exitCode).toBe(0);
  expect(checkJson(plain).report.theme!.foundation).toBe("tartan");
  const named = project('name = "named"\nfoundation = "tartan"\ntheme = "./kit/theme.toml"\n');
  expect(breacan(named, "build").exitCode).toBe(0);
  expect(checkJson(named).report.theme!.foundation).toBe("tartan");
});

test("a kit's custom foundation carries to an app that sets none, in check --json", () => {
  const app = project('name = "app"\ntheme = "./customkit/theme.toml"\n');
  expect(breacan(app, "build").exitCode).toBe(0);
  expect(checkJson(app).report.theme!.foundation).toBe("custom");
});

test("an app with no foundation on a platform kit, then a kit declaring tartan, stands on the platform", () => {
  const app = project('name = "app"\ntheme = ["./platkit/theme.toml", "./tartankit/theme.toml"]\n');
  expect(breacan(app, "build").exitCode).toBe(0);
  expect(checkJson(app).report.theme!.foundation).toBe("plat");
});

test("a foundation the chain contradicts, or a retired name for Tartan, fails and names the line to write", () => {
  const says = (theme: string) => {
    const { exitCode, report } = checkJson(project(theme));
    expect(exitCode).toBe(1);
    expect(report.theme).toBeUndefined();
    expect(report.problems.map((each) => each.kind)).toEqual(["build"]);
    return report.problems[0]!.message;
  };
  expect(says('foundation = "tartan"\ntheme = "./platkit/theme.toml"\n')).toContain('foundation is "tartan", but the theme starts from the design system plat (the themes it starts from included: platkit/theme.toml); a theme has one foundation');
  expect(says('foundation = "breacan"\n')).toContain('foundation "breacan" is gone: the built-in design system is Tartan now; write foundation = "tartan"');
  expect(says('foundation = "neutral"\n')).toContain('foundation "neutral" is gone: the built-in design system is Tartan now; write foundation = "tartan"');
  expect(says('foundation = "scheme"\n')).toContain('foundation "scheme" is Tartan\'s seeded base, not a foundation; write foundation = "tartan"');
  expect(says('foundation = "material"\n')).toContain('foundation "material" is not one this project has; name "tartan", or add the addon that gives "material"');
  expect(says('foundation = ""\n')).toContain('foundation must name one, "tartan" or a base such as "material", not ""');
});

test("check --help lists --json, and check refuses an unknown flag", () => {
  const dir = project();
  expect(breacan(dir, "check", "--help").stdout).toContain("--json");
  expect(breacan(dir, "check", "--jsn").stderr).toContain('check: unknown option "--jsn"; the known options are --json');
});

test("check --json gives the theme's name only when theme.toml states one, and a stated name of theme counts", () => {
  const kit = `${readFileSync(join(fixture, "theme.toml"), "utf8")}`;
  const nameless = project(kit.replace(/^name = .*\n/m, ""));
  expect(checkJson(nameless).report.theme).not.toHaveProperty("name");
  expect(checkJson(project(kit.replace(/^name = .*\n/m, 'name = "theme"\n'))).report.theme!.name).toBe("theme");
  expect(checkJson(project()).report.theme!.name).toBe("foundation");
});
