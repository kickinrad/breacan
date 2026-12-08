// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The web platform through the real CLI on the Tokyo Material fixture: every output whose files need the web ones runs on
// the web, so `web: false` leaves them all out and the build still holds; and the web renderer writes Web's resolution.
import { expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { read, root, scratch } from "./helpers.ts";

const core = join(root, "packages/core");
const project = (config: string) => {
  const dir = scratch("breacan-web-platform-");
  cpSync(join(root, "packages/material/test/fixtures/tokyo-material"), dir, { recursive: true });
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  for (const addon of ["material", "tailwind"]) symlinkSync(join(root, "packages", addon), join(dir, `node_modules/@breacan/${addon}`));
  writeFileSync(join(dir, "breacan.config.ts"), config);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const CONFIG = (platforms: string) => `import { defineConfig } from "breacan";
import web from "breacan/web";
import material from "@breacan/material";
import tailwind from "@breacan/tailwind";

export default defineConfig({ addons: [web, material, tailwind], platforms: ${platforms} });
`;

test("web: false on Tokyo Material leaves out every output that needs the web files, and the build and check hold", () => {
  const on = project(CONFIG('{ web: "branded" }'));
  const built = breacan(on, "build");
  expect(built.stderr).toBe("");
  const written = built.stdout.split("\n").filter((line) => line.startsWith("wrote ")).map((line) => line.slice(6));
  expect(written.length).toBeGreaterThan(3);
  const off = project(CONFIG("{ web: false }"));
  const quiet = breacan(off, "build");
  expect(quiet.stderr).toBe("");
  expect(quiet.exitCode).toBe(0);
  // Each of them runs on the web alone, so none writes: only the receipt is left.
  expect(quiet.stdout.split("\n").filter((line) => line.startsWith("wrote "))).toEqual(["wrote breacan.receipt.json"]);
  for (const file of written.filter((each) => each !== "breacan.receipt.json")) expect(existsSync(join(off, file)), file).toBe(false);
  expect(breacan(off, "check").exitCode).toBe(0);
});

test("the web renderer writes components.css from Web's resolution, so a value only the followed system sets reaches it", () => {
  const dir = project(CONFIG('{ web: "branded" }'));
  // A system that sets a component token of its own: a 73px button border no other resolution holds.
  writeFileSync(join(dir, "wide.ts"), `import { defineAddon, defineBase } from "breacan";
export default defineAddon({ name: "wide", parts: [defineBase({ name: "wide", base: "tartan", system: true, tokens: () => ({ tokens: { comp: { button: { root: { "border-width": { $type: "dimension", $value: { value: 73, unit: "px" } } } } } } }) })] });
`);
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG('{ web: { follows: "wide", setting: "branded" } }').replace('import web from "breacan/web";', 'import web from "breacan/web";\nimport wide from "./wide.ts";').replace("addons: [web,", "addons: [wide, web,"));
  writeFileSync(join(dir, "theme.toml"), 'name = "wide"\n');
  const built = breacan(dir, "build");
  expect(built.stderr).toBe("");
  expect(read(dir, "ports/web/components.css")).toContain("73px");
});

test("Web follows Tartan by name on Tokyo Material, a theme founded on Material, and takes Tartan's family", () => {
  const material = project(CONFIG("{}"));
  expect(breacan(material, "build").stderr).toBe("");
  // Following Material, Web's stylesheet carries Material's own values: its type and its md-sys roles.
  expect(read(material, "src/styles/tokens.css")).toContain("--font-body: Roboto, sans-serif;");
  expect(read(material, "src/styles/tokens.css")).toContain("--md-sys-color-primary:");
  const tartan = project(CONFIG('{ web: { follows: "tartan" } }'));
  expect(breacan(tartan, "build").stderr).toBe("");
  expect(breacan(tartan, "check").exitCode).toBe(0);
  const css = read(tartan, "src/styles/tokens.css");
  // Tartan's family with the theme over it: the theme's surface stays, and none of Material's own values comes in.
  expect(css).not.toContain("Roboto");
  expect(css).not.toContain("--md-sys-");
  expect(css).toContain("--color-surface-default: #ebebeb");
  expect(JSON.parse(breacan(tartan, "check", "--json").stdout).platforms.web).toEqual({ follows: "tartan", setting: "theme" });
});
