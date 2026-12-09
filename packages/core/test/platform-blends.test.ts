// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The platforms and their one blend, through the real CLI on a fixture: which platforms appear, the system each
// follows, `breacan blend <platform>`, `false` and `follows` in the config's platforms map, and each way a bad entry fails.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Addon, Platform } from "../src/addon.ts";
import { drawerOf } from "../src/platforms.ts";
import { builtins } from "../src/builtins.ts";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// Two stand-in systems, `fruit` the default for iOS and `mint` for Android, and an app output on both that writes the
// spacing each platform's family holds.
const ADDON = `import { defineAddon, defineBase, defineOutput } from "breacan";
const system = (name, platform, px) => defineBase({ name, base: "tartan", system: true, defaultFor: [platform], tokens: () => ({ tokens: { space: { $type: "dimension", md: { $value: { value: px, unit: "px" } } }, [name]: { $type: "dimension", gap: { $value: { value: px, unit: "px" } } } } }) });
export default defineAddon({ name: "stand-ins", parts: [
  system("fruit", "ios", 11), system("mint", "android", 22),
  defineOutput({ name: "app", platforms: ["ios", "android"], write: ({ platforms }) => [{ path: "app.json", content: JSON.stringify(Object.fromEntries(Object.entries(platforms).map(([name, each]) => [name, { follows: each.follows, blend: each.blend, md: each.permutations[0].tokens.find((token) => token.path === "space.md").value, gap: each.permutations[0].tokens.find((token) => token.path === each.follows + ".gap")?.value }]))) }] }),
] });
`;
const THEME = 'name = "p"\n\n[roles]\nspace.md = "99px"\n';
const project = (platforms?: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-platform-blends-"));
  dirs.push(dir);
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  writeFileSync(join(dir, "theme.toml"), THEME);
  writeFileSync(join(dir, "stand-ins.ts"), ADDON);
  writeFileSync(join(dir, "breacan.config.ts"), `import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport standIns from "./stand-ins.ts";\nexport default defineConfig({ addons: [web, standIns], options: { web: { components: false } }${platforms ? `, platforms: ${platforms}` : ""} });\n`);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const read = (dir: string, file: string) => readFileSync(join(dir, file), "utf8");
const report = (dir: string) => JSON.parse(breacan(dir, "check", "--json").stdout);

test("each platform an output runs on appears, following its default system when installed and else the foundation", () => {
  const dir = project();
  expect(breacan(dir, "build").stderr).toBe("");
  expect(report(dir).platforms).toEqual({ web: { follows: "tartan", blend: "theme" }, ios: { follows: "fruit", blend: "theme" }, android: { follows: "mint", blend: "theme" } });
  // At theme, each platform's family keeps the theme's own value.
  expect(JSON.parse(read(dir, "app.json"))).toEqual({ ios: { follows: "fruit", blend: "theme", md: { value: 99, unit: "px" }, gap: { value: 11, unit: "px" } }, android: { follows: "mint", blend: "theme", md: { value: 99, unit: "px" }, gap: { value: 22, unit: "px" } } });
});

test("breacan blend web branded rewrites the config and the CSS, and check --json reports the new blend", () => {
  const dir = project();
  expect(breacan(dir, "build").exitCode).toBe(0);
  expect(read(dir, "src/styles/tokens.css")).toContain("--space-md: 99px;");
  expect(breacan(dir, "blend").stdout).toBe("web  follows tartan: theme\nios  follows fruit: theme\nandroid  follows mint: theme\n");
  const set = breacan(dir, "blend", "web", "branded");
  expect(set.stderr).toBe("");
  expect(set.stdout).toContain('set web to "branded" under platforms in breacan.config.ts');
  expect(read(dir, "breacan.config.ts")).toContain('platforms: {\n    web: "branded"');
  // Branded takes spacing from the system Web follows: Tartan's base, with none of the theme's values.
  expect(read(dir, "src/styles/tokens.css")).not.toContain("--space-md: 99px;");
  expect(report(dir)).toMatchObject({ ok: true, platforms: { web: { follows: "tartan", blend: "branded" } } });
  expect(breacan(dir, "blend", "web").stdout).toContain("  spacing   tartan\n");
});

test("the blend applies once per platform, and follows names another system", () => {
  const dir = project('{ ios: "branded", android: { follows: "fruit", blend: "fruit" } }');
  expect(breacan(dir, "build").stderr).toBe("");
  expect(JSON.parse(read(dir, "app.json"))).toEqual({
    ios: { follows: "fruit", blend: "branded", md: { value: 11, unit: "px" }, gap: { value: 11, unit: "px" } },
    android: { follows: "fruit", blend: "fruit", md: { value: 11, unit: "px" }, gap: { value: 11, unit: "px" } },
  });
  // A new blend for a platform that follows another system keeps that system in the config.
  expect(breacan(dir, "blend", "android", "theme").exitCode).toBe(0);
  expect(read(dir, "breacan.config.ts")).toContain('android: { follows: "fruit", blend: "theme" }');
});

test("false switches a platform off: it leaves the report and the outputs' platforms, and an output with none on does not run", () => {
  const dir = project("{ android: false }");
  expect(breacan(dir, "build").stderr).toBe("");
  expect(Object.keys(report(dir).platforms)).toEqual(["web", "ios"]);
  expect(Object.keys(JSON.parse(read(dir, "app.json")))).toEqual(["ios"]);
  writeFileSync(join(dir, "breacan.config.ts"), read(dir, "breacan.config.ts").replace("{ android: false }", "{ ios: false, android: false }"));
  expect(breacan(dir, "build").stdout).toContain("removed app.json, which the build no longer writes");
  expect(Object.keys(report(dir).platforms)).toEqual(["web"]);
});

test("a blend for an unknown platform, an unknown follows and a bad blend each fail by name", () => {
  const fails = (platforms: string) => breacan(project(platforms), "build").stderr;
  expect(fails('{ tv: "branded" }')).toContain('breacan.config.ts: platforms names "tv", which is not a platform (platforms: web, ios, android)');
  expect(fails('{ ios: { follows: "pear" } }')).toContain('breacan.config.ts: platforms.ios follows "pear", which is not a design system here (systems: tartan, fruit, mint)');
  expect(fails('{ ios: { follow: "mint" } }')).toContain("breacan.config.ts: platforms.ios must be a blend such as \"branded\", false to switch ios off, or { follows: \"<system>\", blend: \"<blend>\" }");
  expect(fails('{ ios: "tinted, colur=fruit" }')).toContain('breacan.config.ts: platforms.ios: "colur=fruit" is not a preset (fruit, tinted, branded, theme)');
  expect(fails('{ ios: "mint" }')).toContain('breacan.config.ts: platforms.ios: "mint" starts with "mint", which is not a preset');
  const off = project("{ android: false }");
  expect(breacan(off, "blend", "android", "branded").stderr).toContain('blend: "android" is not a platform that is on here (platforms: web, ios)');
});

// A project with the Web output alone, which runs on Web only.
const webOnly = (config: string) => {
  const dir = project();
  writeFileSync(join(dir, "breacan.config.ts"), `import { defineConfig } from "breacan";\nimport web from "breacan/web";\nexport default defineConfig(${config.replace(/^\{/, "{ addons: [web],")});\n`);
  return dir;
};

test("the config switches on a platform no output runs on, in a Web-only project", () => {
  const plain = webOnly("{}");
  expect(breacan(plain, "build").stderr).toBe("");
  expect(Object.keys(report(plain).platforms)).toEqual(["web"]);
  const dir = webOnly('{ platforms: { ios: "theme", android: "theme" } }');
  expect(breacan(dir, "build").stderr).toBe("");
  expect(report(dir).platforms).toEqual({ web: { follows: "tartan", blend: "theme" }, ios: { follows: "tartan", blend: "theme" }, android: { follows: "tartan", blend: "theme" } });
  expect(breacan(dir, "blend").stdout).toBe("web  follows tartan: theme\nios  follows tartan: theme\nandroid  follows tartan: theme\n");
  expect(breacan(dir, "blend", "ios", "branded").stderr).toBe("");
  expect(report(dir).platforms.ios).toEqual({ follows: "tartan", blend: "branded" });
});

test("a platform only the config switches on still fails on a bad blend or an unknown name, and false leaves it off", () => {
  const fails = (platforms: string) => breacan(webOnly(`{ platforms: ${platforms} }`), "build").stderr;
  expect(fails('{ ios: "brnded" }')).toContain('breacan.config.ts: platforms.ios: "brnded" starts with "brnded", which is not a preset');
  expect(fails('{ ios: "theme", tv: "theme" }')).toContain('breacan.config.ts: platforms names "tv", which is not a platform (platforms: web, ios, android)');
  const off = webOnly("{ platforms: { ios: false } }");
  expect(breacan(off, "build").stderr).toBe("");
  expect(Object.keys(report(off).platforms)).toEqual(["web"]);
  const none = project();
  writeFileSync(join(none, "breacan.config.ts"), 'import { defineConfig } from "breacan";\nexport default defineConfig({});\n');
  expect(breacan(none, "blend").stdout).toBe("no platform is on here; add an output that runs on one, such as breacan/web, the Web output, for web, or name one under platforms in breacan.config.ts\n");
});

test("a contract 1 field fails by name, saying what replaced it", () => {
  const dir = project();
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace('system: true, defaultFor: [platform]', "platform: true"));
  expect(breacan(dir, "build").stderr).toContain('stand-ins: the base "fruit" has platform, which addon contract 2 replaced: write system: true');
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace('platforms: ["ios", "android"]', 'looks: { look: "fruit" }'));
  expect(breacan(dir, "build").stderr).toContain('stand-ins: the output "app" has looks, which addon contract 2 replaced: write platforms');
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace('platforms: ["ios", "android"]', 'snippet: () => "use me"'));
  expect(breacan(dir, "build").stderr).toContain('stand-ins: the output "app" has snippet, which is gone; remove it');
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace('platforms: ["ios", "android"]', 'platforms: ["tv"]'));
  expect(breacan(dir, "build").stderr).toContain('stand-ins: the platforms of the output "app" must list platforms, each once (platforms: web, ios, android), not ["tv"]');
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace('system("mint", "android", 22)', 'system("mint", "ios", 22)'));
  expect(breacan(dir, "build").stderr).toContain('fruit and mint are each the default system for ios; say which one it follows with platforms: { ios: { follows: "fruit" } }');
});

