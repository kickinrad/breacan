// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The faces Breacán serves, self-hosted from @fontsource packages (all OFL-1.1). Each face the theme names that this
// table knows gets `@font-face` rules under the family's own name, its font files beside them and its package's OFL
// notice. A face the table does not know is the viewer's own, such as `system-ui`, and loads nothing. Fontsource names
// a variable face "<family> Variable"; the rules here use the family's own name, so a font stack finds it.
// The core does not depend on the packages (they weigh megabytes). They resolve from the folder a caller names: the
// project for a build, studio's own install for its frames. A face whose package is not installed is reported, not written.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import type { OutputFile, Page, PageFile, Token } from "./addon.ts";

/** Each face served, by family, and the @fontsource package that holds it. Roboto loads from Roboto Flex, its variable
 * successor (https://fonts.google.com/specimen/Roboto+Flex). */
export const FACES: Record<string, string> = {
  "Google Sans Flex": "@fontsource-variable/google-sans-flex",
  "Roboto Flex": "@fontsource-variable/roboto-flex",
  Roboto: "@fontsource-variable/roboto-flex",
  Inter: "@fontsource-variable/inter",
  "Material Symbols Outlined": "@fontsource-variable/material-symbols-outlined",
};

// CSS's generic families and the system faces, which every viewer has, so the theme names them as fallbacks.
const GENERIC = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "math", "emoji", "fangsong", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded", "-apple-system", "BlinkMacSystemFont"]);

interface Loaded { pkg: string; license: string; css: string; files: { name: string; content: Uint8Array }[] }

// One package's faces, read once per process and folder: its default stylesheet (the weight axis), with each font
// file's url as `{dir}/<file>`, and the files it names by their own names. Undefined when `from` cannot resolve it.
const loaded = new Map<string, Loaded | undefined>();
const load = (family: string, from: string): Loaded | undefined => {
  const pkg = FACES[family]!;
  const key = `${from}\0${family}`;
  if (loaded.has(key)) return loaded.get(key);
  let root: string;
  try { root = dirname(createRequire(join(from, "package.json")).resolve(`${pkg}/package.json`)); }
  catch { loaded.set(key, undefined); return undefined; }
  const files: Loaded["files"] = [];
  const css = readFileSync(join(root, "index.css"), "utf8")
    .replace(/font-family: '[^']+';/g, `font-family: ${JSON.stringify(family)};`)
    .replace(/url\(\.\/files\/([^)]+)\)/g, (_, file: string) => {
      files.push({ name: file, content: readFileSync(join(root, "files", file)) });
      return `url({dir}/${file})`;
    });
  if (!files.length) throw new Error(`fonts: ${pkg}'s index.css names no font file`);
  // The OFL travels with the font: the package's LICENSE holds its copyright line and the licence text.
  const faces = { pkg, license: readFileSync(join(root, "LICENSE"), "utf8"), css, files };
  loaded.set(key, faces);
  return faces;
};

/**
 * The `@font-face` rules of the served faces among `families`, each url in `dir` from the stylesheet, their font
 * files, each at `dir/<file>`, and the licence of each package they come from, by package, as its LICENSE file holds
 * it. `from` is the folder the @fontsource packages resolve from; `missing` lists the packages it could not find, whose
 * faces are left out.
 */
export const facesOf = (families: string[], dir: string, from: string) => {
  const found = [...new Set(families)].filter((family) => Object.hasOwn(FACES, family)).map((family) => ({ family, faces: load(family, from) }));
  const faces = found.flatMap((each) => each.faces ?? []);
  const files = new Map(faces.flatMap((each) => each.files).map(({ name, content }): [string, PageFile] => [`${dir}/${name}`, { path: `${dir}/${name}`, content }]));
  return {
    css: faces.map((each) => each.css.replaceAll("{dir}", dir)).join("\n"),
    files: [...files.values()],
    licenses: new Map(faces.map((each): [string, string] => [each.pkg, each.license])),
    missing: [...new Set(found.filter((each) => !each.faces).map((each) => FACES[each.family]!))],
  };
};

