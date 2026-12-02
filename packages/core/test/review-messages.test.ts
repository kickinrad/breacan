// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// A sweep over what Review can show: the problem messages `breacan check --json` gives for a range of mistakes in
// theme.toml. None names a theme.toml section in brackets, such as `[contrast.exceptions.x]`; a bracket that starts an
// array value, such as `["Inter"]`, is value syntax and stays.
import { afterAll, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CheckReport } from "../src/addon.ts";

const core = join(import.meta.dir, "..");
const fixture = join(import.meta.dir, "fixtures/review");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const PAIR = 'fg = "color.text.inverse"\nbg = "color.surface.inverse"';
// What a section name looks like: brackets around a bare name.
const SECTION = /\[\[?[a-z][\w.<>${}-]*\]\]?/;
const MISTAKES: Record<string, string> = {
  "a pending exception": `\n[contrast.exceptions.inverse]\n${PAIR}\nmin = 1\n`,
  "an exception with an unknown key": `\n[contrast.exceptions.inverse]\n${PAIR}\nmin = 1\nwhy = "a"\nmode = 1\n`,
  "an exception that excepts nothing": `\n[contrast.exceptions.plain]\nfg = "color.text.default"\nbg = "color.surface.default"\nmin = 1\nwhy = "a"\n`,
  "an exception for a pair no role holds": `\n[contrast.exceptions.odd]\nfg = "palette.rust"\nbg = "color.surface.default"\nmin = 3\nwhy = "a"\n`,
  "an exception that drops nothing": `\n[contrast.exceptions.gone]\ndrop = true\n`,
  "an unknown contrast key": "\n[contrast]\nteal = 1\n",
  "a required pair no mode has": '\n[[contrast.pairs]]\nfg = "color.text.default"\nbg = "palette.nothing"\nmin = 3\n',
  "a required pair that fails": '\n[[contrast.pairs]]\nfg = "palette.clay"\nbg = "palette.paper"\nmin = 7\n',
  "an unknown fonts key": '\n[fonts]\nserif = "x"\n',
  "a mode with an unknown key": '\n[modes]\ndefault = "night"\n[modes.day]\nmedia = "(x)"\ncolors = 1\n',
  "a mode with no media": '\n[modes]\ndefault = "night"\n[modes.day]\nscheme = "light"\n',
  "a platform with no base": "\n[platform.pear.roles]\nx = 1\n",
  "a token no palette colour names": '\n[tokens]\nfoo.x = "nowhere"\n',
  "a derived colour that reads nothing": '\n[derived.a]\ntint = { over = "nothing", with = "rust", amount = 0.5 }\n',
};

const project = (extra: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-messages-"));
  dirs.push(dir);
  cpSync(fixture, dir, { recursive: true });
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  writeFileSync(join(dir, "theme.toml"), `${readFileSync(join(dir, "theme.toml"), "utf8")}${extra}`);
  return dir;
};

for (const [mistake, extra] of Object.entries(MISTAKES)) {
  test(`${mistake} shows a message with no section name`, () => {
    const { stdout } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "check", "--json"], { cwd: project(extra) });
    const { problems } = JSON.parse(stdout.toString()) as CheckReport;
    expect(problems.length).toBeGreaterThan(0);
    for (const { message } of problems) expect(message).not.toMatch(SECTION);
  });
}
