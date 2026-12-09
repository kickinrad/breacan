// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The addon index: every entry in index/ passes, the core's bundled copy matches it, and each way an entry can be bad
// fails naming its file. The bad entries run through the script as CI does, on a copy of the folder.
import { expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bundle, fileFor, load } from "../scripts/addon-index.mjs";
import { RETIRED } from "../packages/core/src/project.ts";
import { root } from "./helpers.ts";

const good = `name: "@breacan/demo"\ntype: official\ndescription: "A demo."\nrepository: https://github.com/kickinrad/breacan\nparts:\n  - output:demo\n`;
// Problems from the index folder after `edit` changes a copy of it.
const problemsAfter = (edit: (dir: string) => void) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-index-"));
  cpSync(join(root, "index"), dir, { recursive: true });
  edit(dir);
  return load(dir).problems;
};
const put = (name: string, text: string) => (dir: string) => writeFileSync(join(dir, name), text);

test("every entry passes, the bundled copy matches, and each @breacan package is listed, a retired one excepted", () => {
  const { entries, problems } = load(join(root, "index"));
  expect(problems).toEqual([]);
  expect(readFileSync(join(root, "packages/core/src/addon-index.json"), "utf8")).toBe(bundle(entries));
  const names = entries.map((entry) => (entry as { name: string }).name);
  const packages = readdirSync(join(root, "packages")).filter((dir) => dir !== "core");
  // A retired package stays only so a config that names it gets the core's upgrade message; breacan add offers it not.
  for (const dir of packages) expect(names.includes(`@breacan/${dir}`)).toBe(!Object.hasOwn(RETIRED, `@breacan/${dir}`));
});

test("the script exits 1 on a bad entry in an isolated index, naming the file, and 0 on the repo's index", () => {
  const script = join(root, "scripts/addon-index.mjs");
  expect(Bun.spawnSync(["bun", script]).exitCode).toBe(0);
  const fixture = mkdtempSync(join(tmpdir(), "breacan-index-"));
  cpSync(join(root, "index"), join(fixture, "index"), { recursive: true });
  mkdirSync(join(fixture, "packages/core/src"), { recursive: true });
  cpSync(join(root, "packages/core/src/addon-index.json"), join(fixture, "packages/core/src/addon-index.json"));
  expect(Bun.spawnSync(["bun", script, "--root", fixture]).exitCode).toBe(0);
  writeFileSync(join(fixture, "index/breacan__demo.yaml"), good.replace("official", "popular"));
  const { exitCode, stderr } = Bun.spawnSync(["bun", script, "--root", fixture]);
  expect(exitCode).toBe(1);
  expect(stderr.toString()).toBe('breacan__demo.yaml: unknown type "popular"; the types are official, verified, community, paid\n');
});

test("a bad entry fails and says why", () => {
  const demo = (from: string, to: string) => put("breacan__demo.yaml", good.replace(from, to));
  expect(problemsAfter(demo("official", "popular"))[0]).toContain('unknown type "popular"');
  expect(problemsAfter(demo("@breacan/demo", "demo"))[0]).toContain("official name");
  expect(problemsAfter(put("breacan-demo.yaml", good.replace("@breacan/demo", "breacan-demo").replace("official", "community")))).toEqual([]);
  expect(problemsAfter(put("breacan-demo.yaml", good.replace("@breacan/demo", "breacan-demo"))).join()).toContain("official name");
  expect(problemsAfter(put("breacan__demo.yaml", good.replace("official", "community")))[0]).toContain("not in the @breacan scope");
  expect(problemsAfter(put("author__demo.yaml", good.replace("@breacan/demo", "@author/demo").replace("official", "community")))[0]).toContain("@author/breacan-<name>");
  expect(problemsAfter(demo("repository: https://github.com/kickinrad/breacan\n", ""))).toEqual(['breacan__demo.yaml: missing "repository"']);
  expect(problemsAfter(demo("parts:\n  - output:demo\n", ""))).toEqual(['breacan__demo.yaml: missing "parts"']);
  expect(problemsAfter(demo("output:demo", "widget:demo"))[0]).toContain('part "widget:demo"');
  expect(problemsAfter(demo("https://", "http://"))[0]).toContain("https:// URL");
  expect(problemsAfter(demo("type:", "kind: x\ntype:"))[0]).toContain('unknown field "kind"');
  expect(problemsAfter(put("breacan__demo.yaml", "- not a mapping\n"))[0]).toContain("must be a mapping");
  expect(problemsAfter(put("breacan__demo.yaml", "name: [\n"))[0]).toContain("not valid YAML");
  expect(problemsAfter(put("breacan__other.yaml", good))[0]).toContain("the file must be breacan__demo.yaml");
});

test("a duplicate name fails", () => {
  const image = readFileSync(join(root, "index/breacan__image.yaml"), "utf8");
  const problems = problemsAfter(put("breacan__image2.yaml", image));
  expect(problems).toContain('breacan__image2.yaml: duplicates breacan__image.yaml, which is also "@breacan/image"');
});

test("file names follow the package name", () => {
  expect(fileFor("@breacan/image")).toBe("breacan__image.yaml");
  expect(fileFor("breacan-foo")).toBe("breacan-foo.yaml");
  expect(fileFor("@author/breacan-foo")).toBe("author__breacan-foo.yaml");
});

test("each coding agent's entry lists the parts its addon provides", async () => {
  const { entries } = load(join(root, "index"));
  for (const agent of ["claude", "codex", "agy"]) {
    const addon = (await import(join(root, "packages", agent, "src/index.ts"))).default as { parts: { kind: string; name: string }[] };
    const entry = entries.find((each) => (each as { name: string }).name === `@breacan/${agent}`) as { parts: string[] };
    expect(entry.parts, agent).toEqual(addon.parts.map((part) => `${part.kind}:${part.name}`));
  }
});