test("one function picks who draws a platform: the nearest renderer in its system's chain that draws it, down to Tartan's", () => {
  const page = () => ({ html: "", anatomy: {} });
  const renderer = (name: string, draws: Platform[]) => ({ kind: "output" as const, name, draws, write: () => [], render: page });
  const fruitBase = { kind: "base" as const, name: "fruit", base: "tartan", system: true as const, tokens: () => ({ tokens: {} }) };
  const fruit: Addon = { name: "fruit", parts: [fruitBase, renderer("fruit-ios", ["ios"])] };
  // An output renderer of the system's own addon draws a platform it names.
  expect(drawerOf([builtins, fruit], "ios", "fruit")).toBe("fruit-ios");
  // So does the system's base itself, with no output: its own renderer comes first.
  const drawn: Addon = { name: "fruit", parts: [{ ...fruitBase, draws: ["ios"], render: page }] };
  expect(drawerOf([builtins, drawn], "ios", "fruit")).toBe("fruit");
  // Running on a platform is not drawing it: only draws counts, and Tartan draws what the system does not.
  const runs: Addon = { name: "fruit", parts: [fruitBase, { kind: "output", name: "fruit-ios", platforms: ["ios"], write: () => [], render: page }] };
  expect(drawerOf([builtins, runs], "ios", "fruit")).toBe("tartan");
  expect(drawerOf([builtins, drawn], "android", "fruit")).toBe("tartan");
  expect(drawerOf([builtins, fruit], "web", "tartan")).toBe("tartan");
  // A system whose chain never reaches Tartan, and that draws nothing itself, is drawn by Tartan; without the core's
  // addon, nothing draws it.
  const alone: Addon = { name: "fruit", parts: [{ ...fruitBase, base: undefined }] };
  expect(drawerOf([builtins, alone], "android", "fruit")).toBe("tartan");
  expect(() => drawerOf([alone], "android", "fruit")).toThrow("nothing draws android: no design system in fruit's chain (fruit) has a renderer for it, and tartan is not installed");
  // A chain that comes back to a base fails, naming the loop, rather than walk forever.
  const loop: Addon = { name: "fruit", parts: [{ ...fruitBase, base: "pip" }, { kind: "base", name: "pip", base: "fruit", tokens: () => ({ tokens: {} }) }] };
  expect(() => drawerOf([builtins, loop], "android", "fruit")).toThrow('base "fruit" starts from itself (fruit → pip → fruit)');
  // A base the chain names that no addon has ends nothing silently: it fails, naming the missing base.
  const orphan: Addon = { name: "fruit", parts: [{ ...fruitBase, base: "pip" }] };
  expect(() => drawerOf([builtins, orphan], "android", "fruit")).toThrow('base "pip" is not one this project has (bases: tartan, fruit)');
});

