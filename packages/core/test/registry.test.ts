// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The first two acceptance checks, run as a user would from an empty folder, against a local registry that holds
// the workspace packages (scripts/local-registry.mjs). It needs the network once, for Verdaccio and for the
// packages the core depends on; it never publishes to npm.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startRegistry } from "../../../scripts/local-registry.mjs";

let registry: Awaited<ReturnType<typeof startRegistry>>;
const dirs: string[] = [];
beforeAll(async () => { registry = await startRegistry(); }, 240_000);
afterAll(() => {
  registry?.stop();
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

// `bunx breacan@latest`, because a breacan on the PATH would answer a bare `bunx breacan` first.
const packages = join(import.meta.dir, "../..");
const project = () => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-registry-project-"));
  dirs.push(dir);
  return dir;
};
// The same, for a test that serves a page from this process, which a blocking spawn would starve.
const breacanAsync = async (dir: string, ...args: string[]) => {
  const child = Bun.spawn(["bunx", "breacan@latest", ...args], { cwd: dir, env: registry.env, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
  return { exitCode: await child.exited, stdout, stderr };
};
const breacan = (dir: string, ...args: string[]) => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bunx", "breacan@latest", ...args], { cwd: dir, env: registry.env });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};

test("init sets up an empty folder, and check passes; add tailwind wires its package", () => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-registry-project-"));
  dirs.push(dir);
  const init = breacan(dir, "init", "--from", "#3b5bdb", "--yes");
  expect(init.stderr).not.toContain("error");
  expect(init.exitCode).toBe(0);
  const name = dir.split("/").pop();
  expect(init.stdout).toContain("installed breacan, @breacan/studio, @breacan/design-md");
  for (const file of ["package.json", "bun.lock", "breacan.receipt.json"]) expect(init.stdout.split("\n")).toContain(`wrote ${file}`);
  for (const line of ["wrote theme.toml", "wrote breacan.config.ts", "wrote src/styles/tokens.css", "wrote src/styles/components.css", `wrote ports/tokens/${name}.tokens.json`, `wrote ports/tokens/${name}.resolver.json`]) expect(init.stdout).toContain(line);
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe(`name = "${name}"\n`);
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  expect(config).toContain("addons: [scheme, dtcg, web, studio, designMd]");
  // The first next step is studio, where the theme shows on a web page drawn by the web renderer init wires.
  expect(init.stdout).toContain("\nNext:\n  breacan studio   see your theme on a web page, and edit it\n");
  expect(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).devDependencies).toHaveProperty(["@breacan/design-md"]);
  expect(JSON.parse(readFileSync(join(dir, `ports/tokens/${name}.tokens.json`), "utf8")).color.accent.default.$value.hex).toMatch(/^#[0-9a-f]{6}$/);
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0 });
  expect(breacan(dir, "init", "--yes").stderr).toContain("already has theme.toml");

  const added = breacan(dir, "add", "tailwind");
  expect(added.stderr).not.toContain("error");
  expect(added.exitCode).toBe(0);
  expect(added.stdout).toContain("added @breacan/tailwind to breacan.config.ts");
  expect(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).devDependencies).toHaveProperty(["@breacan/tailwind"]);
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain("addons: [scheme, dtcg, web, studio, designMd, tailwind]");
  expect(added.stdout).toMatch(/wrote .*tailwind/i);
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0 });

  // A misspelled option fails, lists the known ones, and leaves the config as it was.
  const before = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  writeFileSync(join(dir, "breacan.config.ts"), before.replace("seed:", "sed:"));
  expect(breacan(dir, "build")).toMatchObject({ exitCode: 1, stderr: expect.stringContaining('scheme: unknown option "sed"; the known options are seed, file, dark') });
  writeFileSync(join(dir, "breacan.config.ts"), before);
  const refused = breacan(dir, "add", "scheme", "--option", "sed=#000000");
  expect(refused.stderr).toContain('scheme: unknown option "sed"; the known options are seed, file, dark');
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(before);
}, 240_000);

