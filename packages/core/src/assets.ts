// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Brand assets: theme.toml's assets tables, a named slot to an image file. A path is read from the theme.toml that
// writes it and must stay where that file's kits may lie (theme.ts, projectScope), with no link on the way.
import { realpathSync, statSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import type { AssetEntry } from "./addon.ts";
import { leaves } from "./paths.mjs";

/** One slot as one theme.toml writes it: its path from the root, and the theme.toml that wrote it. */
export interface AssetSpec { path: string; alt?: string; tile?: boolean; from: string }
export type Assets = Record<string, AssetSpec>;

const FORMATS = /\.(svg|png|webp|jpe?g)$/i;
const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const FIELDS = ["path", "alt", "tile"];
const isTable = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);

// A table with a path is a slot's entry, as is one with `tile = true`, which lacks its path; any other is a group.
const isEntry = (value: Record<string, unknown>) => !Object.keys(value).length || (Object.hasOwn(value, "path") && !isTable(value.path)) || typeof value.tile === "boolean" || (typeof value.alt === "string" && !FORMATS.test(value.alt));

// The file `written` names, from the theme.toml `file`, as a path from the root: there, a regular image file, inside
// `scope`, and reached through no link.
const assetFile = (root: string, file: string, scope: string[], where: string, written: string, fail: (message: string) => never): string => {
  if (isAbsolute(written)) fail(`${where} names ${written} by an absolute path; name it from this file, such as "assets/logo.svg"`);
  if (!FORMATS.test(written)) fail(`${where} names ${written}, which is not an SVG, PNG, WebP or JPG file`);
  const from = dirname(resolve(root, file));
  const path = resolve(from, written);
  const at = relative(root, path).split("\\").join("/");
  let real: string;
  try { real = realpathSync(path); }
  catch (error) {
    return fail(`${where} names ${written}, which ${(error as NodeJS.ErrnoException).code === "ENOENT" ? "is not there" : `cannot be read (${(error as Error).message})`} (${at})`);
  }
  if (!scope.some((dir) => !leaves(relative(dir, real)))) fail(`${where} names ${written}, which lies outside ${scope.length > 1 ? "the project and its git repository" : "its project or package"} (${real})`);
  if (real !== resolve(realpathSync(from), written)) fail(`${where} names ${written}, which is reached through a link (${at} leads to ${real}); put the file itself there`);
  if (!statSync(real).isFile()) fail(`${where} names ${written}, which is not a regular file`);
  return at;
};

/**
 * One assets table of the theme.toml `file`, by slot: a path, or a table with `path`, `alt` and `tile`. A dotted slot
 * (`texture.grain`) is written as dotted keys or a table of its own. A mode's table (`mode`) replaces paths only.
 */
export const readAssets = (root: string, file: string, scope: string[], value: unknown, fail: (message: string) => never, mode?: string): Assets => {
  const whose = mode === undefined ? "the asset" : `the mode ${mode}'s asset`;
  if (value !== undefined && !isTable(value)) fail(`${mode === undefined ? "the assets setting" : `the mode ${mode}'s assets`} must be a table, such as logo = "assets/logo.svg"`);
  const assets: Assets = {};
  const walk = (node: Record<string, unknown>, at: string[]) => {
    for (const [name, each] of Object.entries(node)) {
      const key = [...at, name].join(".");
      const where = `${whose} ${key}`;
      if (!name.split(".").every((part) => SEGMENT.test(part) && !FIELDS.includes(part))) fail(`${where} is not a valid name (letters, digits, "-" or "_", and never path, alt or tile)`);
      if (isTable(each) && !isEntry(each)) { walk(each, [...at, name]); continue; }
      if (Object.hasOwn(assets, key)) fail(`${where} is given twice, as a quoted key and as dotted keys; keep one`);
      const entry = isTable(each) ? each : { path: each };
      for (const field of Object.keys(entry)) {
        if (!FIELDS.includes(field)) fail(`${where} has an unknown key "${field}" (expected ${FIELDS.join(", ")})`);
        if (mode !== undefined && field !== "path") fail(`${where} takes only a path, since a mode replaces the file; set ${field} on the asset itself`);
      }
      const { path, alt, tile } = entry;
      if (typeof path !== "string" || !path) fail(`${where} needs a path, such as "assets/logo.svg"`);
      if (alt !== undefined && (typeof alt !== "string" || !alt.trim())) fail(`${where} alt must be the text that stands for the image`);
      if (tile !== undefined && typeof tile !== "boolean") fail(`${where} tile must be true or false`);
      assets[key] = { path: assetFile(root, file, scope, where, path as string, fail), ...(alt !== undefined && { alt: alt as string }), ...(tile !== undefined && { tile: tile as boolean }), from: file };
    }
  };
  walk((value ?? {}) as Record<string, unknown>, []);
  return assets;
};

/** The theme's assets as an output gets them: each slot's default file, and the file each mode puts in its place. */
export const assetEntries = (assets: Assets = {}, modes: Record<string, { assets?: Assets }> = {}): AssetEntry[] =>
  Object.entries(assets).map(([key, { from: _from, ...entry }]) => {
    const swapped = Object.entries(modes).flatMap(([mode, tables]) => (tables.assets && Object.hasOwn(tables.assets, key) ? [[mode, tables.assets[key]!.path] as const] : []));
    return { key, ...entry, ...(swapped.length && { modes: Object.fromEntries(swapped) }) };
  });