test("the old setting key fails with the line to write, and breacan look fails naming breacan blend, before any write", () => {
  const dir = project('{ ios: "branded", android: { follows: "fruit", setting: "fruit, colour=theme" } }');
  const built = breacan(dir, "build");
  expect(built.exitCode).toBe(1);
  expect(built.stderr).toBe('breacan: breacan.config.ts: platforms.android: the key "setting" is gone, renamed to blend; write android: { follows: "fruit", blend: "fruit, colour=theme" }\n');
  expect(existsSync(join(dir, "breacan.receipt.json"))).toBe(false);
  // The line echoes no arguments, so one with spaces in it is never shown without its quotes.
  for (const args of [[], ["ios"], ["ios", "colour=fruit"], ["web", " colour = theme "]]) {
    const looked = breacan(dir, "look", ...args);
    expect(looked.exitCode).toBe(1);
    expect(looked.stderr).toBe('breacan: the command "look" is gone, renamed to blend; run breacan blend with the same arguments\n');
  }
  expect(read(dir, "breacan.config.ts")).toContain('android: { follows: "fruit", setting: "fruit, colour=theme" }');
});

test("a platforms map that is not a table, an empty blend and following the foundation by name each fail", () => {
  const fails = (platforms: string) => breacan(project(platforms), "build").stderr;
  expect(fails('"branded"')).toContain('breacan.config.ts: platforms must map each platform (web, ios, android) to its blend, such as { web: "branded" }');
  expect(fails('{ ios: " " }')).toContain('breacan.config.ts: platforms.ios is empty; give a blend such as "theme" or "branded"');
});