test("add tailwind on a project without the Web output wires Web before it, and the build writes the stylesheet and the Tailwind theme", () => {
  const dir = project();
  expect(breacan(dir, "init", "--yes", "--addons", "none").exitCode).toBe(0);
  // A Tartan kit with the DTCG tokens alone, as one that dropped the Web output has.
  writeFileSync(join(dir, "breacan.config.ts"), 'import dtcg from "breacan/dtcg";\nimport { defineConfig } from "breacan";\n\nexport default defineConfig({\n  addons: [dtcg],\n});\n');
  const dropped = breacan(dir, "build");
  expect(dropped.exitCode, dropped.stderr).toBe(0);
  const added = breacan(dir, "add", "tailwind");
  expect(added.stderr).not.toContain("breacan:");
  expect(added.exitCode).toBe(0);
  expect(added.stdout).toContain("added breacan/web, @breacan/tailwind to breacan.config.ts");
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  expect(config).toContain('import web from "breacan/web";');
  expect(config).toContain("addons: [dtcg, web, tailwind]");
  for (const line of ["wrote src/styles/tokens.css", "wrote src/styles/tailwind.css"]) expect(added.stdout).toContain(line);
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0 });
  // Without Web again, the build run by bunx's own copy of the core still says to add it.
  writeFileSync(join(dir, "breacan.config.ts"), config.replace("addons: [dtcg, web, tailwind]", "addons: [dtcg, tailwind]"));
  const refused = breacan(dir, "build");
  expect(refused.exitCode).toBe(1);
  expect(refused.stderr).toContain('tailwind reads the Web output\'s stylesheet, and this project has no Web output, or switches Web off: in breacan.config.ts, add import web from "breacan/web" and list web in addons, such as addons: [web, tailwind]');
}, 240_000);

test("add apple switches iOS on where no output runs there and the config does not name it, and leaves the config's own choice", () => {
  const fresh = project();
  expect(breacan(fresh, "init", "--yes", "--addons", "none").exitCode).toBe(0);
  const added = breacan(fresh, "add", "apple");
  expect(added.stderr).not.toContain("breacan:");
  expect(added.exitCode).toBe(0);
  expect(readFileSync(join(fresh, "breacan.config.ts"), "utf8")).toContain('ios: "theme"');
  expect(JSON.parse(breacan(fresh, "check", "--json").stdout).platforms.ios).toEqual({ follows: "apple", blend: "theme" });

  // A config that already names iOS keeps its entry.
  const named = project();
  expect(breacan(named, "init", "--yes", "--addons", "none").exitCode).toBe(0);
  const config = readFileSync(join(named, "breacan.config.ts"), "utf8");
  writeFileSync(join(named, "breacan.config.ts"), config.replace("addons: [", "platforms: { ios: false },\n  addons: ["));
  expect(breacan(named, "add", "apple").exitCode).toBe(0);
  const kept = readFileSync(join(named, "breacan.config.ts"), "utf8");
  expect(kept).toContain("ios: false");
  expect(kept).not.toContain('ios: "theme"');

  // An output that runs on iOS already puts it on, so the config gets no entry.
  const running = project();
  expect(breacan(running, "init", "--yes", "--addons", "none").exitCode).toBe(0);
  writeFileSync(join(running, "phone.ts"), 'import { defineAddon, defineOutput } from "breacan";\nexport default defineAddon({ name: "phone", parts: [defineOutput({ name: "phone", platforms: ["ios"], write: () => [] })] });\n');
  writeFileSync(join(running, "breacan.config.ts"), `import phone from "./phone.ts";\n${readFileSync(join(running, "breacan.config.ts"), "utf8").replace("addons: [", "addons: [phone, ")}`);
  expect(breacan(running, "add", "apple").exitCode).toBe(0);
  expect(readFileSync(join(running, "breacan.config.ts"), "utf8")).not.toContain("platforms");
  expect(JSON.parse(breacan(running, "check", "--json").stdout).platforms.ios).toEqual({ follows: "apple", blend: "theme" });
}, 240_000);

test("add tailwind on a config that imports only readWeb from breacan/web imports Web's default and lists it", () => {
  const dir = project();
  expect(breacan(dir, "init", "--yes", "--addons", "none").exitCode).toBe(0);
  writeFileSync(join(dir, "breacan.config.ts"), 'import { readWeb } from "breacan/web";\nexport default { addons: [] };\n');
  const added = breacan(dir, "add", "tailwind", "--yes");
  expect(added.stderr).not.toContain("breacan:");
  expect(added.exitCode).toBe(0);
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  expect(config).toContain('import web, { readWeb } from "breacan/web";');
  expect(config).toContain("addons: [web, tailwind]");
  expect(added.stdout).toContain("added breacan/web, @breacan/tailwind to breacan.config.ts");
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0 });
}, 240_000);

