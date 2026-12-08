// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// writeBlend, which `breacan blend` and studio both call: the config goes back when the build fails, and a restore
// that fails still says why the build failed.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { PlatformState } from "../src/addon.ts";
import { readBlend, setBlend, writeBlend } from "../src/blend.ts";

const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const CONFIG = `export default defineConfig({ addons: [apple], platforms: { ios: "branded" } });\n`;
const IOS: PlatformState = { follows: "apple", blend: "branded" };
const project = () => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-blend-"));
  dirs.push(dir);
  writeFileSync(join(dir, "breacan.config.ts"), CONFIG);
  return dir;
};

test("writeBlend writes the new blend under platforms, builds and returns both", async () => {
  const dir = project();
  const done = await writeBlend(dir, "ios", IOS, ["colour=apple"], () => "wrote x\n");
  expect(done).toEqual({ value: "branded, colour=apple", built: "wrote x\n" });
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('platforms: { ios: "branded, colour=apple" }');
});

test("writeBlend keeps the system a platform follows, and adds the map when the config has none", async () => {
  const dir = project();
  writeFileSync(join(dir, "breacan.config.ts"), `export default defineConfig({ platforms: { ios: { follows: "material", blend: "theme" } } });\n`);
  await writeBlend(dir, "ios", { follows: "material", blend: "theme" }, ["material"], () => "");
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('ios: { follows: "material", blend: "material" }');
  writeFileSync(join(dir, "breacan.config.ts"), "export default defineConfig({ addons: [] });\n");
  await writeBlend(dir, "web", { follows: "tartan", blend: "theme" }, ["branded"], () => "");
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toContain('platforms: {\n    web: "branded"');
});

test("writeBlend awaits an asynchronous build", async () => {
  const dir = project();
  const done = await writeBlend(dir, "ios", IOS, ["colour=apple"], async () => { await Bun.sleep(10); return "wrote y\n"; });
  expect(done.built).toBe("wrote y\n");
});

test("writeBlend puts the config back, byte for byte, when the build fails", async () => {
  const dir = project();
  await expect(writeBlend(dir, "ios", IOS, ["colour=apple"], () => { throw new Error("the build said no"); })).rejects.toThrow("the build said no");
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(CONFIG);
});

test("a config that cannot be written is left as it was, and the error says why", async () => {
  const dir = project();
  // A folder where the temporary file goes makes the write fail before the config changes.
  mkdirSync(join(dir, `.breacan.config.ts.${process.pid}.tmp`));
  await expect(writeBlend(dir, "ios", IOS, ["colour=apple"], () => "never\n")).rejects.toThrow();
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
  const error = await writeBlend(dir, "ios", IOS, ["colour=apple"], build).catch((each: Error) => each);
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).toContain("the build failed (the build said no) and breacan.config.ts could not be put back (");
  expect(((error as Error).cause as Error).message).toBe("the build said no");
});

test("writeBlend names the platform of a bad blend and writes nothing", async () => {
  const dir = project();
  await expect(writeBlend(dir, "ios", IOS, ["colour=material"])).rejects.toThrow('breacan.config.ts: platforms.ios: "colour=material" is not a preset');
  expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(CONFIG);
});

test("only the retired word yours fails, and names theme; a platform whose name holds it still works", () => {
  expect(() => readBlend("yours", "apple", "blend")).toThrow('"yours" says yours, which is now theme: write "theme"');
  expect(() => readBlend("branded, colour=yours", "apple", "blend")).toThrow('write "branded, colour=theme"');
  expect(() => setBlend(readBlend("apple", "apple", "blend"), "apple", ["type=yours"], "blend")).toThrow('write "type=theme"');
  expect(readBlend("brand-yours", "brand-yours", "blend").colour).toBe(true);
  expect(readBlend("theme, colour=brand-yours", "brand-yours", "blend").colour).toBe(true);
  expect(readBlend("brand-yours, type=theme", "brand-yours", "blend").type).toBe(false);
});

test("writeBlend refuses a platforms map it cannot edit without losing what it holds, and writes nothing", async () => {
  const dir = project();
  const spread = 'const mine = { ios: { follows: "material", blend: "theme" } };\nexport default defineConfig({ platforms: { ...mine } });\n';
  for (const config of [spread, "export default defineConfig({ platforms: MINE });\n", "export default defineConfig({ platforms: { ios: MINE } });\n"]) {
    writeFileSync(join(dir, "breacan.config.ts"), config);
    await expect(writeBlend(dir, "ios", { follows: "material", blend: "theme" }, ["branded"], () => "")).rejects.toThrow('breacan sets platforms only in a plain object literal with plain keys; set platforms.ios to "branded" on this line by hand');
    expect(readFileSync(join(dir, "breacan.config.ts"), "utf8")).toBe(config);
  }
});
