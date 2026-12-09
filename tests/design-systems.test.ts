// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Material and Apple as design systems, through the real CLI: a Material-founded project with Web, DTCG,
// DESIGN.md, Material, Apple and React Native builds and checks, writes one components.css (Material's), md-sys.css with
// the Web files, md-sys.tokens.json with the DTCG tokens and no Apple file, and lists only the four outputs. A theme
// that breaks Apple's increased-contrast colours fails the build before it writes anything.
import { expect, test } from "bun:test";
import { existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { read, root, scratch } from "./helpers";

const core = join(root, "packages/core");
const PROBE = `import { defineAddon, defineCommand } from "breacan";
const probe = defineAddon({ name: "probe", parts: [defineCommand({ name: "listed", summary: "s", run: async ({ outputs }) => { console.log(JSON.stringify((await outputs()).map((each) => [each.name, each.addon]))); } })] });
`;
const CONFIG = `import { defineConfig } from "breacan";
import dtcg from "breacan/dtcg";
import web from "breacan/web";
import apple from "@breacan/apple";
import designMd from "@breacan/design-md";
import material from "@breacan/material";
import reactNative from "@breacan/react-native";
${PROBE}export default defineConfig({ addons: [web, dtcg, designMd, material, apple, reactNative, probe], platforms: PLATFORMS });
`;

const project = (theme: string, platforms = "{}") => {
  const dir = scratch("breacan-design-systems-");
  writeFileSync(join(dir, "theme.toml"), theme);
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG.replace("PLATFORMS", platforms));
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  for (const addon of ["apple", "design-md", "material", "react-native"]) symlinkSync(join(root, "packages", addon), join(dir, "node_modules/@breacan", addon));
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const written = (dir: string) => (JSON.parse(read(dir, "breacan.receipt.json")).outputs as { path: string }[]).map((each) => each.path);

test("a Material-founded project with Web, DTCG, DESIGN.md, Material, Apple and React Native writes Material's files through Web and DTCG, and none of its own or Apple's", () => {
  const dir = project('name = "harbour"\nfoundation = "material"\n');
  const built = breacan(dir, "build");
  expect(built.exitCode, built.stderr).toBe(0);
  expect(breacan(dir, "check").exitCode).toBe(0);
  const files = written(dir);
  // One components.css, Material's, beside md-sys.css and the stylesheet.
  expect(files.filter((path) => path.endsWith("components.css"))).toEqual(["src/styles/components.css"]);
  expect(read(dir, "src/styles/components.css")).toContain("/* Material 3 anatomy */");
  // The base sets md.sys.color.* as roles, so the stylesheet holds them, and md-sys.css the rest of md.sys.
  expect(read(dir, "src/styles/tokens.css")).toContain("--md-sys-color-primary:");
  expect(read(dir, "src/styles/md-sys.css")).toContain("--md-sys-shape-corner-full: var(--corner-full);");
  // md-sys.tokens.json with the DTCG tokens, and the dark mode's differing names beside it: Material's base declares
  // a light and a dark mode.
  expect(files.filter((path) => path.startsWith("ports/tokens/")).sort()).toEqual(["ports/tokens/harbour.dark.tokens.json", "ports/tokens/harbour.resolver.json", "ports/tokens/harbour.tokens.json", "ports/tokens/md-sys.dark.tokens.json", "ports/tokens/md-sys.tokens.json"]);
  expect(JSON.parse(read(dir, "ports/tokens/md-sys.tokens.json")).md.sys.shape.corner.full.$value).toBe("{corner.full}");
  // Every file belongs to Web, DTCG, DESIGN.md or React Native: Material and Apple write none.
  expect(files.filter((path) => !/^(src\/styles\/|ports\/tokens\/|ports\/react-native\/|DESIGN\.md$)/.test(path))).toEqual([]);
  expect(files.some((path) => /apple|ios\.html|ports\/(md-sys|material)\//.test(path))).toBe(false);
  const listed = breacan(dir, "listed");
  expect(listed.stderr).toBe("");
  expect(JSON.parse(listed.stdout)).toEqual([["web", "web"], ["dtcg", "dtcg"], ["design-md", "@breacan/design-md"], ["react-native", "@breacan/react-native"]]);
});

test("a theme that breaks Apple's increased-contrast colours fails the build before any output writes", () => {
  // Navy reads on systemBlue (#0088ff) and not on its increased-contrast swatch; React Native puts iOS on. Android,
  // which would follow Material, where navy does not read on its primary, is off.
  const dir = project('name = "navy"\nfoundation = "apple"\n\n[roles]\ncolor.on-accent.default = "#001838"\n', "{ android: false }");
  const built = breacan(dir, "build");
  expect(built.exitCode).toBe(1);
  expect(built.stderr).toContain("@breacan/apple/increased-contrast: color.on-accent.default reads");
  expect(existsSync(join(dir, "breacan.receipt.json"))).toBe(false);
  expect(existsSync(join(dir, "src/styles/tokens.css"))).toBe(false);
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toContain("navy");
});

// The custom properties of a stylesheet's first :root block, by name.
const rootOf = (css: string) => new Map([...(css.match(/^:root \{\n([^}]*)\}/m)?.[1] ?? "").matchAll(/^ {2}(--[\w-]+): (.+);$/gm)].map(([, name, value]) => [name!, value!]));

test("components: false changes no colour: the harmonized status colours live in md-sys.css, which Web writes either way", () => {
  // Web follows Material at its own blend, so Material's error colour is harmonized to the theme's teal accent.
  const theme = 'name = "teal"\n\n[roles]\ncolor.accent.default = "#0a4d52"\n';
  const drawn = (components: boolean) => {
    const dir = project(theme, `{ web: { follows: "material", blend: "material" }, ios: false, android: false }, options: { web: { components: ${components} } }`);
    const built = breacan(dir, "build");
    expect(built.exitCode, built.stderr).toBe(0);
    // The stylesheets as a page loads them, in order: a later :root declaration wins.
    const sheets = ["tokens.css", "md-sys.css", ...(components ? ["components.css"] : [])].map((file) => rootOf(read(dir, `src/styles/${file}`)));
    const value = (name: string) => sheets.reduce<string | undefined>((found, each) => each.get(name) ?? found, undefined);
    return { dir, danger: value("--color-status-danger-default"), error: value("--md-sys-color-error") };
  };
  const off = drawn(false);
  const on = drawn(true);
  expect(off.error).toBe("#a43c00");
  expect(off.danger).toBe(off.error);
  expect(on).toMatchObject({ danger: off.danger, error: off.error });
  // components.css holds no status colour: md-sys.css is its one home.
  expect(read(on.dir, "src/styles/components.css")).not.toMatch(/--color-status-danger-default:/);
  expect(rootOf(read(off.dir, "src/styles/md-sys.css")).get("--color-status-danger-default")).toBe("#a43c00");
});

// A design system that extends another and adds nothing of its own, so it inherits every hook.
const CHILD = (base: string) => `import { defineAddon, defineBase } from "breacan";
export default defineAddon({ name: "child", parts: [defineBase({ name: "child", base: "${base}", system: true, tokens: () => ({ tokens: {} }) })] });
`;
const withChild = (dir: string, base: string) => {
  writeFileSync(join(dir, "child.ts"), CHILD(base));
  const config = read(dir, "breacan.config.ts");
  writeFileSync(join(dir, "breacan.config.ts"), `import child from "./child.ts";\n${config.replace("probe]", "probe, child]")}`);
  return dir;
};

test("a design system that extends Material draws Web through Material's hooks on its own family", () => {
  const dir = withChild(project('name = "harbour"\n', '{ web: { follows: "child" }, ios: false, android: false }'), "material");
  const built = breacan(dir, "build");
  expect(built.stderr).toBe("");
  expect(built.exitCode).toBe(0);
  expect(read(dir, "src/styles/components.css")).toContain("/* Material 3 anatomy */");
  expect(read(dir, "src/styles/md-sys.css")).toContain("--md-sys-shape-corner-full:");
  expect(existsSync(join(dir, "ports/tokens/md-sys.tokens.json"))).toBe(true);
  // Studio's Web column, Material's renderer drawing the child's family.
  writeFileSync(join(dir, "draw.ts"), 'import { defineAddon, defineCommand } from "breacan";\nexport default defineAddon({ name: "draw", parts: [defineCommand({ name: "draw", summary: "s", run: async ({ render }) => { console.log((await render(process.env.DRAWN!, process.env.PLATFORM as "web")).html.length > 0); } })] });\n');
  writeFileSync(join(dir, "breacan.config.ts"), `import draw from "./draw.ts";\n${read(dir, "breacan.config.ts").replace("child]", "child, draw]")}`);
  const page = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), "draw"], { cwd: dir, env: { ...process.env, DRAWN: "material", PLATFORM: "web" } });
  expect(page.stderr.toString()).toBe("");
  expect(page.stdout.toString()).toBe("true\n");
});