test("add apple on a config whose platforms is not written in place leaves it, prints the line to write and why, and exits 0", () => {
  const dir = project();
  expect(breacan(dir, "init", "--yes", "--addons", "none").exitCode).toBe(0);
  const config = "const platforms = {};\nexport default { addons: [], platforms };\n";
  writeFileSync(join(dir, "breacan.config.ts"), config);
  const added = breacan(dir, "add", "apple");
  expect(added.stderr).not.toContain("breacan:");
  expect(added.exitCode).toBe(0);
  const after = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  expect(after).toContain("const platforms = {};");
  expect(after).not.toContain("ios");
  expect(added.stdout).toContain('breacan.config.ts:3: iOS stays off: Apple\'s design system draws only iOS, no output here runs on it, and breacan edits platforms only where the config and its platforms are objects written in place with plain keys; to see iOS, write ios: "theme" in platforms\n');
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0 });
}, 240_000);

test("init --yes in an empty folder, then build, writes the stylesheet, components.css, the DTCG tokens and DESIGN.md", () => {
  const dir = project();
  const init = breacan(dir, "init", "--yes");
  expect(init.exitCode).toBe(0);
  const name = dir.split("/").pop();
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('import web from "breacan/web";');
  const built = breacan(dir, "build");
  expect(built.stderr).not.toContain("error");
  expect(built.exitCode).toBe(0);
  for (const file of ["src/styles/tokens.css", "src/styles/components.css", `ports/tokens/${name}.tokens.json`, `ports/tokens/${name}.resolver.json`, "DESIGN.md"]) expect(built.stdout.split("\n")).toContain(`wrote ${file}`);
  expect(readFileSync(join(dir, "src/styles/components.css"), "utf8")).toContain(".bc-button");
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0 });
}, 240_000);

test("add react-native asks one question: --yes installs Apple and Material, and --no-systems neither, so both platforms follow the foundation", () => {
  const theme = { follows: "tartan", blend: "theme" };
  for (const [flag, systems] of [["--yes", true], ["--no-systems", false]] as const) {
    const dir = project();
    expect(breacan(dir, "init", "--yes", "--addons", "none").exitCode).toBe(0);
    const added = breacan(dir, "add", "react-native", flag);
    expect(added.stderr).not.toContain("breacan:");
    expect(added.exitCode).toBe(0);
    const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
    const installed = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).devDependencies;
    for (const name of ["@breacan/apple", "@breacan/material"]) {
      expect(Object.hasOwn(installed, name)).toBe(systems);
      expect(config.includes(`from "${name}"`)).toBe(systems);
    }
    if (systems) {
      // Asked again, add keeps what is there: each system is imported and listed once.
      const again = breacan(dir, "add", "react-native", "--yes");
      expect(again.exitCode).toBe(0);
      const wired = readFileSync(join(dir, "breacan.config.ts"), "utf8");
      expect(wired.match(/from "@breacan\/apple"/g)).toHaveLength(1);
      expect(wired.match(/\bapple\b(?=[,\]])/g)).toHaveLength(1);
    }
    const report = JSON.parse(breacan(dir, "check", "--json").stdout);
    expect(report.platforms).toEqual(systems
      ? { web: theme, ios: { follows: "apple", blend: "theme" }, android: { follows: "material", blend: "theme" } }
      : { web: theme, ios: theme, android: theme });
  }
}, 240_000);

test("add react-native --yes skips a system whose base the project already has, however it is wired", () => {
  const dir = project();
  expect(breacan(dir, "init", "--yes", "--addons", "none", "--foundation", "material").exitCode).toBe(0);
  // A kit that carries Material's parts under its own addon, as a published kit can.
  writeFileSync(join(dir, "kit.ts"), 'import material from "@breacan/material";\nexport default { name: "kit", parts: material.parts };\n');
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  writeFileSync(join(dir, "breacan.config.ts"), config.replace('import material from "@breacan/material";', 'import material from "./kit.ts";'));
  const added = breacan(dir, "add", "react-native", "--yes");
  expect(added.stderr).not.toContain("breacan:");
  expect(added.exitCode).toBe(0);
  expect(added.stdout).toContain("added @breacan/react-native, @breacan/apple to breacan.config.ts");
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).not.toContain('from "@breacan/material"');
  expect(JSON.parse(breacan(dir, "check", "--json").stdout).platforms.android).toEqual({ follows: "material", blend: "theme" });
}, 240_000);

