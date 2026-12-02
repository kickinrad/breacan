// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The apple base against the core's roles: every role gets a value and a mapping row, the fill order runs published,
// then derived, then judged or kept, Apple publishes at least half the colour roles it has a counterpart for, and a
// project builds on the base through the CLI.
import { afterAll, expect, test } from "bun:test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ROLES, type BasePart, type Token } from "breacan";
import { contrast } from "breacan/color";
import { cssValue } from "breacan/css";
import { builtins } from "../../core/src/builtins.ts";
import { loadBases, permutationsOf, type Theme } from "../../core/src/theme.ts";
import { contrastFailures, countRows, mappingGaps } from "../../core/test/coverage.ts";
import apple, { appleTokens, rows } from "../src/index.ts";

const core = join(import.meta.dir, "../../core");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const bases = [...builtins.parts, ...apple.parts].filter((part): part is BasePart => part.kind === "base");
const theme = (extra: Partial<Theme> = {}): Theme => ({ file: "theme.toml", name: "ios", base: "apple", palette: {}, roles: {}, platform: {}, ...extra });
const list = async (mode: string, extra?: Partial<Theme>) => {
  const each = theme(extra);
  const loaded = await loadBases(each, bases, (base, wanted) => base.tokens({ options: {}, scheme: wanted.scheme, read: async () => "", log() {}, warn() {} }));
  return permutationsOf(each, loaded).find(({ mode: found }) => found.name === mode)!.tokens;
};
const resolved = async (mode: string, extra?: Partial<Theme>) => new Map((await list(mode, extra)).map((token) => [token.path, token]));
const hex = (tokens: Map<string, Token>, path: string) => cssValue(tokens.get(path)!);
const colourRoles = ROLES.filter((role) => role.type === "color" && !role.optional);
// Apple names no colour for these jobs: no success, warning or info colour, no inverse surface or scrim, no tonal
// container for the tint or for danger, and iOS draws focus in the tint. The bar counts the rest, and each of these
// rows says why Apple has none.
const ABSENT = /^color\.(on-)?status\.(success|warning|info)\.|^color\.(surface|text)\.inverse$|^color\.scrim$|^color\.focus$|^color\.(on-)?accent\.muted$|^color\.(on-)?status\.danger\.muted$/;
const counterpart = colourRoles.filter((role) => !ABSENT.test(role.path));

test("every core role gets a value, a mapping row and its contrast, and Apple publishes at least half the colour roles it has a counterpart for", async () => {
  for (const mode of ["light", "dark"]) {
    const tokens = await list(mode);
    const byPath = new Map(tokens.map((token) => [token.path, token]));
    for (const role of ROLES) expect(byPath.get(role.path)?.type, `${role.path} in ${mode}`).toBe(role.type);
    expect(contrastFailures(tokens), mode).toEqual([]);
    expect(mappingGaps(appleTokens(mode === "dark").mapping), mode).toEqual([]);
  }
  expect(Object.keys(rows).sort()).toEqual(ROLES.map((role) => role.path).sort());
  const count = (source: string) => colourRoles.filter((role) => rows[role.path]!.source === source).length;
  const published = counterpart.filter((role) => rows[role.path]!.source === "published").length;
  console.log(`apple: of ${colourRoles.length} colour roles, ${count("published")} published, ${count("derived")} derived, ${count("judged")} judged, ${count("kept")} kept`);
  console.log(`apple: of ${counterpart.length} colour roles with an Apple counterpart, ${published} published (${Math.round(published / counterpart.length * 100)}%)`);
  // The bar counts a role Apple names as published, resolved or not: a native output emits Apple's symbol and the system supplies the value.
  const resolved = counterpart.filter((role) => rows[role.path]!.resolved).length;
  console.log(`apple: of those ${published} published by name, ${resolved} are resolved (Apple lists no numeric value) and ${published - resolved} are numeric`);
  expect(published / counterpart.length).toBeGreaterThanOrEqual(0.5);
  for (const role of colourRoles.filter((each) => ABSENT.test(each.path))) expect(rows[role.path]!.source, role.path).not.toBe("published");
  expect(colourRoles.filter((role) => /^color\.(on-)?status\.(success|warning|info)\./.test(role.path)).every((role) => rows[role.path]!.source === "judged")).toBe(true);
});