test("a design system that extends Apple draws iOS through Apple's renderer on its own family", () => {
  const dir = withChild(project('name = "harbour"\n', '{ ios: { follows: "child" }, android: false }'), "apple");
  writeFileSync(join(dir, "draw.ts"), 'import { defineAddon, defineCommand } from "breacan";\nexport default defineAddon({ name: "draw", parts: [defineCommand({ name: "draw", summary: "s", run: async ({ render }) => { console.log((await render("apple", "ios")).html.includes("harbour")); } })] });\n');
  writeFileSync(join(dir, "breacan.config.ts"), `import draw from "./draw.ts";\n${read(dir, "breacan.config.ts").replace("child]", "child, draw]")}`);
  const page = breacan(dir, "draw");
  expect(page.stderr).toBe("");
  expect(page.stdout).toBe("true\n");
});

test("a kit named md-sys builds beside Material's md-sys files, which keep their names, and the kit's own take md-sys-kit", () => {
  const dir = project('name = "md-sys"\nfoundation = "material"\n', "{ ios: false, android: false }");
  const built = breacan(dir, "build");
  // Never silent: the build says why the kit's files have another name.
  expect(built.stderr).toBe("warning: dtcg: a file of the system Web follows takes the name md-sys.tokens.json or one beside it, so the kit's own DTCG files are md-sys-kit.tokens.json and md-sys-kit.resolver.json\n");
  expect(built.exitCode).toBe(0);
  expect(written(dir).filter((path) => path.startsWith("ports/tokens/")).sort()).toEqual(["ports/tokens/md-sys-kit.dark.tokens.json", "ports/tokens/md-sys-kit.resolver.json", "ports/tokens/md-sys-kit.tokens.json", "ports/tokens/md-sys.dark.tokens.json", "ports/tokens/md-sys.tokens.json"]);
  expect(JSON.parse(read(dir, "ports/tokens/md-sys.tokens.json")).md.sys.shape.corner.full.$value).toBe("{corner.full}");
  const resolver = JSON.parse(read(dir, "ports/tokens/md-sys-kit.resolver.json"));
  expect(resolver.name).toBe("md-sys");
  expect(resolver.sets.base.sources).toEqual([{ $ref: "md-sys-kit.tokens.json" }]);
  expect(resolver.modifiers.mode.contexts.dark).toEqual([{ $ref: "md-sys-kit.dark.tokens.json" }]);
  expect(breacan(dir, "check").exitCode).toBe(0);
});