test("a platform follows Tartan by name, and takes Tartan's family on a theme founded on another system", () => {
  // The theme's foundation is fruit, a design system, as a theme on Material has it: its own family holds fruit's values.
  const dir = project('{ web: { follows: "tartan" }, ios: { follows: "tartan", blend: "branded" } }');
  writeFileSync(join(dir, "theme.toml"), `name = "p"\nfoundation = "fruit"\n\n[roles]\nspace.md = "99px"\n`);
  expect(breacan(dir, "build").stderr).toBe("");
  expect(report(dir).platforms).toEqual({ web: { follows: "tartan", blend: "theme" }, ios: { follows: "tartan", blend: "branded" }, android: { follows: "mint", blend: "theme" } });
  // Web's stylesheet is Tartan's family with the theme over it: the theme's spacing, and none of fruit's own tokens.
  const css = read(dir, "src/styles/tokens.css");
  expect(css).toContain("--space-md: 99px;");
  expect(css).not.toContain("--fruit-gap");
  // iOS at branded takes Tartan's spacing, not fruit's 11px or the theme's 99px.
  const ios = JSON.parse(read(dir, "app.json")).ios;
  expect(ios.follows).toBe("tartan");
  expect([11, 99]).not.toContain(ios.md.value);
  expect(ios.gap).toBeUndefined();
  // Following the foundation by its name is the same as following it by default.
  const named = project('{ web: { follows: "tartan" } }');
  const plain = project();
  expect(breacan(named, "build").stderr).toBe("");
  expect(breacan(plain, "build").stderr).toBe("");
  expect(read(named, "src/styles/tokens.css")).toBe(read(plain, "src/styles/tokens.css"));
});

test("an output's old platform, a base's defaultFor without system, and a malformed system fail when the project loads", () => {
  const dir = project();
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace('platforms: ["ios", "android"]', 'platform: "fruit"'));
  expect(breacan(dir, "build").stderr).toContain('stand-ins: the output "app" has platform, which addon contract 2 replaced: write system, the design system it needs');
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace("system: true, defaultFor: [platform]", "defaultFor: [platform]"));
  expect(breacan(dir, "build").stderr).toContain('stand-ins: the base "fruit" names defaultFor, which only a design system has; set system: true');
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace("system: true, defaultFor: [platform]", 'system: "typo", defaultFor: [platform]'));
  expect(breacan(dir, "build").stderr).toContain('stand-ins: the system of the base "fruit" must be true, marking it a design system, not "typo"');
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace('platforms: ["ios", "android"]', 'platforms: ["ios", "android"], system: ""'));
  expect(breacan(dir, "build").stderr).toContain('stand-ins: the system of the output "app" must name the design system it needs, not ""');
});

