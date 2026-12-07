// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan/guidance`: guidance, the notes a foundation, a kit and a theme give, resolved once as a chain: the
// foundation's, then each kit's (the farthest first), then the theme's own. DESIGN.md and studio read the chain
// from here, so a heading, a comment or a mistake in a notes file means one thing everywhere.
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
  const [lead = "", ...parts] = text.replace(/\r\n/g, "\n").replace(/<!--[\s\S]*?-->/g, "").replace(/^\s*# .*\n/, "").split(/^##[^\S\n]+(.+?)[^\S\n]*$/m);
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

/** What studio and DESIGN.md call each design language, by its base's name; one this table does not know shows by its name. */
// shortcut: names the built-in bases only, upgrade when a base part carries a title of its own.
export const LANGUAGES: Record<string, string> = { breacan: "Breacán", neutral: "Breacán", material: "Material 3", apple: "Apple" };
export const languageName = (base: string) => LANGUAGES[base] ?? base;

/** One layer of the chain with its notes read: `name` is the foundation's base or the kit's, and `file` the notes file, which a foundation has none of. */
export interface Layer { from: "foundation" | "kit" | "theme"; name?: string; file?: string; guidance: Guidance }

/** What a chain starts from: the foundation and its base's `guidance`, the kits (nearest first, as the build reads them) and the theme's own notes file. */
export interface ChainSources {
  foundation: { name: string; guidance?: string };
  kits: Kit[];
  /** `optional`: a file that is not there gives no layer; without it, the file must be there. */
  own?: { file: string; optional?: boolean };
  /** The file the caller writes: never read as a kit's notes, though it sits where they would. */
  writes?: string;
}

/**
 * The chain: the foundation's guidance, then each kit's notes.md beside its theme.toml, farthest first, then the
 * theme's own notes. A kit with no notes.md gives no layer, and a file that is both a kit's and the theme's own is read
 * once, as the theme's own. Any other failure to read, or a heading it does not know, fails naming the file.
 */
export const guidanceChain = async ({ foundation, kits, own, writes }: ChainSources, read: (file: string) => Promise<string>): Promise<Layer[]> => {
  const missing = (error: NodeJS.ErrnoException) => { if (error.code === "ENOENT") return undefined; throw error; };
  const files = [
    ...[...kits].reverse().map((kit) => ({ from: "kit" as const, name: kit.name, file: join(dirname(kit.file), "notes.md"), optional: true }))
      .filter((kit) => [own?.file, writes].every((taken) => taken === undefined || kit.file !== join(taken))),
    ...(own ? [{ from: "theme" as const, name: undefined, optional: false, ...own }] : []),
  ];
  const chain: Layer[] = foundation.guidance === undefined ? [] : [{ from: "foundation", name: foundation.name, guidance: parseGuidance(`the ${foundation.name} base's guidance`, foundation.guidance) }];
  for (const { from, name, file, optional } of files) {
    const text = await (optional ? read(file).catch(missing) : read(file));
    if (text !== undefined) chain.push({ from, ...(name !== undefined && { name }), file, guidance: parseGuidance(file, text) });
  }
  return chain;
};

/** The chain as one: each layer's lead, then each section's text in `SECTIONS` order, the layers' text in chain order. */
export const mergeChain = (chain: Layer[]): Guidance => {
  const join = (parts: (string | undefined)[]) => parts.filter(Boolean).join("\n\n");
  return {
    lead: join(chain.map((layer) => layer.guidance.lead)),
    sections: new Map(SECTIONS.flatMap((name) => { const text = join(chain.map((layer) => layer.guidance.sections.get(name))); return text ? [[name, text] as const] : []; })),
  };
};
