// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Guidance is resolved once: one parser for a notes file, and the chain of the foundation's, each kit's and the theme's own.
import { expect, test } from "bun:test";
import { blocksOf, kitLayers, mergeChain, parseGuidance, resolveChain } from "../src/guidance.ts";

test("a notes file gives its lead and its sections, without the title, the comments or an empty section", () => {
  const { lead, sections } = parseGuidance("notes.md", "# Kit\n\n> Not reviewed: a draft.\n\n<!-- a prompt -->\n## Character\n\nCalm.\n\n## Type\n\n<!-- nothing yet -->\n");
  expect(lead).toBe("> Not reviewed: a draft.");
  expect([...sections]).toEqual([["Character", "Calm."]]);
});

test("a heading outside the sections, and a heading twice, fail naming the file and the heading", () => {
  expect(() => parseGuidance("kit/notes.md", "## Colour\n\nWarm.\n")).toThrow('kit/notes.md has the section "Colour"');
  expect(() => parseGuidance("kit/notes.md", "## Type\n\na\n\n## Type\n\nb\n")).toThrow('kit/notes.md has the section "Type" twice');
});

test("a section's blocks: a paragraph across lines is one, and a list keeps its items", () => {
  expect(blocksOf("Calm and\nquiet.\n\n- one\n- two\n\nAfter.")).toEqual([{ kind: "p", text: "Calm and quiet." }, { kind: "ul", items: ["one", "two"] }, { kind: "p", text: "After." }]);
});

test("the kits' layers run farthest first, each with the notes beside its theme.toml", () => {
  expect(kitLayers([{ file: "near/theme.toml", name: "near" }, { file: "far/theme.toml", name: "far" }])).toEqual([
    { from: "kit", name: "far", file: "far/notes.md" },
    { from: "kit", name: "near", file: "near/notes.md" },
  ]);
});

test("the chain reads each layer that has notes, skips one with none, and merges each section in chain order", async () => {
  const files: Record<string, string> = {
    "foundation.md": "## Character\n\nFoundation.\n\n## Type\n\nF type.\n",
    "kit/notes.md": "Kit lead.\n\n## Character\n\nKit.\n",
    "notes.md": "## Character\n\nOwn.\n",
  };
  const chain = await resolveChain([
    { from: "foundation", name: "material", file: "foundation.md" },
    ...kitLayers([{ file: "kit/theme.toml", name: "kit" }, { file: "gone/theme.toml", name: "gone" }]),
    { from: "theme", name: "own", file: "notes.md" },
  ], async (file) => files[file]);
  expect(chain.map((layer) => layer.name)).toEqual(["material", "kit", "own"]);
  const merged = mergeChain(chain);
  expect(merged.lead).toBe("Kit lead.");
  expect([...merged.sections]).toEqual([["Character", "Foundation.\n\nKit.\n\nOwn."], ["Type", "F type."]]);
});

test("a layer whose notes have an unknown heading fails the chain, naming its file", async () => {
  await expect(resolveChain([{ from: "kit", name: "kit", file: "kit/notes.md" }], async () => "## Mood\n\nx\n")).rejects.toThrow('kit/notes.md has the section "Mood"');
});
