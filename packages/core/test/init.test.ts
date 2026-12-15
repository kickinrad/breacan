// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// init, add, --help and the usage line, without a network: `add` runs on the addons the core ships, which need no
// install. The install itself is proven against a local registry in registry.test.ts.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addonModule, ownSystems } from "../src/add.ts";
import { readFlags } from "../src/cli.ts";
import "../src/builtins.ts"; // before init.ts, which they import each other through
import { sourceOf } from "../src/init.ts";
import { identOf, STARTER, wire } from "../src/wire.ts";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

// An empty folder, or a project with a theme.toml and the core installed beside it.
const folder = (theme?: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-init-"));
  dirs.push(dir);
  if (theme !== undefined) {
    writeFileSync(join(dir, "theme.toml"), theme);
    mkdirSync(join(dir, "node_modules"));
    symlinkSync(core, join(dir, "node_modules/breacan"));
  }
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};

test("a bare breacan and --help list the commands, outside a project too", () => {
  const dir = folder();
  for (const args of [[], ["--help"], ["-h"]]) {
    const { exitCode, stdout } = breacan(dir, ...args);
    expect(exitCode).toBe(0);
    expect(stdout).toMatch(/^usage: breacan <command>/);
    for (const verb of ["init", "add", "build", "check", "lint"]) expect(stdout).toContain(`  ${verb}`);
  }
});

test("a command's --help lists its options", () => {
  const dir = folder();
  expect(breacan(dir, "init", "--help").stdout).toMatch(/--name .*\n.*--from <source> .*\n.*--foundation <name> .*\n.*--addons <list> .*\n.*--yes /);
  expect(breacan(dir, "add", "--help").stdout).toContain("--option <name=value>");
  expect(breacan(dir, "build", "--help").stdout).toContain("Build every output");
});

test("a misspelled option fails and lists the known ones", () => {
  const dir = folder();
  expect(breacan(dir, "init", "--sed", "#3b5bdb")).toMatchObject({ exitCode: 1, stderr: 'breacan: init: unknown option "--sed"; the known options are --name, --from, --foundation, --addons, --yes\nexample: breacan init --yes\n' });
  expect(breacan(folder("name = \"p\"\nbase = \"tartan\"\n"), "add", "dtcg", "--opton", "x").stderr).toContain('unknown option "--opton"; the known options are --option');
  expect(() => readFlags("init", ["--yes", "--nope"], { yes: { type: "boolean", description: "" } })).toThrow('init: unknown option "--nope"; the known options are --yes');
});

test("init refuses a folder that is already a project, and a bad foundation, kit, image or name, before it installs anything", () => {
  const project = folder('name = "p"\n');
  expect(breacan(project, "init", "--yes").stderr).toContain("already has theme.toml; to install an addon, run breacan add");
  const dir = folder();
  expect(breacan(dir, "init", "--foundation", "fluent", "--yes").stderr).toContain('init: --foundation is one of tartan, material, apple, not "fluent"');
  expect(breacan(dir, "init", "--from", "../nope/theme.toml", "--yes").stderr).toContain("init: the kit ../nope/theme.toml does not exist");
  expect(breacan(dir, "init", "--from", "logo.png", "--yes").stderr).toContain("init: --from logo.png: there is no such file");
  expect(breacan(dir, "init", "--from", "/tmp/logo.png", "--yes").stderr).toContain("lies outside");
  expect(breacan(dir, "init", "--name", "a b", "--yes").stderr).toContain('init: the name "a b" must be letters, digits, "-" or "_"');
  expect(breacan(dir, "init", "extra", "--yes").stderr).toContain('init: takes no arguments, not "extra"');
  expect(existsSync(join(dir, "node_modules")) || existsSync(join(dir, "theme.toml"))).toBe(false);
});

test("a bare add lists the bundled index, in or out of a project, and add --option with no addon still asks for one", () => {
  const index: { name: string; type: string; description: string }[] = JSON.parse(readFileSync(join(core, "src/addon-index.json"), "utf8"));
  for (const dir of [folder(), folder('name = "p"\n')]) {
    const { exitCode, stdout } = breacan(dir, "add");
    expect(exitCode).toBe(0);
    const lines = stdout.trimEnd().split("\n");
    expect(lines).toHaveLength(index.length);
    for (const entry of index) expect(lines.some((line) => line.startsWith(entry.name) && line.includes(`  ${entry.type}  `) && line.endsWith(entry.description))).toBe(true);
  }
  expect(breacan(folder('name = "p"\n'), "add", "--option", "x=y").stderr).toContain("add: name one addon");
});

