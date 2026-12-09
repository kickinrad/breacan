// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What the addon writes by who follows Material, through the real CLI: its names and stylesheet only where Web follows
// it, no preview page ever, no platform of its own, and its guidance in a Material foundation's DESIGN.md.
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build, kits, prepare, root } from "../../../tests/golden.ts";
import { scratch } from "../../../tests/helpers.ts";
import { pageOf } from "./page.ts";

const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(root, "packages/core/bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};

// A project with every web output and Material, and React Native when `phones`, built.
const built = (theme: string, platforms = "{}", phones = false) => {
  const dir = scratch("breacan-material-follows-");
  writeFileSync(join(dir, "theme.toml"), theme);
  writeFileSync(join(dir, "breacan.config.ts"), `import { defineConfig } from "breacan";
import dtcg from "breacan/dtcg";
import web from "breacan/web";
import material from "@breacan/material";
import tailwind from "@breacan/tailwind";
${phones ? 'import reactNative from "@breacan/react-native";\n' : ""}export default defineConfig({ addons: [web, dtcg, tailwind, material${phones ? ", reactNative" : ""}], platforms: ${platforms} });
`);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(join(root, "packages/core"), join(dir, "node_modules/breacan"));
  for (const addon of ["material", "tailwind", "react-native"]) symlinkSync(join(root, "packages", addon), join(dir, "node_modules/@breacan", addon));
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 0, stderr: "" });
  const { outputs } = JSON.parse(readFileSync(join(dir, "breacan.receipt.json"), "utf8")) as { outputs: { path: string }[] };
  return { dir, written: outputs.map((each) => each.path), read: (path: string) => readFileSync(join(dir, path), "utf8") };
};

test("a kit with no foundation builds web files with no --md-sys- name, though Material is installed", () => {
  const { dir, written, read } = built('name = "plain"\n');
  expect(written).toContain("src/styles/tokens.css");
  expect(written.filter((path) => path.includes("md-sys"))).toEqual([]);
  for (const path of written) expect(read(path), path).not.toContain("--md-sys-");
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0, stderr: "" });
  // Material could draw a phone, and no phone appears: no installed output runs on one.
  expect(Object.keys(JSON.parse(breacan(dir, "check", "--json").stdout).platforms)).toEqual(["web"]);
});

// Who draws each platform, and Android's page from Material's renderer, through a command added to the project for the run.
const DRAWS = `import { defineAddon, defineCommand } from "breacan";
const probe = defineAddon({ name: "probe", parts: [defineCommand({ name: "draws", summary: "s", run: async ({ drawer, render }) => {
  const drawers = { web: await drawer("web"), ios: await drawer("ios"), android: await drawer("android") };
  console.log(JSON.stringify({ drawers, android: (await render(drawers.android, "android")).html }));
} })] });
`;

const PROBE = `import { defineAddon, defineCommand } from "breacan";
const probe = defineAddon({ name: "probe", parts: [defineCommand({ name: "drawn", summary: "s", run: async ({ args, render }) => {
  console.log(JSON.stringify(await render(args[0], args[1]).then((page) => ({ html: page.html }), (error) => ({ error: error.message }))));
} })] });
`;

test("an output that runs on Android makes it appear, and Material's renderer draws it", () => {
  const { dir } = built('name = "phones"\n\n[roles]\ncolor.accent.default = "#0a4d52"\n', '{ android: "material" }', true);
  expect(Object.keys(JSON.parse(breacan(dir, "check", "--json").stdout).platforms)).toEqual(["web", "ios", "android"]);
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  writeFileSync(join(dir, "breacan.config.ts"), `${DRAWS}${config.replace("addons: [", "addons: [probe, ")}`);
  const said = breacan(dir, "draws");
  writeFileSync(join(dir, "breacan.config.ts"), config);
  expect(said.stderr).toBe("");
  const { drawers, android } = JSON.parse(said.stdout);
  // Android follows Material, its default; iOS follows the foundation, as Apple is not installed, and Web too, so
  // Tartan's renderer draws both.
  expect(drawers).toEqual({ web: "tartan", ios: "tartan", android: "material" });
  // At Material's own blend, Android's page draws Material's primary, where Web's draws the theme's accent.
  const primary = (html: string) => html.match(/--md-sys-color-primary: ([^;]+);/)?.[1];
  expect(primary(android)).toBeDefined();
  expect(primary(android)).not.toBe(primary(pageOf(dir)));
});