test("init --from an image on the apple foundation builds and checks, and leaves the guidance template", () => {
  const dir = project();
  copyFileSync(join(packages, "image/test/bands.png"), join(dir, "bands.png"));
  const init = breacan(dir, "init", "--from", "bands.png", "--foundation", "apple", "--name", "bands", "--yes");
  expect(init.stderr).not.toContain("error");
  expect(init.stderr).not.toContain("breacan:");
  expect(init.exitCode).toBe(0);
  expect(init.stdout).toContain("installed breacan, @breacan/image, @breacan/apple, @breacan/studio, @breacan/design-md");
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe('name = "bands"\nfoundation = "apple"\n');
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('"@breacan/image": {\n      file: "bands.png"');
  const notes = readFileSync(join(dir, "notes.md"), "utf8");
  expect(notes).toStartWith("# bands\n");
  expect(notes).toContain("## Do and Don't");
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('notes: "notes.md"');
  expect(init.stdout).toContain("breacan check    holds the files to the receipt and runs each addon's checks; build does not run them");
  expect(breacan(dir, "check").exitCode).toBe(0);
  expect(JSON.parse(breacan(dir, "check", "--json").stdout).theme.foundation).toBe("apple");
});

// Reading a page needs Chrome, which the macOS runner does not have; the website package's own test needs it too.
const chrome = [process.env.CHROME, ...["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"].map((name) => Bun.which(name))].some(Boolean);
test.skipIf(!chrome)("init --from a website on the apple foundation reads the page, builds and checks", async () => {
  const server = Bun.serve({ port: 0, fetch: () => new Response(Bun.file(join(packages, "website/test/index.html")), { headers: { "content-type": "text/html" } }) });
  try {
    const dir = project();
    const url = `http://localhost:${server.port}/`;
    const init = await breacanAsync(dir, "init", "--from", url, "--foundation", "apple", "--yes");
    expect(init.stderr).not.toContain("error");
    expect(init.stderr).not.toContain("breacan:");
    expect(init.exitCode).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "design/site.json"), "utf8")).url).toBe(url);
    expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe(`name = "${dir.split("/").pop()}"\nfoundation = "apple"\n`);
    expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('seed: "#1f6f8b"');
    expect((await breacanAsync(dir, "check")).exitCode).toBe(0);
  } finally { server.stop(true); }
}, 240_000);

test("init --from a kit stands on the kit's foundation, takes it again when named, and refuses another", () => {
  const dir = project();
  mkdirSync(join(dir, "kit"));
  copyFileSync(join(packages, "material/test/fixtures/tokyo-material/theme.toml"), join(dir, "kit/theme.toml"));
  const refused = breacan(dir, "init", "--from", "kit/theme.toml", "--foundation", "apple", "--yes");
  expect(refused.exitCode).toBe(1);
  expect(refused.stderr).toContain("the kit kit/theme.toml stands on material, so --foundation apple does not fit it: apple would give the theme two design systems (material and apple)");
  expect(() => readFileSync(join(dir, "theme.toml"))).toThrow();
  const init = breacan(dir, "init", "--from", "kit/theme.toml", "--foundation", "material", "--name", "app", "--yes");
  expect(init.stderr).not.toContain("error");
  expect(init.exitCode).toBe(0);
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe('name = "app"\nfoundation = "material"\ntheme = "kit/theme.toml"\n');
  expect(breacan(dir, "check").exitCode).toBe(0);
});

// Every file under a folder with its bytes, so a test can say init left it as it found it.
const snapshot = (dir: string, at = ""): Record<string, string> => Object.fromEntries(readdirSync(join(dir, at)).flatMap((entry) => {
  const path = join(at, entry);
  return statSync(join(dir, path)).isDirectory() ? Object.entries(snapshot(dir, path)) : [[path, readFileSync(join(dir, path), "base64")]];
}));