test("Material's and Apple's removed options give a line for any value: a string quoted, anything else by its key", () => {
  const options = (block: string) => {
    const dir = project('name = "harbour"\n', `{}, options: ${block}`);
    const built = breacan(dir, "build");
    expect(built.exitCode).toBe(1);
    return built.stderr;
  };
  expect(options('{ "@breacan/material": { sysPath: 1n } }')).toBe('breacan: @breacan/material: the option "sysPath" is gone; remove sysPath from the "@breacan/material" options: the Web output writes md-sys.css in its folder (options.web.path), and the DTCG output writes md-sys.tokens.json in its own (options.dtcg.path)\n');
  expect(options('{ "@breacan/material": { webPath: (() => { const loop: Record<string, unknown> = {}; loop.loop = loop; return loop; })() } }')).toBe('breacan: @breacan/material: the option "webPath" is gone; remove webPath from the "@breacan/material" options: the Web output writes Material\'s components.css in its folder (options.web.path)\n');
  expect(options('{ "@breacan/material": { sysPath: "ports/md" } }')).toContain('remove sysPath: "ports/md" from');
  expect(options('{ "@breacan/apple": { path: 1n } }')).toBe('breacan: @breacan/apple: the option "path" is gone; remove path from the "@breacan/apple" options: Apple is a design system, which writes no files; studio draws its page on iOS, so switch iOS on if no output runs there, under platforms in breacan.config.ts: platforms: { ios: "theme" }\n');
  expect(options('{ "@breacan/apple": { path: "ports/apple" } }')).toContain('remove path: "ports/apple" from');
});
