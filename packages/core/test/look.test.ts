// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// writeLook, which `breacan look` and studio both call: the config goes back when the build fails, and a restore
// that fails still says why the build failed.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { OutputSummary } from "../src/addon.ts";
import { readLook, setLook, writeLook } from "../src/look.ts";

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const CONFIG = `export default defineConfig({ addons: [apple], options: { "@breacan/apple": { "look": "branded" } } });\n`;
const OUTPUT: OutputSummary = { name: "apple", addon: "@breacan/apple", options: { look: "branded" }, looks: { look: "apple" } };
const project = () => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-look-"));
  dirs.push(dir);
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG);
  return dir;
};

test("writeLook writes the new value, builds and returns both", async () => {
  const dir = project();
  const done = await writeLook(dir, OUTPUT, "look", ["colour=apple"], () => "wrote x\n");
  expect(done).toEqual({ value: "branded, colour=apple", built: "wrote x\n" });
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('"look": "branded, colour=apple"');
});

test("writeLook awaits an asynchronous build", async () => {
  const dir = project();
  const done = await writeLook(dir, OUTPUT, "look", ["colour=apple"], async () => { await Bun.sleep(10); return "wrote y\n"; });
  expect(done.built).toBe("wrote y\n");
});

test("writeLook puts the config back, byte for byte, when the build fails", async () => {
  const dir = project();
  await expect(writeLook(dir, OUTPUT, "look", ["colour=apple"], () => { throw new Error("the build said no"); })).rejects.toThrow("the build said no");
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(CONFIG);
});

test("a config that cannot be written is left as it was, and the error says why", async () => {
  const dir = project();
  // A folder where the temporary file goes makes the write fail before the config changes.
  mkdirSync(join(dir, `.breacan.config.ts.${process.pid}.tmp`));
  await expect(writeLook(dir, OUTPUT, "look", ["colour=apple"], () => "never\n")).rejects.toThrow();
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(CONFIG);
});

test("a restore that fails keeps the build's own message in its error", async () => {
  const dir = project();
  // The build leaves a folder where the config was, so writing the config back fails.
  const build = () => {
    rmSync(join(dir, "breacan.config.ts"));
    mkdirSync(join(dir, "breacan.config.ts"));
    throw new Error("the build said no");
  };
  const error = await writeLook(dir, OUTPUT, "look", ["colour=apple"], build).catch((each: Error) => each);
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).toContain("the build failed (the build said no) and breacan.config.ts could not be put back (");
  expect(((error as Error).cause as Error).message).toBe("the build said no");
});

test("writeLook names the output and option of a bad setting and writes nothing", async () => {
  const dir = project();
  await expect(writeLook(dir, OUTPUT, "look", ["colour=material"])).rejects.toThrow('output apple, option look: "colour=material" is not a preset');
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(CONFIG);
});

test("only the retired word yours fails, and names theme; a platform whose name holds it still works", () => {
  expect(() => readLook("yours", "apple", "look")).toThrow('"yours" says yours, which is now theme: write "theme"');
  expect(() => readLook("branded, colour=yours", "apple", "look")).toThrow('write "branded, colour=theme"');
  expect(() => setLook(readLook("apple", "apple", "look"), "apple", ["type=yours"], "look")).toThrow('write "type=theme"');
  expect(readLook("brand-yours", "brand-yours", "look").colour).toBe(true);
  expect(readLook("theme, colour=brand-yours", "brand-yours", "look").colour).toBe(true);
  expect(readLook("brand-yours, type=theme", "brand-yours", "look").type).toBe(false);
});
