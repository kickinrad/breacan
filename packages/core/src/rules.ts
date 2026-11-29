// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Data rules for `breacan lint --rules <file>`: a JSON file of rule records that an addon writes, such as the
// agent-plugin's breacan.rules.json, so a project that holds only the file lints against a theme it does not build.
// The file is `{ "rules": [ … ] }`, each record one of the kinds below. A record of any other kind fails the load, so a
// file from a newer Breacán is never half-read.
//   usage      { variable, on[] }  a text colour on a background its rule does not list
//   variables  { names[] }         a var() in a namespace the theme owns that the theme does not define
//   emoji-icon {}                  an emoji standing in for an icon in markup
import { readFileSync } from "node:fs";
import type { LintFinding, LintRule } from "./addon.ts";

const STYLED = [".css", ".scss", ".html", ".jinja"];
const MARKUP = [".html", ".jinja"];
// The properties that paint text or an icon, so the colour on them reads on the block's background.
const TEXT = new Set(["color", "fill", "stroke", "caret-color", "-webkit-text-fill-color"]);
const vars = (value: string) => [...value.matchAll(/var\(\s*(--[\w-]+)/g)].map(([, name]) => name!);

// Each `{ … }` block of a stylesheet on its own, as its declarations: property, value and the text offset.
const declarations = function* (text: string) {
  for (const block of text.matchAll(/\{([^{}]*)\}/g)) {
    const found: { property: string; value: string; at: number }[] = [];
    let at = block.index + 1;
    for (const part of block[1]!.split(";")) {
      const match = part.match(/^\s*([\w-]+)\s*:\s*([\s\S]*?)\s*$/);
      if (match) found.push({ property: match[1]!.toLowerCase(), value: match[2]!, at: at + part.search(/\S|$/) });
      at += part.length + 1;
    }
    yield found;
  }
};

const usage = (variable: string, on: string[]): LintRule => ({
  name: "usage",
  extensions: STYLED,
  check: (text) => {
    const found: LintFinding[] = [];
    for (const block of declarations(text)) {
      // Its last background variable is what the text sits on.
      const background = block.filter(({ property }) => property === "background" || property === "background-color").flatMap(({ value }) => vars(value)).at(-1);
      if (!background || on.includes(background)) continue;
      for (const { property, value, at } of block) {
        if (TEXT.has(property) && vars(value).includes(variable)) found.push({ index: at, value: `${variable} sits on ${background}; its rule allows ${on.join(", ")}` });
      }
    }
    return found;
  },
});

const variables = (names: string[]): LintRule => {
  const known = new Set(names);
  const owned = new Set(names.map((name) => name.slice(2).split("-")[0]));
  return {
    name: "theme ref",
    extensions: STYLED,
    check: (text) => [...text.matchAll(/var\(\s*(--[\w-]+)/g)]
      .filter(([, name]) => !known.has(name!) && owned.has(name!.slice(2).split("-")[0]))
      .map((found) => ({ index: found.index, value: `${found[1]} is not one of the theme's variables` })),
  };
};

const emojiIcon: LintRule = {
  name: "icon",
  extensions: MARKUP,
  check: (text) => {
    const found: LintFinding[] = [];
    let index = 0;
    for (const line of text.split("\n")) {
      const emoji = line.replace(/<!--[\s\S]*?-->/g, "").match(/\p{Extended_Pictographic}/u)?.[0];
      if (emoji) found.push({ index, value: `${emoji} stands in for an icon; use the theme's icon set` });
      index += line.length + 1;
    }
    return found;
  },
};

const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((each) => typeof each === "string");
const KINDS = ["usage", "variables", "emoji-icon"];

/** The lint rules in a data rules file. It throws, naming the file, for one it cannot read or a record it does not know. */
export const loadRules = (file: string): LintRule[] => {
  const fail = (why: string): never => { throw new Error(`lint: ${file} ${why}`); };
  let data: any;
  try { data = JSON.parse(readFileSync(file, "utf8")); } catch (error) { return fail(`cannot be read as JSON (${(error as Error).message})`); }
  if (!Array.isArray(data?.rules)) fail('has no "rules" list');
  return data.rules.map((rule: any, at: number) => {
    const where = `rule ${at + 1}`;
    if (!KINDS.includes(rule?.kind)) fail(`has an unknown kind ${JSON.stringify(rule?.kind)} in ${where}; the known kinds are ${KINDS.join(", ")}`);
    if (rule.kind === "usage") {
      if (typeof rule.variable !== "string" || !rule.variable.startsWith("--") || !strings(rule.on)) fail(`${where} (usage) needs a variable such as "--color-text-default" and an "on" list of variables`);
      return usage(rule.variable, rule.on);
    }
    if (rule.kind === "variables") {
      if (!strings(rule.names) || !rule.names.length || rule.names.some((name: string) => !name.startsWith("--"))) fail(`${where} (variables) needs a "names" list of variables such as "--color-text-default"`);
      return variables(rule.names);
    }
    return emojiIcon;
  });
};
