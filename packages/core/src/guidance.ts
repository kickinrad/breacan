// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan/guidance`: guidance, the notes a foundation, a kit and a theme give, resolved once as a chain: the
// foundation's, then each kit's (the farthest first), then the theme's own. DESIGN.md, the coding-agent skills and
// studio read the chain from here, so a heading, a comment or a mistake in a notes file means one thing everywhere.
import { dirname, join } from "node:path";
import type { Kit } from "./addon.ts";

/** The sections of a notes file, in the order a reader gets them. */
export const SECTIONS = ["Character", "Colour use", "Type", "Layout", "Shape", "Components", "Motion", "Writing", "Do and Don't"] as const;
export type Section = (typeof SECTIONS)[number];

/** One notes file: the text before its first section (such as the "Not reviewed" line), and the sections it fills. */
export interface Guidance { lead: string; sections: Map<Section, string> }

/** A section's text as a reader shows it: paragraphs and bulleted lists. */
export type Block = { kind: "p"; text: string } | { kind: "ul"; items: string[] };

/**
 * A notes file. Its title and HTML comments (the template's prompts) are dropped, and a section left empty is left
 * out. A heading outside `SECTIONS`, or one twice, fails naming the file, so a typo never drops the author's text.
 */
export const parseGuidance = (file: string, text: string): Guidance => {
  const [lead = "", ...parts] = text.replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, "").replace(/^\s*# .*\n/, "").split(/^## +(.+?) *$/m);
  const sections = new Map<Section, string>();
  for (let index = 0; index < parts.length; index += 2) {
    const heading = parts[index]!;
    if (!(SECTIONS as readonly string[]).includes(heading)) throw new Error(`guidance: ${file} has the section "${heading}"; its sections are ${SECTIONS.join(", ")}`);
    if (sections.has(heading as Section)) throw new Error(`guidance: ${file} has the section "${heading}" twice`);
    const content = parts[index + 1]!.trim();
    if (content) sections.set(heading as Section, content);
  }
  return { lead: lead.trim(), sections };
};

/**
 * A section's paragraphs and `- ` or `* ` lists, for a page that draws them.
 * shortcut: reads paragraphs and bulleted lists only; upgrade to a Markdown parser when guidance needs more.
 */
export const blocksOf = (text: string): Block[] => {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: "p", text: paragraph.join(" ") });
    paragraph = [];
  };
  for (const line of text.split(/\r?\n/)) {
    const item = /^[-*]\s+(.+)$/.exec(line);
    if (item) {
      flush();
      const last = blocks.at(-1);
      if (last?.kind === "ul") last.items.push(item[1]!.trim());
      else blocks.push({ kind: "ul", items: [item[1]!.trim()] });
    } else if (!line.trim()) flush();
    else paragraph.push(line.trim());
  }
  flush();
  return blocks;
};

/** Where a layer of the chain comes from: `name` is the foundation's, the kit's or the theme's own name. */
export interface Layer { from: "foundation" | "kit" | "theme"; name: string; file: string }

/** A layer with its notes read. */
export interface Resolved extends Layer { guidance: Guidance }

/** The notes file that sits beside a theme.toml. */
export const notesBeside = (themeFile: string) => join(dirname(themeFile), "notes.md");

/**
 * The layers a theme's chain has below its own notes, in order: the kits, farthest first (`kits` lists the nearest
 * first, as the build reads them), each with the notes.md beside its theme.toml. The foundation's layer, when it has
 * notes, goes before them and the theme's own after; the caller gives both.
 */
export const kitLayers = (kits: Kit[]): Layer[] => [...kits].reverse().map((kit) => ({ from: "kit", name: kit.name, file: notesBeside(kit.file) }));

/**
 * Reads each layer's file with `read`, which returns undefined for a file that is not there: a layer with no notes
 * gives none, but a file that cannot be read for another reason, or has a heading it does not know, fails.
 */
export const resolveChain = async (layers: Layer[], read: (file: string) => Promise<string | undefined>): Promise<Resolved[]> => {
  const resolved: Resolved[] = [];
  for (const layer of layers) {
    const text = await read(layer.file);
    if (text !== undefined) resolved.push({ ...layer, guidance: parseGuidance(layer.file, text) });
  }
  return resolved;
};

/** The chain as one: each layer's lead, then each section's text in `SECTIONS` order, the layers' text in chain order. */
export const mergeChain = (chain: Resolved[]): Guidance => {
  const join = (parts: (string | undefined)[]) => parts.filter(Boolean).join("\n\n");
  return {
    lead: join(chain.map((layer) => layer.guidance.lead)),
    sections: new Map(SECTIONS.flatMap((name) => { const text = join(chain.map((layer) => layer.guidance.sections.get(name))); return text ? [[name, text] as const] : []; })),
  };
};