/** Each face the theme's resolutions name: every family of the font roles, and the icon set. */
export const familiesOf = (tokens: Token[]): string[] => [...new Set(tokens
  .filter((token) => (token.type === "fontFamily" && token.path.startsWith("font.")) || token.path === "icon.set")
  .flatMap((token) => [token.value as string | string[]].flat()))];

/** The face each font role asks for first, when Breacán does not serve it: the one the theme means, so the viewer's
 * own loads. A fallback after it is the viewer's by design. */
export const unserved = (tokens: Token[]): string[] => [...new Set(tokens
  .filter((token) => token.type === "fontFamily" && token.path.startsWith("font."))
  .map((token) => [token.value as string | string[]].flat()[0]!))]
  .filter((family) => !Object.hasOwn(FACES, family) && !GENERIC.has(family));

/** The import line for a stylesheet in the folder `from`: fonts.css in `path`, relative to it. */
export const importLine = ({ path, from }: { path: string; from: string }) => {
  const at = relative(from, join(path, "fonts.css")).replaceAll("\\", "/");
  return `@import "${at.startsWith("../") ? at : `./${at}`}";`;
};

/**
 * What a build writes for the faces `tokens` name: `fonts.css` and the font files in `path`, and each package's OFL
 * notice in `path/licenses/`, which the stylesheet names. Nothing when no served face is named.
 */
export const fontFiles = (tokens: Token[], path: string, from: string, warn: (message: string) => void): OutputFile[] => {
  for (const family of unserved(tokens)) warn(`${family} is not a face Breacán serves (${Object.keys(FACES).join(", ")}), so the viewer's own loads`);
  const { css, files, licenses, missing } = facesOf(familiesOf(tokens), "files", from);
  for (const pkg of missing) warn(`${pkg} is not installed, so its faces are not written; add it to the project (bun add ${pkg})`);
  if (!files.length) return [];
  const notices = [...licenses].map(([pkg, text]) => ({ pkg, path: join(path, "licenses", `${pkg.split("/").pop()}.txt`), text }));
  const head = notices.map(({ pkg, path: at }) => `/* ${pkg.split("/").pop()}: SIL Open Font License 1.1, from ${pkg}; see ${relative(path, at)} */`).join("\n");
  return [
    { path: join(path, "fonts.css"), content: `${head}\n${css}\n` },
    ...files.map((file) => ({ path: join(path, file.path), content: file.content })),
    ...notices.map(({ path: at, text }) => ({ path: at, content: text })),
  ];
};

// A family as a stylesheet names it: quoted, or bare between the separators of a font stack.
const named = (styles: string, family: string) =>
  new RegExp(`(^|[\\s,:])(["']?)${family.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\2(?=\\s*[,;}!]|\\s*$)`, "m").test(styles);

/** The page with the faces its stylesheets name loaded: their `@font-face` rules at the end of its head, and their
 * font files beside its own, in `fonts/`. `from` is the folder the @fontsource packages resolve from. */
export const withFaces = <P extends Page>(page: P, from: string): P => {
  const styles = [...page.html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]).join("\n");
  const { css, files, missing } = facesOf(Object.keys(FACES).filter((family) => named(styles, family)), "fonts", from);
  if (missing.length) throw new Error(`fonts: ${missing.join(", ")} is not installed, and the page names its faces`);
  if (!files.length) return page;
  if (!page.html.includes("</head>")) throw new Error("fonts: the page has no head to load its faces in");
  const all = new Map([...files, ...(page.files ?? [])].map((file) => [file.path.replace(/^\.\//, ""), file]));
  return { ...page, html: page.html.replace("</head>", `<style>\n${css}</style>\n</head>`), files: [...all.values()] };
};