test("a bare add lists the index without loading the project's config, so a throwing config does not block it", () => {
  const dir = folder('name = "p"\n');
  writeFileSync(join(dir, "breacan.config.ts"), 'throw new Error("config ran");\n');
  const { exitCode, stdout, stderr } = breacan(dir, "add");
  expect({ exitCode, stderr }).toEqual({ exitCode: 0, stderr: "" });
  expect(stdout).toContain("@breacan/image");
});

test("add outside a project says to run init, and add with only an option says to name an addon", () => {
  expect(breacan(folder(), "add", "tailwind").stderr).toContain("run breacan init to start one");
  expect(breacan(folder('name = "p"\n'), "add", "--option", "x=y").stderr).toContain("add: name one addon");
});

test("add wires an addon the core ships into a new breacan.config.ts, builds, and check passes", () => {
  const dir = folder('name = "p"\n');
  const added = breacan(dir, "add", "dtcg");
  expect(added.stderr).toBe("");
  expect(added.stdout.split("\n")).toEqual(["added breacan/dtcg to breacan.config.ts", "wrote ports/tokens/p.tokens.json", "wrote ports/tokens/p.resolver.json", "wrote breacan.receipt.json", ""]);
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(`import dtcg from "breacan/dtcg";\nimport { defineConfig } from "breacan";\n\nexport default defineConfig({\n  addons: [dtcg],\n});\n`);
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0, stderr: "" });
});

test("add web wires the Web output, which writes the stylesheet and components.css", () => {
  const dir = folder('name = "p"\n');
  const added = breacan(dir, "add", "web");
  expect(added.stderr).toBe("");
  expect(added.stdout.split("\n")).toEqual(["added breacan/web to breacan.config.ts", "wrote src/styles/tokens.css", "wrote src/styles/components.css", "wrote breacan.receipt.json", ""]);
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('import web from "breacan/web";');
});

test("add keeps the config's own code, takes options, and adding twice lists the addon once", () => {
  const dir = folder('name = "p"\n');
  breacan(dir, "add", "dtcg");
  expect(breacan(dir, "add", "scheme", "--option", "seed=#3b5bdb").stderr).toBe("");
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  expect(config).toContain("addons: [dtcg, scheme]");
  expect(config).toMatch(/options: \{\s*scheme: \{\s*seed: "#3b5bdb",?\s*\},?\s*\}/);
  writeFileSync(join(dir, "theme.toml"), 'name = "p"\n');
  expect(breacan(dir, "add", "dtcg", "--option", "path=out").stdout).toContain("wrote out/p.tokens.json");
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain("addons: [dtcg, scheme]");
});

test("add puts the config back when the build refuses it, and lists the known options", () => {
  const dir = folder('name = "p"\n');
  breacan(dir, "add", "dtcg");
  const before = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  const refused = breacan(dir, "add", "dtcg", "--option", "pth=out");
  expect(refused).toMatchObject({ exitCode: 1, stderr: 'breacan: dtcg: unknown option "pth"; the known options are path\n' });
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(before);
  // With no config to go back to, the one add made is removed.
  const fresh = folder('name = "p"\n');
  expect(breacan(fresh, "add", "dtcg", "--option", "pth=out").exitCode).toBe(1);
  expect(existsSync(join(fresh, "breacan.config.ts"))).toBe(false);
});

test("an addon names its module by its short name, its package or the core", () => {
  expect(["tailwind", "@breacan/tailwind", "breacan-foo", "@author/breacan-foo", "scheme", "breacan/dtcg", "breacan/../../evil"].map(addonModule)).toEqual([
    "@breacan/tailwind", "@breacan/tailwind", "breacan-foo", "@author/breacan-foo", "breacan/scheme", "breacan/dtcg", "@breacan/breacan/../../evil",
  ]);
  expect(["@breacan/design-md", "breacan/dtcg", "breacan-foo", "@author/breacan-foo-bar"].map(identOf)).toEqual(["designMd", "dtcg", "foo", "breacanFooBar".replace("breacanF", "f")]);
});

test("wire edits a config without touching its other code, and refuses a name another import has", () => {
  const own = `// my config\nimport { defineConfig } from "breacan";\nimport mine from "./mine.ts";\n\nexport default defineConfig({ addons: [mine], paths: { theme: "x.toml" } });\n`;
  const wired = wire(own, { from: "@breacan/tailwind" });
  expect(wired).toContain("// my config");
  expect(wired).toContain("paths: { theme: \"x.toml\" }");
  expect(wired).toContain("addons: [mine, tailwind]");
  expect(wire(wired, { from: "@breacan/tailwind" })).toBe(wired);
  expect(() => wire(own, { from: "breacan-mine" })).toThrow('already imports "mine" from ./mine.ts');
  expect(() => wire("export default 5;\n", { from: "@breacan/tailwind" })).toThrow("cannot edit it");
  expect(wire(STARTER, { from: "@breacan/image", name: "@breacan/image", options: { file: "a.png" } })).toContain('"@breacan/image": {');
});