test("a [system.<name>] table reaches that system's family and no other", () => {
  const dir = project();
  writeFileSync(join(dir, "theme.toml"), `${THEME}\n[system.fruit.roles]\n"fruit.gap" = "7px"\n`);
  expect(breacan(dir, "build").stderr).toBe("");
  // The theme's table under [system.fruit] reaches fruit's family, which iOS follows, and no other.
  const app = JSON.parse(read(dir, "app.json"));
  expect(app.ios.gap).toEqual({ value: 7, unit: "px" });
  expect(app.android.gap).toEqual({ value: 22, unit: "px" });
  writeFileSync(join(dir, "theme.toml"), `system = 1\n${THEME}`);
  expect(breacan(dir, "build").stderr).toContain("theme.toml: system must be a table of design systems, such as system.material.roles");
});

test("an old [platform.<name>] table fails, naming the [system.<name>] one to write", () => {
  const dir = project();
  const fails = (tables: string) => {
    writeFileSync(join(dir, "theme.toml"), `${THEME}\n${tables}`);
    const done = breacan(dir, "build");
    expect(done.exitCode).not.toBe(0);
    return done.stderr;
  };
  expect(fails('[platform.material.roles]\n"md.sys.color.shadow" = "#000000"\n')).toContain("theme.toml: [platform.material.roles] is now [system.material.roles]; rename every platform table to system");
  expect(fails('[platform.fruit.components]\n')).toContain("[platform.fruit.components] is now [system.fruit.components]");
  expect(fails("[platform.fruit]\n")).toContain("[platform.fruit] is now [system.fruit]");
  expect(fails("[platform]\n")).toContain("[platform] is now [system]");
  expect(fails('[modes]\ndefault = "light"\n\n[modes.dark]\nmedia = "(prefers-color-scheme: dark)"\n\n[modes.dark.platform.fruit.roles]\n"fruit.gap" = "7px"\n')).toContain("[modes.dark.platform.fruit.roles] is now [modes.dark.system.fruit.roles]");
});

test("a kit with an old [platform.<name>] table fails the theme that starts from it, naming the kit and the new table", () => {
  const dir = project();
  mkdirSync(join(dir, "kit"));
  writeFileSync(join(dir, "kit/theme.toml"), 'name = "kit"\n\n[platform.material.roles]\n"md.sys.color.shadow" = "#000000"\n');
  writeFileSync(join(dir, "theme.toml"), `theme = "kit/theme.toml"\n${THEME}`);
  const done = breacan(dir, "build");
  expect(done.exitCode).not.toBe(0);
  expect(done.stderr).toContain("the kit kit/theme.toml: [platform.material.roles] is now [system.material.roles]");
});

test("blend with no platform on says so", () => {
  const dir = project();
  writeFileSync(join(dir, "breacan.config.ts"), 'import { defineConfig } from "breacan";\nexport default defineConfig({});\n');
  expect(breacan(dir, "blend").stdout).toContain("no platform is on here; add an output that runs on one, such as breacan/web, the Web output, for web");
});

test("web: false leaves out every web output, the Web output's stylesheet and components.css with it", () => {
  const dir = project("{ web: false }");
  writeFileSync(join(dir, "breacan.config.ts"), read(dir, "breacan.config.ts").replace("options: { web: { components: false } }", "options: {}"));
  const built = breacan(dir, "build");
  expect(built.stderr).toBe("");
  expect(built.stdout).not.toContain("tokens.css");
  expect(built.stdout).not.toContain("components.css");
  expect(Object.keys(report(dir).platforms)).toEqual(["ios", "android"]);
});

test("blend edits platforms only in a plain object literal, refusing a spread, a computed key or a name before it writes, and naming the line", () => {
  const dir = project();
  const top = 'import { defineConfig } from "breacan";\nimport standIns from "./stand-ins.ts";\n';
  for (const [config, line] of [
    [`${top}const shared = { platforms: { android: false } };\nexport default defineConfig({\n  addons: [standIns],\n  ...shared,\n});\n`, 4],
    [`${top}const shared = { android: false };\nexport default defineConfig({\n  addons: [standIns],\n  platforms: { ...shared },\n});\n`, 6],
    [`${top}const name = "android";\nexport default defineConfig({\n  addons: [standIns],\n  platforms: { [name]: false },\n});\n`, 6],
    [`${top}const mine = { android: false };\nexport default defineConfig({\n  addons: [standIns],\n  platforms: mine,\n});\n`, 6],
  ] as const) {
    writeFileSync(join(dir, "breacan.config.ts"), config);
    const set = breacan(dir, "blend", "ios", "branded");
    expect(set.exitCode).toBe(1);
    expect(set.stderr).toContain(`breacan.config.ts:${line}: breacan sets platforms only in a plain object literal with plain keys; set platforms.ios to "branded" on this line by hand`);
    expect(read(dir, "breacan.config.ts")).toBe(config);
  }
});