test("Material's renderer draws a platform that follows another system in Material's own values, and refuses one that is off", () => {
  // Web and Android off, and iOS following the foundation: no platform follows Material. Its renderer is its base's,
  // so the core resolves Material's values for it (docs/addons.md, "Design systems").
  const { dir } = built('name = "phones"\n', "{ web: false, android: false }", true);
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  writeFileSync(join(dir, "breacan.config.ts"), `${PROBE}${config.replace("addons: [", "addons: [probe, ")}`);
  const [ios, web] = [breacan(dir, "drawn", "material", "ios"), breacan(dir, "drawn", "material", "web")];
  writeFileSync(join(dir, "breacan.config.ts"), config);
  expect(ios.stderr).toBe("");
  // Material's light surface: md.sys.color.surface is md.ref.palette.neutral98, #fef7ff (material/material.tokens.json).
  expect(JSON.parse(ios.stdout).html).toMatch(/:root \{\n  color-scheme: light;\n  --color-surface-default: #fef7ff;/);
  expect(JSON.parse(web.stdout).error).toStartWith("web is not on here");
});

test("where Web follows Material, the Web output writes Material's components.css and md-sys.css, the DTCG output md-sys.tokens.json, and Material writes nothing of its own", () => {
  for (const [theme, platforms] of [['name = "on"\nfoundation = "material"\n', "{}"], ['name = "followed"\n', '{ web: { follows: "material" } }']] as const) {
    const { written, read } = built(theme, platforms);
    expect(written.filter((path) => path.endsWith("components.css"))).toEqual(["src/styles/components.css"]);
    expect(read("src/styles/components.css")).toContain("/* Material 3 anatomy */");
    expect(read("src/styles/md-sys.css")).toContain("--md-sys-shape-corner-small:");
    expect(JSON.parse(read("ports/tokens/md-sys.tokens.json")).md.sys.shape.corner.small.$value).toBe("{corner.control}");
    expect(written.filter((path) => !/^(src\/styles|ports\/tokens|ports\/tailwind)\//.test(path))).toEqual([]);
  }
});

test("Tokyo Material's fixture names no old per-output look option, builds, and its DESIGN.md has Material's guidance under From Material 3", () => {
  const kit = kits.find((each) => each.name === "tokyo-material")!;
  const dir = scratch("breacan-material-tokyo-");
  prepare(kit, dir);
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).not.toMatch(/\b(look|sysLook|webLook|iosLook|androidLook)\b\s*:/);
  const files = build(kit, dir);
  expect(Object.keys(files["design-md"]!)).toEqual(["DESIGN.md"]);
  const design = readFileSync(join(dir, "DESIGN.md"), "utf8");
  expect(design).toContain("\n## From Material 3\n\nAnswer from Material's sources, in this order");
  expect(design).toContain("1. **Tokens first.** `@breacan/material`");
});

test("each option Material took as an output fails by name, with the line to write", () => {
  const { dir } = built('name = "on"\nfoundation = "material"\n');
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  const said = (options: Record<string, string>) => {
    writeFileSync(join(dir, "breacan.config.ts"), config.replace("platforms: {}", `platforms: {}, options: { "@breacan/material": ${JSON.stringify(options)} }`));
    return breacan(dir, "build");
  };
  const sys = said({ sysPath: "ports/md-sys" });
  expect(sys.exitCode).toBe(1);
  expect(sys.stderr).toContain('@breacan/material: the option "sysPath" is gone; remove sysPath: "ports/md-sys" from the "@breacan/material" options: the Web output writes md-sys.css in its folder (options.web.path), and the DTCG output writes md-sys.tokens.json in its own (options.dtcg.path)');
  const web = said({ webPath: "ports/material" });
  expect(web.exitCode).toBe(1);
  expect(web.stderr).toContain('@breacan/material: the option "webPath" is gone; remove webPath: "ports/material" from the "@breacan/material" options: the Web output writes Material\'s components.css in its folder (options.web.path)');
  for (const old of ["sysLook", "webLook"]) expect(said({ [old]: "branded" }).stderr).toContain(`the option "${old}" is gone; set Web's blend instead, under platforms in breacan.config.ts: platforms: { web: { follows: "material", blend: "branded" } }`);
  writeFileSync(join(dir, "breacan.config.ts"), config);
  expect(breacan(dir, "build").exitCode).toBe(0);
});