test("wire lists the module's default import, and adds one beside a named import from it", () => {
  const named = 'import { readWeb } from "breacan/web";\nexport default { addons: [] };\n';
  const wired = wire(named, { from: "breacan/web" });
  expect(wired).toContain('import web, { readWeb } from "breacan/web";');
  expect(wired).toContain("addons: [web]");
  expect(wire(wired, { from: "breacan/web" })).toBe(wired);
  // A default import under its own name is listed under that name.
  expect(wire('import mine from "breacan/web";\nexport default { addons: [] };\n', { from: "breacan/web" })).toContain("addons: [mine]");
});

test("init refuses a folder where its build would overwrite a file, naming it, before it installs anything", () => {
  const dir = folder();
  mkdirSync(join(dir, "src/styles"), { recursive: true });
  writeFileSync(join(dir, "src/styles/tokens.css"), "mine\n");
  writeFileSync(join(dir, "breacan.receipt.json"), "{}\n");
  const { exitCode, stderr } = breacan(dir, "init", "--name", "mine", "--yes");
  expect(exitCode).toBe(1);
  expect(stderr).toContain("init: it would overwrite breacan.receipt.json, src/styles/tokens.css; move them first");
  expect(existsSync(join(dir, "package.json"))).toBe(false);
  expect(existsSync(join(dir, "theme.toml"))).toBe(false);
  expect(readFileSync(join(dir, "src/styles/tokens.css"), "utf8")).toBe("mine\n");
  writeFileSync(join(dir, "breacan.receipt.json"), "{}\n");
  mkdirSync(join(dir, "ports/tokens"), { recursive: true });
  writeFileSync(join(dir, "ports/tokens/mine.tokens.json"), "{}\n");
  expect(breacan(dir, "init", "--name", "mine", "--yes").stderr).toContain("ports/tokens/mine.tokens.json");
});

test("a boolean option takes true or false, and a number takes a number", () => {
  const dir = folder('name = "p"\n');
  expect(breacan(dir, "add", "scheme", "--option", "dark=yes").stderr).toBe('breacan: add: the option "dark" is true or false, not "yes"\nexample: breacan add tailwind\n');
  expect(existsSync(join(dir, "breacan.config.ts"))).toBe(false);
  expect(breacan(dir, "add", "scheme", "--option", "seed=#3b5bdb", "--option", "dark=true").stderr).toBe("");
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain("dark: true");
});

test("--help falls back to the core's help only where there is no project; any other failure is shown", () => {
  const broken = folder('name = "p"\n');
  writeFileSync(join(broken, "breacan.config.ts"), 'throw new Error("boom");\n');
  for (const args of [["--help"], ["build", "--help"]]) {
    const { exitCode, stderr, stdout } = breacan(broken, ...args);
    expect(exitCode).toBe(1);
    expect(stderr).toContain("breacan.config.ts did not load: boom");
    expect(stdout).toBe("");
  }
  expect(breacan(folder(), "build", "--help").exitCode).toBe(0);
});

// A kit stands on a foundation, by its own `foundation` or through the platform base its chain names. Each is refused
// before anything is installed, so the folder is left as it was.
test("init --from <kit> with a foundation the kit does not stand on is refused, and installs nothing", () => {
  const dir = folder();
  mkdirSync(join(dir, "kits"));
  writeFileSync(join(dir, "kits/stated.toml"), 'name = "stated"\nfoundation = "material"\n');
  writeFileSync(join(dir, "kits/chained.toml"), 'name = "chained"\nfoundation = "material"\n');
  writeFileSync(join(dir, "kits/nested.toml"), 'name = "nested"\ntheme = "./chained.toml"\n');
  for (const kit of ["stated", "chained", "nested"]) {
    const { exitCode, stderr } = breacan(dir, "init", "--from", `./kits/${kit}.toml`, "--foundation", "apple", "--yes");
    expect(exitCode).toBe(1);
    expect(stderr).toBe(`breacan: init: the kit ./kits/${kit}.toml stands on material, so --foundation apple does not fit it: apple would give the theme two design systems (material and apple), and a theme has one foundation; drop --foundation, or use --foundation material\n`);
  }
  expect(existsSync(join(dir, "node_modules")) || existsSync(join(dir, "theme.toml")) || existsSync(join(dir, "package.json"))).toBe(false);
});

