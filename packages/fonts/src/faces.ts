// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The faces Breacán ships, self-hosted from @fontsource packages (all OFL-1.1). Each one this table knows gets
// `@font-face` rules under the family's own name, and its font files beside them. A face the table does not know is the
// viewer's own, such as `system-ui`, and loads nothing. Fontsource names a variable face "<family> Variable"; the rules
// here use the family's own name, so a font stack finds it.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page, PageFile } from "breacan";

/** Each face Breacán ships, by family, and the @fontsource package that holds it. Roboto loads from Roboto Flex, its
 * variable successor (https://fonts.google.com/specimen/Roboto+Flex). */
export const FACES: Record<string, string> = {
  "Google Sans Flex": "@fontsource-variable/google-sans-flex",
  "Roboto Flex": "@fontsource-variable/roboto-flex",
  Roboto: "@fontsource-variable/roboto-flex",
  Inter: "@fontsource-variable/inter",
  "Material Symbols Outlined": "@fontsource-variable/material-symbols-outlined",
};

// One family's faces, read once per process: its package's default stylesheet (the weight axis), with each font file's
// url as `{dir}/<file>`, and the files it names by their own names.
const loaded = new Map<string, { pkg: string; license: string; css: string; files: { name: string; content: Uint8Array }[] }>();
const load = (family: string) => {
  const hit = loaded.get(family);
  if (hit) return hit;
  const pkg = FACES[family]!;
  const root = dirname(fileURLToPath(import.meta.resolve(`${pkg}/package.json`)));
  const files: { name: string; content: Uint8Array }[] = [];
  const css = readFileSync(join(root, "index.css"), "utf8")
    .replace(/font-family: '[^']+';/g, `font-family: ${JSON.stringify(family)};`)
    .replace(/url\(\.\/files\/([^)]+)\)/g, (_, file: string) => {
      files.push({ name: file, content: readFileSync(join(root, "files", file)) });
      return `url({dir}/${file})`;
    });
  if (!files.length) throw new Error(`fonts: ${pkg}'s index.css names no font file`);
  // The OFL travels with the font: the package's LICENSE holds its copyright line and the licence text.
  const license = readFileSync(join(root, "LICENSE"), "utf8");
  const faces = { pkg, license, css, files };
  loaded.set(family, faces);
  return faces;
};

/**
 * The `@font-face` rules of the families given, each url in `dir` from the stylesheet, and their font files, each at
 * `dir/<file>`, and the licence of each package they come from, by package, as its LICENSE file holds it.
 */
export const facesOf = (families: string[], dir: string): { css: string; files: PageFile[]; licenses: Map<string, string> } => {
  const faces = [...new Set(families)].filter((family) => Object.hasOwn(FACES, family)).map(load);
  const files = new Map(faces.flatMap((each) => each.files).map(({ name, content }) => [`${dir}/${name}`, { path: `${dir}/${name}`, content }]));
  return { css: faces.map((each) => each.css.replaceAll("{dir}", dir)).join("\n"), files: [...files.values()], licenses: new Map(faces.map((each) => [each.pkg, each.license])) };
};

// A family as a stylesheet names it: quoted, or bare between the separators of a font stack.
const named = (styles: string, family: string) =>
  new RegExp(`(^|[\\s,:])(["']?)${family.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\2(?=\\s*[,;}!]|\\s*$)`, "m").test(styles);

/** The page with the faces its stylesheets name loaded: their `@font-face` rules at the end of its head, and their
 * font files beside its own, in `fonts/`. */
export const withFaces = <P extends Page>(page: P): P => {
  const styles = [...page.html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join("\n");
  const { css, files } = facesOf(Object.keys(FACES).filter((family) => named(styles, family)), "fonts");
  if (!files.length) return page;
  if (!page.html.includes("</head>")) throw new Error("fonts: the page has no head to load its faces in");
  const all = new Map([...files, ...(page.files ?? [])].map((file) => [file.path.replace(/^\.\//, ""), file]));
  return { ...page, html: page.html.replace("</head>", `<style>\n${css}</style>\n</head>`), files: [...all.values()] };
};
