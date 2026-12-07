// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Guidance is resolved once: one parser for a notes file, and the chain of the foundation's, each kit's and the theme's own.
import { afterAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { blocksOf, guidanceChain, mergeChain, parseGuidance } from "../src/guidance.ts";

test("a notes file gives its lead and its sections, without the title, the comments or an empty section", () => {
  const { lead, sections } = parseGuidance("notes.md", "# Kit\n\n> Not reviewed: a draft.\n\n<!-- a prompt -->\n## Character\n\nCalm.\n\n## Type\n\n<!-- nothing yet -->\n");
  expect(lead).toBe("> Not reviewed: a draft.");
  expect([...sections]).toEqual([["Character", "Calm."]]);
});

test("a heading outside the sections, and a heading twice, fail naming the file and the heading", () => {
  expect(() => parseGuidance("kit/notes.md", "## Colour\n\nWarm.\n")).toThrow('kit/notes.md has the section "Colour"');
  expect(() => parseGuidance("kit/notes.md", "## Type\n\na\n\n## Type\n\nb\n")).toThrow('kit/notes.md has the section "Type" twice');
});

test("a heading may follow its ## with a tab, and an unknown one still fails", () => {
  expect([...parseGuidance("notes.md", "##\tCharacter\t\n\nCalm.\n").sections]).toEqual([["Character", "Calm."]]);
  expect(() => parseGuidance("notes.md", "##\tMood\n\nx\n")).toThrow('notes.md has the section "Mood"');
});

test("a ## followed by a lone carriage return is text, not a heading", () => {
  expect(parseGuidance("notes.md", "##\rPlain text.\n").sections.size).toBe(0);
});

test("a section's blocks: a paragraph across lines is one, and a list keeps its items", () => {
  expect(blocksOf("Calm and\nquiet.\n\n- one\n- two\n\nAfter.")).toEqual([{ kind: "p", text: "Calm and quiet." }, { kind: "ul", items: ["one", "two"] }, { kind: "p", text: "After." }]);
});

const reading = (files: Record<string, string>) => async (file: string) => {
  const text = files[file];
  if (text === undefined) throw Object.assign(new Error(`no ${file}`), { code: "ENOENT" });
  return text;
};
// near starts from gone, which starts from far: the order comes from what each theme.toml starts from.
const root = mkdtempSync(join(tmpdir(), "breacan-guidance-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));
for (const [kit, under] of [["far", undefined], ["gone", "far"], ["near", "gone"]] as const) {
  mkdirSync(join(root, kit));
  writeFileSync(join(root, kit, "theme.toml"), `name = "${kit}"\n${under ? `theme = "../${under}/theme.toml"\n` : ""}`);
}
const KITS = ["near", "gone", "far"].map((name) => ({ file: `${name}/theme.toml`, name }));

test("the chain is the foundation's, each kit's farthest first, then the theme's own, and a kit with no notes gives no layer", async () => {
  const chain = await guidanceChain({ root, foundation: { name: "material", guidance: "## Type\n\nF type.\n\n## Character\n\nFoundation.\n" }, kits: KITS, own: { file: "notes.md" } },
    reading({ "near/notes.md": "Near lead.\n\n## Character\n\nNear.\n", "far/notes.md": "## Character\n\nFar.\n", "notes.md": "## Character\n\nOwn.\n" }));
  expect(chain.map((layer) => [layer.from, layer.name])).toEqual([["foundation", "material"], ["kit", "far"], ["kit", "near"], ["theme", undefined]]);
  const merged = mergeChain(chain);
  expect(merged.lead).toBe("Near lead.");
  expect([...merged.sections]).toEqual([["Character", "Foundation.\n\nFar.\n\nNear.\n\nOwn."], ["Type", "F type."]]);
});

test("notes that are a kit's and the theme's own are read once", async () => {
  const chain = await guidanceChain({ foundation: { name: "breacan" }, kits: [{ file: "design/theme.toml", name: "design" }], own: { file: "./design/notes.md" } }, reading({ "./design/notes.md": "## Type\n\nOnce.\n" }));
  expect(chain.map((layer) => layer.from)).toEqual(["theme"]);
});

test("a notes file the theme must have, one that cannot be read, and an unknown heading each fail", async () => {
  const none = { root, foundation: { name: "breacan" }, kits: [] };
  await expect(guidanceChain({ ...none, own: { file: "notes.md" } }, reading({}))).rejects.toThrow("no notes.md");
  expect(await guidanceChain({ ...none, own: { file: "notes.md", optional: true } }, reading({}))).toEqual([]);
  await expect(guidanceChain({ ...none, kits: KITS }, async () => { throw Object.assign(new Error("denied"), { code: "EACCES" }); })).rejects.toThrow("denied");
  await expect(guidanceChain({ ...none, kits: KITS }, async () => "## Mood\n\nx\n")).rejects.toThrow('far/notes.md has the section "Mood"');
  await expect(guidanceChain({ foundation: { name: "ember", guidance: "## Mood\n\nx\n" }, kits: [] }, reading({}))).rejects.toThrow('the ember base\'s guidance has the section "Mood"');
});