test("a platforms map that is a Map, not a plain record, fails by name", () => {
  expect(breacan(project("new Map([[\"ios\", \"branded\"]])"), "build").stderr).toContain('breacan.config.ts: platforms must map each platform (web, ios, android) to its blend, such as { web: "branded" }');
});

// A command that renders a platform, beside the stand-ins: Tartan's renderer is the core's own.
const PROBE = `import { defineAddon, defineCommand } from "breacan";
export default defineAddon({ name: "probe", parts: [defineCommand({ name: "probe", summary: "s", run: async ({ args, render }) => {
  const [name, platform] = args;
  console.log(JSON.stringify(await render(name, platform).then((page) => ({ html: page.html }), (error) => ({ error: error.message }))));
} })] });
`;
const drawing = (platforms: string) => {
  const dir = project(platforms);
  writeFileSync(join(dir, "probe.ts"), PROBE);
  writeFileSync(join(dir, "breacan.config.ts"), `import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport standIns from "./stand-ins.ts";\nimport probe from "./probe.ts";\nexport default defineConfig({ addons: [web, standIns, probe], platforms: ${platforms} });\n`);
  expect(breacan(dir, "build").stderr).toBe("");
  return (...args: string[]) => JSON.parse(breacan(dir, "probe", ...args).stdout) as { html?: string; error?: string };
};

test("Tartan's renderer standing in for iOS draws iOS's values, and Web's by default", () => {
  const probe = drawing('{ ios: "branded" }');
  // Web is at theme, so it keeps the theme's spacing; iOS follows fruit at branded, so it takes fruit's.
  const ownPage = probe("tartan").html!;
  expect(probe("tartan", "web").html).toBe(ownPage);
  expect(ownPage).toContain("--space-md: 99px;");
  const ios = probe("tartan", "ios").html!;
  expect(ios).toContain("--space-md: 11px;");
  expect(ios).not.toContain("--space-md: 99px;");
});

test("render refuses a platform that is off or that the renderer does not draw, naming it", () => {
  const probe = drawing("{ android: false }");
  expect(probe("tartan", "android").error).toBe("android is not on here: no output runs on it and breacan.config.ts does not name it, or breacan.config.ts switches it off");
  // Only no platform at all draws the default: an empty one, or one that is no platform, fails by name.
  expect(probe("tartan", "").error).toBe('render: "" is not a platform (platforms: web, ios, android)');
  expect(probe("tartan", "tv").error).toBe('render: "tv" is not a platform (platforms: web, ios, android)');
  const dir = project();
  writeFileSync(join(dir, "probe.ts"), PROBE);
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace('defineOutput({ name: "app",', 'defineOutput({ name: "pane", platforms: ["ios"], draws: ["ios"], write: () => [], render: () => ({ html: "", anatomy: {} }) }),\n  defineOutput({ name: "app",'));
  writeFileSync(join(dir, "breacan.config.ts"), 'import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport standIns from "./stand-ins.ts";\nimport probe from "./probe.ts";\nexport default defineConfig({ addons: [web, standIns, probe] });\n');
  expect(JSON.parse(breacan(dir, "probe", "pane", "android").stdout).error).toBe('the renderer of the output "pane" does not draw android (it draws: ios)');
});

test("an output's draws must list platforms, and only an output with a renderer names it", () => {
  const dir = project();
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace('platforms: ["ios", "android"]', 'platforms: ["ios", "android"], draws: ["tv"]'));
  expect(breacan(dir, "build").stderr).toContain('stand-ins: the draws of the output "app" must list platforms, each once (platforms: web, ios, android), not ["tv"]');
  writeFileSync(join(dir, "stand-ins.ts"), ADDON.replace('platforms: ["ios", "android"]', 'platforms: ["ios", "android"], draws: ["ios"]'));
  expect(breacan(dir, "build").stderr).toContain('stand-ins: the output "app" names draws, which only an output with a renderer has; give it render or remove draws');
});