test("a refused package kit and a failed website import each leave the folder as it was", async () => {
  // Kits published to the local registry: one standing on material, and one that starts from it by package.
  const bunfig = readFileSync(join(registry.env.HOME, ".bunfig.toml"), "utf8");
  const [, token] = bunfig.match(/token = "([^"]+)"/)!;
  const publish = (name: string, theme: string, dependencies: Record<string, string> = {}) => {
    const kit = project();
    writeFileSync(join(kit, "package.json"), JSON.stringify({ name, version: "1.0.0", exports: { "./theme.toml": "./theme.toml" }, dependencies }));
    writeFileSync(join(kit, "theme.toml"), theme);
    writeFileSync(join(kit, ".npmrc"), `//${new URL(registry.url).host}/:_authToken=${token}\n`);
    writeFileSync(join(kit, "bunfig.toml"), `[install]\nregistry = "${registry.url}"\n`);
    const published = Bun.spawnSync(["bun", "publish"], { cwd: kit, env: registry.env });
    expect(published.stderr.toString()).toBe("");
    expect(published.exitCode).toBe(0);
  };
  publish("@breacan/acme-kit", 'name = "acme"\nfoundation = "material"\n');
  publish("@breacan/acme-top", 'name = "top"\ntheme = "@breacan/acme-kit"\n', { "@breacan/acme-kit": "1.0.0" });

  const dir = project();
  writeFileSync(join(dir, "package.json"), '{ "name": "mine" }\n');
  const before = snapshot(dir);
  const refused = breacan(dir, "init", "--from", "@breacan/acme-kit", "--foundation", "apple", "--yes");
  expect(refused.exitCode).toBe(1);
  expect(refused.stderr).toContain("the kit @breacan/acme-kit stands on material, so --foundation apple does not fit it");
  expect(snapshot(dir)).toEqual(before);

  // A kit that starts from a kit's package stands on that kit's foundation, which only the chain says.
  const chained = breacan(dir, "init", "--from", "@breacan/acme-top", "--foundation", "apple", "--yes");
  expect(chained.exitCode).toBe(1);
  expect(chained.stderr).toContain("the kit @breacan/acme-top stands on material, so --foundation apple does not fit it");
  expect(snapshot(dir)).toEqual(before);

  const failed = await breacanAsync(dir, "init", "--from", "http://localhost:9/", "--yes");
  expect(failed.exitCode).toBe(1);
  expect(snapshot(dir)).toEqual(before);

  // The same kit, taken as it stands, builds and checks.
  const init = breacan(dir, "init", "--from", "@breacan/acme-kit", "--yes");
  expect(init.stderr).not.toContain("breacan:");
  expect(init.exitCode).toBe(0);
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toContain('foundation = "material"\ntheme = "@breacan/acme-kit"');
  expect(breacan(dir, "check").exitCode).toBe(0);
}, 240_000);

// The script's own output goes to a terminal and often a log, so it holds nothing of the environment it started in.
test("the script prints its address and the one line that points bun at it, and none of the environment", async () => {
  // A small environment, so a failure here prints no secret of the machine that runs it.
  const env = { PATH: process.env.PATH!, HOME: process.env.HOME!, BREACAN_MARKER: "marker-that-must-not-print" };
  const child = Bun.spawn([process.execPath, join(packages, "../scripts/local-registry.mjs")], { env, stdout: "pipe", stderr: "pipe" });
  let printed = "";
  try {
    for await (const chunk of child.stdout) {
      printed += new TextDecoder().decode(chunk);
      if (printed.includes("running until Ctrl-C\n")) break;
    }
  } finally {
    child.kill("SIGINT");
    await child.exited;
  }
  expect(printed).not.toContain("marker-that-must-not-print");
  const url = printed.match(/^registry: (\S+)$/m)?.[1];
  expect(printed).toBe(`registry: ${url}\nexport BUN_CONFIG_REGISTRY=${url}\nrunning until Ctrl-C\n`);
}, 240_000);

test("init refuses a DESIGN.md its first build would write over, and leaves it as it was", () => {
  const dir = project();
  writeFileSync(join(dir, "DESIGN.md"), "# Mine\n");
  const refused = breacan(dir, "init", "--yes");
  expect(refused.exitCode).toBe(1);
  expect(refused.stderr).toContain("init: it would overwrite DESIGN.md; move it first");
  expect(readFileSync(join(dir, "DESIGN.md"), "utf8")).toBe("# Mine\n");
  for (const file of ["theme.toml", "breacan.config.ts", "package.json"]) expect(existsSync(join(dir, file)), file).toBe(false);
}, 240_000);