test("init refuses a kit that stands on tartan when another foundation is named", () => {
  const dir = folder();
  writeFileSync(join(dir, "plain.toml"), 'name = "plain"\nfoundation = "tartan"\n');
  writeFileSync(join(dir, "unstated.toml"), 'name = "unstated"\n');
  for (const kit of ["plain", "unstated"]) {
    expect(breacan(dir, "init", "--from", `./${kit}.toml`, "--foundation", "apple", "--yes").stderr).toBe(`breacan: init: the kit ./${kit}.toml stands on tartan, so --foundation apple does not fit it: a kit on tartan takes no other design system; drop --foundation, or use --foundation tartan\n`);
  }
  expect(existsSync(join(dir, "node_modules")) || existsSync(join(dir, "package.json"))).toBe(false);
});

test("a colour starts with #, and any other bare word is a kit", () => {
  expect(sourceOf("/x", "#3b5bdb")).toEqual({ kind: "colour", seed: "#3b5bdb" });
  expect(sourceOf("/x", "facade")).toEqual({ kind: "kit", ref: "facade" });
  expect(() => sourceOf("/x", "3b5bdb")).toThrow("a colour starts with #, such as #3b5bdb");
});

test("init refuses a notes.md or a site snapshot that is already there, before it installs anything", () => {
  const dir = folder();
  mkdirSync(join(dir, "design"));
  writeFileSync(join(dir, "design/site.json"), "{}");
  writeFileSync(join(dir, "notes.md"), "mine\n");
  expect(breacan(dir, "init", "--from", "http://localhost:9/", "--yes").stderr).toBe("breacan: init: it would overwrite notes.md, design/site.json; move them first\n");
  expect(readFileSync(join(dir, "design/site.json"), "utf8")).toBe("{}");
  expect(existsSync(join(dir, "node_modules"))).toBe(false);
});

test("add's one question: a flag answers it, both flags fail, and an answer other than yes or no fails naming the flags", () => {
  const never = () => { throw new Error("asked"); };
  expect(ownSystems(["ios", "android"], { systems: true }, never)).toBe(true);
  expect(ownSystems(["ios", "android"], { "no-systems": true }, never)).toBe(false);
  expect(() => ownSystems(["ios", "android"], { systems: true, "no-systems": true }, never)).toThrow("add: give --systems or --no-systems, not both");
  expect(ownSystems(["ios", "android"], {}, () => "n")).toBe(false);
  expect(ownSystems(["ios", "android"], {}, () => "Yes")).toBe(true);
  expect(() => ownSystems(["ios", "android"], {}, () => "maybe")).toThrow('add: answer yes or no, not "maybe"; or give --systems or --no-systems');
});

test("add refuses a config that is a link out of the project, and writes nothing", () => {
  for (const target of ["export default {};\n", undefined]) {
    const dir = folder('name = "p"\n');
    const outside = join(folder(), "elsewhere.ts");
    if (target !== undefined) writeFileSync(outside, target);
    symlinkSync(outside, join(dir, "breacan.config.ts"));
    const refused = breacan(dir, "add", "dtcg");
    expect(refused.exitCode).toBe(1);
    expect(refused.stderr).toBe("breacan: add: the config file breacan.config.ts leads outside the project\n");
    expect(existsSync(outside) ? readFileSync(outside, "utf8") : undefined).toBe(target);
  }
});

test("init refuses a path that is a dangling link, before it writes through it", () => {
  const dir = folder();
  const outside = join(folder(), "elsewhere.toml");
  symlinkSync(outside, join(dir, "theme.toml"));
  expect(breacan(dir, "init", "--yes").stderr).toContain("already has theme.toml");
  expect(existsSync(outside)).toBe(false);
});

test("every core command's --help ends with examples of that command, using only options it lists", () => {
  const dir = folder();
  for (const command of ["init", "add", "build", "check", "review", "action", "blend", "lint"]) {
    const help = breacan(dir, command, "--help").stdout;
    const [options, examples] = help.split("\nExamples:\n");
    expect(examples, command).toBeDefined();
    for (const line of examples!.trimEnd().split("\n")) {
      expect(line).toStartWith(`  breacan ${command}`);
      for (const flag of line.match(/--[a-z-]+/g) ?? []) expect(options, line).toContain(flag);
    }
  }
  expect(breacan(dir, "--help").stdout).toContain("\nExamples:\n  breacan init");
});

test("a command line a command cannot take fails with a working example", () => {
  const said = (...args: string[]) => breacan(folder('name = "p"\n'), ...args).stderr;
  for (const [args, example] of [
    [["init", "--sed", "x"], "breacan init --yes"],
    [["add", "a", "b"], "breacan add tailwind"],
    [["review", "--reason", "why"], "breacan review"],
    [["action", "a", "b"], "breacan action"],
    [["blend", "nowhere"], "breacan blend"],
    [["lint", "missing"], "breacan lint src"],
    [["build", "--nope"], "breacan build"],
    [["check", "everything"], "breacan check"],
  ] as const) {
    const stderr = said(...args);
    expect(stderr, args.join(" ")).toEndWith(`\nexample: ${example}\n`);
  }
});
