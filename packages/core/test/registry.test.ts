// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The first two acceptance checks, run as a user would from an empty folder, against a local registry that holds
// the workspace packages (scripts/local-registry.mjs). It needs the network once, for Verdaccio and for the
// packages the core depends on; it never publishes to npm. The studio and design-md packages are still stubs, so
// init and add wire them but they build no files of their own; tailwind is real.
import { afterAll, beforeAll, expect, test } from "bun:test";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startRegistry } from "../../../scripts/local-registry.mjs";

// The registry publishes a package as it is once it has an entry point, and as a stub until then.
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
  for (const line of ["wrote theme.toml", "wrote breacan.config.ts", "wrote src/styles/tokens.css", `wrote ports/tokens/${name}.tokens.json`, `wrote ports/tokens/${name}.resolver.json`]) expect(init.stdout).toContain(line);
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe(`name = "${name}"\nbase = "scheme"\n`);
  const config = readFileSync(join(dir, "breacan.config.ts"), "utf8");
  expect(config).toContain("addons: [scheme, dtcg, studio, designMd]");
  expect(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).devDependencies).toHaveProperty(["@breacan/design-md"]);
  expect(JSON.parse(readFileSync(join(dir, `ports/tokens/${name}.tokens.json`), "utf8")).color.accent.default.$value.hex).toMatch(/^#[0-9a-f]{6}$/);
  expect(breacan(dir, "check")).toMatchObject({ exitCode: 0 });
  expect(breacan(dir, "init", "--yes").stderr).toContain("already has theme.toml");

  const added = breacan(dir, "add", "tailwind");
  expect(added.stderr).not.toContain("error");
  expect(added.exitCode).toBe(0);
  expect(added.stdout).toContain("added @breacan/tailwind to breacan.config.ts");
  expect(JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).devDependencies).toHaveProperty(["@breacan/tailwind"]);
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain("addons: [scheme, dtcg, studio, designMd, tailwind]");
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

test("init --from an image on the apple foundation builds and checks, and leaves the guidance template", () => {
  const dir = project();
  copyFileSync(join(packages, "image/test/bands.png"), join(dir, "bands.png"));
  const init = breacan(dir, "init", "--from", "bands.png", "--foundation", "apple", "--name", "bands", "--yes");
  expect(init.stderr).not.toContain("error");
  expect(init.stderr).not.toContain("breacan:");
  expect(init.exitCode).toBe(0);
  expect(init.stdout).toContain("installed breacan, @breacan/image, @breacan/apple, @breacan/studio, @breacan/design-md");
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe('name = "bands"\nfoundation = "apple"\nbase = "scheme"\n');
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('"@breacan/image": {\n      file: "bands.png"');
  const notes = readFileSync(join(dir, "notes.md"), "utf8");
  expect(notes).toStartWith("# bands\n");
  expect(notes).toContain("## Do and Don't");
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('notes: "notes.md"');
  expect(init.stdout).toContain("breacan check    holds the files to the receipt and runs each addon's checks; build does not run them");
  expect(breacan(dir, "check").exitCode).toBe(0);
  expect(JSON.parse(breacan(dir, "check", "--json").stdout).theme.foundation).toBe("apple");
});

test("init --from a website on the apple foundation reads the page, builds and checks", async () => {
  const server = Bun.serve({ port: 0, fetch: () => new Response(Bun.file(join(packages, "website/test/index.html")), { headers: { "content-type": "text/html" } }) });
  try {
    const dir = project();
    const url = `http://localhost:${server.port}/`;
    const init = await breacanAsync(dir, "init", "--from", url, "--foundation", "apple", "--yes");
    expect(init.stderr).not.toContain("error");
    expect(init.stderr).not.toContain("breacan:");
    expect(init.exitCode).toBe(0);
    expect(JSON.parse(readFileSync(join(dir, "design/site.json"), "utf8")).url).toBe(url);
    expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe(`name = "${dir.split("/").pop()}"\nfoundation = "apple"\nbase = "scheme"\n`);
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
  expect(refused.stderr).toContain("the kit kit/theme.toml stands on material, so --foundation apple would give the theme two platform bases (material and apple)");
  expect(() => readFileSync(join(dir, "theme.toml"))).toThrow();
  const init = breacan(dir, "init", "--from", "kit/theme.toml", "--foundation", "material", "--name", "app", "--yes");
  expect(init.stderr).not.toContain("error");
  expect(init.exitCode).toBe(0);
  expect(readFileSync(join(dir, "theme.toml"), "utf8")).toBe('name = "app"\nfoundation = "material"\nbase = "kit/theme.toml"\n');
  expect(breacan(dir, "check").exitCode).toBe(0);
});