test("a resolved row is a published one with a note and a symbol, and no numeric swatch is marked resolved", () => {
  const resolved = Object.entries(rows).filter(([, row]) => row.resolved).map(([role]) => role).sort();
  expect(resolved).toEqual(["color.border.default", "color.fill.default", "color.fill.muted", "color.surface.default", "color.surface.overlay", "color.surface.sunken", "color.text.default"]);
  for (const role of resolved) {
    expect(rows[role]!.source, role).toBe("published");
    expect(rows[role]!.note, role).toContain("not published numerically");
    expect(rows[role]!.symbols?.swiftui, role).toBeTruthy();
  }
  // The numeric swatches HIG Color lists are published, not resolved; a semantic background with no listed value is derived.
  for (const role of ["color.accent.default", "color.border.strong", "color.status.danger.default"]) expect(rows[role]!.resolved, role).toBeUndefined();
  expect(rows["color.surface.raised"]!.source).toBe("derived");
  const counts = countRows(appleTokens(false).mapping);
  expect(counts.resolved).toBe(7);
  expect(counts.published).toBe(Object.values(rows).filter((row) => row.source === "published" && !row.resolved).length);
});

test("each row cites Apple, names its symbol, and no two rows share a token", () => {
  const tokens = new Map<string, string>();
  for (const [role, row] of Object.entries(rows)) {
    expect(row.cite, `${role} cites`).toMatch(/^https:\/\/developer\.apple\.com\/(design\/human-interface-guidelines|documentation)\//);
    expect(row.note ?? row.token, `${role} says why or names its token`).toBeTruthy();
    if (row.token) {
      expect(tokens.get(row.token), `${row.token} on ${role}`).toBeUndefined();
      tokens.set(row.token, role);
    }
    // A published or derived colour from a named Apple colour, and each type style, carries its UIKit or SwiftUI symbol.
    if (row.token && /^(color|type|font)\./.test(role)) expect(Object.keys(row.symbols ?? {}).sort(), `${role} symbols`).toEqual(expect.arrayContaining(["swiftui"]));
  }
  expect(rows["color.fill.default"]!.symbols).toEqual({ uikit: "UIColor.systemFill", swiftui: "Color(.systemFill)" });
  expect(rows["color.text.default"]!.symbols!.uikit).toBe("UIColor.label");
  expect(rows["color.border.default"]!.symbols!.uikit).toBe("UIColor.separator");
  expect(rows["color.accent.default"]!.symbols!.uikit).toBe("UIView.tintColor");
});

test("a published role takes Apple's swatch, in the light and the dark scheme", async () => {
  const [light, dark] = [await resolved("light"), await resolved("dark")];
  expect(hex(light, "color.surface.default")).toBe("#ffffff");
  expect(hex(dark, "color.surface.default")).toBe("#000000");
  expect(hex(light, "color.surface.raised")).toBe("#f2f2f7");
  expect(hex(dark, "color.surface.raised")).toBe("#1c1c1e");
  expect(hex(light, "color.accent.default")).toBe("#0088ff");
  expect(hex(dark, "color.accent.default")).toBe("#0091ff");
  expect(hex(light, "color.status.danger.default")).toBe("#ff383c");
  expect(hex(light, "color.border.default")).toBe("rgba(60, 60, 67, 0.29)");
  expect(hex(light, "size.touch")).toBe("44px");
  expect(hex(light, "icon.set")).toBe("SF Symbols");
  expect(hex(light, "type.body")).toContain("17px/1.2941");
  expect(hex(light, "type.label")).toMatch(/^600 17px/);
});

test("color.text.subtle is derived, not published, since tertiaryLabel reads below 3:1, and the derived text roles meet their floors", async () => {
  expect(rows["color.text.subtle"]!.source).toBe("derived");
  expect(rows["color.text.subtle"]!.token).toBe("tertiaryLabel");
  const light = await resolved("light");
  // tertiaryLabel over white is 60, 60, 67 at 30%.
  expect(contrast("#c4c4c6", "#ffffff")).toBeLessThan(3);
  expect(contrast(hex(light, "color.text.subtle"), "#ffffff")).toBeGreaterThanOrEqual(3);
  expect(contrast(hex(light, "color.text.muted"), hex(light, "color.fill.default"))).toBeGreaterThanOrEqual(4.5);
  // White on systemBlue is below the floor, so the on-colour is the black that reads.
  expect(contrast("#ffffff", "#0088ff")).toBeLessThan(4.5);
  expect(hex(light, "color.on-accent.default")).toBe("#000000");
});

test("a derived role follows its source: the fills composite the translucent system fills, and the aliases follow their target", async () => {
  // The theme's text colour in each mode, which color.surface.inverse takes and color.text.inverse reads on.
  const tables = (palette: Record<string, string>) => ({ palette, roles: {}, platform: {} });
  const tokens = await resolved("light", {
    palette: { ink: "#101820" }, roles: { "color.text.default": "ink" },
    modes: { light: tables({}), dark: { media: "(prefers-color-scheme: dark)", ...tables({ ink: "#e8eef5" }) } },
  });
  expect(hex(tokens, "color.surface.inverse")).toBe("#101820");
  const fill = hex(await resolved("light"), "color.fill.default");
  // systemFill is 20% gray over white in light, so the fill is a light gray, not Apple's translucent value.
  expect(fill).toMatch(/^#[0-9a-f]{6}$/);
  expect(contrast(fill, "#ffffff")).toBeLessThan(1.3);
  expect(hex(await resolved("dark"), "color.fill.default")).toMatch(/^#[0-9a-f]{6}$/);
  expect(rows["color.fill.default"]!.source).toBe("published");
  expect(rows["color.fill.default"]!.resolved).toBe(true);
  expect(rows["color.fill.default"]!.symbols!.swiftui).toBe("Color(.systemFill)");
});

test("a kept role is left to neutral, and the mapping says so", async () => {
  const { tokens, mapping } = appleTokens(false);
  for (const role of ROLES.filter((each) => rows[each.path]!.source === "kept")) {
    expect(role.path.split(".").reduce<any>((node, part) => node?.[part], tokens), role.path).toBeUndefined();
    expect(mapping[role.path]!.source).toBe("kept");
  }
  expect(rows["motion.duration.short"]!.source).toBe("kept");
  expect(rows["color.scrim"]!.source).toBe("kept");
});

// A project on the apple base, built through the CLI.
const project = (themeText: string, config?: string) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-apple-"));
  dirs.push(dir);
  cpSync(join(import.meta.dir, "fixtures/apple"), dir, { recursive: true });
  writeFileSync(join(dir, "theme.toml"), themeText);
  if (config) writeFileSync(join(dir, "breacan.config.ts"), config);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  symlinkSync(join(import.meta.dir, ".."), join(dir, "node_modules/@breacan/apple"));
  return dir;
};
const run = (dir: string, verb: string) => {
  const done = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), verb], { cwd: dir });
  return { exitCode: done.exitCode, out: `${done.stdout}${done.stderr}` };
};

test("a project builds on the apple base with breacan build, and check passes", () => {
  const dir = project('name = "ios"\nfoundation = "apple"\n');
  const built = run(dir, "build");
  expect(built.exitCode, built.out).toBe(0);
  const css = readFileSync(join(dir, "src/styles/tokens.css"), "utf8");
  expect(css).toContain("--color-accent-default: #0088ff;");
  expect(css).toContain("--color-surface-default: #000000;");
  expect(run(dir, "check").exitCode).toBe(0);
});
