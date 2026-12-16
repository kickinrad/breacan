// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The faces Breacán serves, self-hosted from @fontsource packages (all OFL-1.1). Each face the theme names that this
// table knows gets `@font-face` rules under the family's own name, its font files beside them and its package's OFL
// notice. A face the table does not know is the viewer's own, such as `system-ui`, and loads nothing. Fontsource names
// a variable face "<family> Variable"; the rules here use the family's own name, so a font stack finds it.
// The core does not depend on the packages (they weigh megabytes); they are its optional peers. They resolve from the
// folder a caller names (the project for a build, studio's own install for its frames), then from where the core is
// installed, which is where a peer dependency sits. A face whose package is not installed is reported, not written.
import { readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import type { OutputFile, Page, PageFile, Token } from "./addon.ts";

/** Each face served, by family, and the @fontsource package that holds it. Roboto loads from Roboto Flex, its variable
 * successor (https://fonts.google.com/specimen/Roboto+Flex). */
export const FACES: Record<string, string> = {
  "Google Sans Flex": "@fontsource-variable/google-sans-flex",
  "Roboto Flex": "@fontsource-variable/roboto-flex",
  Roboto: "@fontsource-variable/roboto-flex",
  Inter: "@fontsource-variable/inter",
  "Material Symbols Outlined": "@fontsource-variable/material-symbols-outlined",
  "Cascadia Code": "@fontsource-variable/cascadia-code",
  "PT Mono": "@fontsource/pt-mono",
};

// The stylesheet each face loads from its package, when not the package's default `index.css` (the weight axis alone).
// Material Symbols loads `fill.css`, its weight and FILL face, so `font-variation-settings: "FILL" 1` draws an icon
// filled (https://fontsource.org/fonts/material-symbols-outlined/install, https://developers.google.com/fonts/docs/material_symbols).
const SHEETS: Record<string, string> = { "Material Symbols Outlined": "fill.css" };

// The families a stylesheet resolves without a file: CSS's generic families and the system-font keywords.
const VIEWERS = /^(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-[a-z-]+|math|emoji|fangsong|-apple-system|blinkmacsystemfont)$/i;

interface Loaded { pkg: string; license: string; css: string; files: { name: string; content: Uint8Array }[] }

// The folder of `pkg` as node_modules holds it, looking up from `place` like node does. Not `require.resolve`, which
// Bun answers from a cache that remembers a miss. Only a package that is not there is a miss: any other failure to read
// the folder says which package and why.
const find = (pkg: string, place: string): string | undefined => {
  for (let dir = resolve(place); ; dir = dirname(dir)) {
    const at = join(dir, "node_modules", pkg);
    try { if (statSync(join(at, "package.json")).isFile()) return at; }
    catch (error) {
      if (!["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) throw new Error(`fonts: cannot read ${pkg} at ${at}: ${(error as Error).message}`, { cause: error });
    }
    if (dirname(dir) === dir) return undefined;
  }
};

// One package's faces, read once per process and folder: its stylesheet (`SHEETS`, else the weight axis), with each font
// file's url as `{dir}/<file>`, and the files it names by their own names. Undefined when `from` cannot resolve it.
const loaded = new Map<string, Loaded | undefined>();
const load = (family: string, from: string, also: string): Loaded | undefined => {
  const pkg = FACES[family]!;
  const key = `${from}\0${also}\0${family}`;
  if (loaded.has(key)) return loaded.get(key);
  const root = [from, also].map((place) => find(pkg, place)).find((found) => found !== undefined);
  // A missing package is not remembered, so one added later (`bun add`) is found by a studio that is already open.
  if (!root) return undefined;
  const files: Loaded["files"] = [];
  const sheet = SHEETS[family] ?? "index.css";
  const css = readFileSync(join(root, sheet), "utf8")
    .replace(/font-family: '[^']+';/g, `font-family: ${JSON.stringify(family)};`)
    .replace(/url\(\.\/files\/([^)]+)\)/g, (_, file: string) => {
      files.push({ name: file, content: readFileSync(join(root, "files", file)) });
      return `url({dir}/${file})`;
    });
  if (!files.length) throw new Error(`fonts: ${pkg}'s ${sheet} names no font file`);
  // The OFL travels with the font: the package's LICENSE holds its copyright line and the licence text.
  const faces = { pkg, license: readFileSync(join(root, "LICENSE"), "utf8"), css, files };
  loaded.set(key, faces);
  return faces;
};

/**
 * The `@font-face` rules of the served faces among `families`, each url in `dir` from the stylesheet, their font
 * files, each at `dir/<file>`, and the licence of each package they come from, by package, as its LICENSE file holds
 * it. `from` is the folder the @fontsource packages resolve from, then `also` (where the core is installed); `missing` lists the packages it could not find, whose
 * faces are left out.
 */
export const facesOf = (families: string[], dir: string, from: string, also = import.meta.dir) => {
  const found = [...new Set(families)].filter((family) => Object.hasOwn(FACES, family)).map((family) => ({ family, faces: load(family, from, also) }));
  const faces = found.flatMap((each) => each.faces ?? []);
  const files = new Map(faces.flatMap((each) => each.files).map(({ name, content }): [string, PageFile] => [`${dir}/${name}`, { path: `${dir}/${name}`, content }]));
  return {
    css: faces.map((each) => each.css.replaceAll("{dir}", dir)).join("\n"),
    files: [...files.values()],
    licenses: new Map(faces.map((each): [string, string] => [each.pkg, each.license])),
    missing: [...new Set(found.filter((each) => !each.faces).map((each) => FACES[each.family]!))],
  };
};

/** The face a font stack loads from the files the core serves: its first served face. The families behind it are
 * fallbacks the viewer has, so a stack such as `["Google Sans Flex", "Roboto", "sans-serif"]` serves Google Sans Flex
 * alone. Undefined when the stack names no served face. */
export const servedOf = (stack: string | string[]): string | undefined => [stack].flat().find((family) => Object.hasOwn(FACES, family));

/** Each face the theme's resolutions serve: the first served face of each font role's stack, and the icon set. */
export const familiesOf = (tokens: Token[]): string[] => [...new Set(tokens.flatMap((token) => {
  if (token.path === "icon.set") return [token.value as string | string[]].flat();
  if (token.type !== "fontFamily" || !token.path.startsWith("font.")) return [];
  const served = servedOf(token.value as string | string[]);
  return served ? [served] : [];
}))];

/**
 * What a build writes for the faces `tokens` name: `fonts.css` and the font files in `path`, and each package's OFL
 * notice in `path/licenses/`, which the stylesheet names. Nothing when no served face is named.
 */
export const fontFiles = (tokens: Token[], path: string, from: string, warn: (message: string) => void, also?: string): OutputFile[] => {
  const names = familiesOf(tokens);
  // The first family of each font role's stack is the face the kit means; the rest are fallbacks (Menlo, Consolas)
  // that the viewer has. An icon set such as Lucide is drawn by the kit, not served as a font.
  const roles = tokens.filter((token) => token.type === "fontFamily" && token.path.startsWith("font.")).map((token) => [token.value as string | string[]].flat()[0]!);
  const { css, files, licenses, missing } = facesOf(names, "files", from, also);
  for (const face of roles.filter((family) => !Object.hasOwn(FACES, family) && !VIEWERS.test(family))) warn(`${face} has no font package Breacán knows; it is not bundled`);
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
