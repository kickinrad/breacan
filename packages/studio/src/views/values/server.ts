// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The All values page's server part. GET /api/tokens gives every token of each mode as a kind, a path, a value and one
// source, in the page's words; a text style gives one row per field, so each value has one source. The state gives
// each mode's palette and editable roles, and POST /api/edit writes one value into theme.toml, keeping every other
// line, and rebuilds. A build that fails puts theme.toml back as it was and reports why.
import { readFile } from "node:fs/promises";
import { ROLES, type Token, type TokenValues } from "breacan";
import { cssTypography, cssValue } from "breacan/css";
import type { Live } from "../../live.ts";
import { fromPage, json, type Studio, type View } from "../../respond.ts";
import { removeValue, setValue } from "breacan/toml-edit";
import { sourceWords } from "../theme/server.ts";

const NAME = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const LENGTH = /^-?\d*\.?\d+(px|rem)$/;
/** The roles studio edits: the ones theme.toml's [roles] takes, colours, lengths and numbers. */
export const EDITABLE = ROLES.filter((role) => ["color", "dimension", "number"].includes(role.type));

const isTable = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === "object" && !Array.isArray(value);
// TOML nests a dotted key into tables; a role is the path down to a value, as theme.ts reads it.
export const flatten = (table: unknown, at: string[] = []): Record<string, unknown> => Object.fromEntries(Object.entries(isTable(table) ? table : {}).flatMap(([key, value]) =>
  isTable(value) ? Object.entries(flatten(value, [...at, key])) : [[[...at, key].join("."), value]]));

/** The kinds the page filters by, in its order. */
const KINDS = ["Colour", "Type", "Shape", "Space", "Motion", "Elevation", "Icons"] as const;
const KIND_OF: Record<string, (typeof KINDS)[number]> = {
  color: "Colour", palette: "Colour", type: "Type", font: "Type", corner: "Shape", space: "Space", size: "Space", density: "Space",
  motion: "Motion", state: "Motion", elevation: "Elevation", icon: "Icons",
};
const FIELDS = { family: "fontFamily", size: "fontSize", weight: "fontWeight", "line-height": "lineHeight", tracking: "letterSpacing" } as const;

/** One edit from the page: a palette colour or a role, in a mode, set to a value or (null) removed. */
export interface Edit { mode: string; table: "palette" | "roles"; key: string; value: string | number | null }

/**
 * The table of theme.toml an edit in `mode` writes, such as `roles` or `modes.night.roles`. The theme states its own
 * modes when theme.toml or a kit it starts from has [modes]; otherwise its tables hold for every mode of the chain.
 */
export const tableFor = (live: Live, mode: string, table: Edit["table"]) => {
  const first = live.current().permutations[0]!.mode.name;
  return mode === first || !live.current().statesModes ? table : `modes.${mode}.${table}`;
};

export default ({ live }: Studio): View => {
  const { themeFile, file, serial, built, write } = live;

  // The rows come from the last good build's snapshot, values and sources together: a theme that stops building
  // keeps them, for a page that opens after it too.
  const tokens = () => {
    const at = live.current();
    if (at.unbuilt !== undefined) throw new Error(at.unbuilt);
    const sources = sourceWords(at.report, at.reportError);
    const modes = at.permutations.map(({ mode, tokens: all }) => {
      const map = new Map<string, Token>(all.map((token) => [token.path, token]));
      const source = sources.identify(mode.name);
      const row = (path: string, value: string) => ({ path, kind: KIND_OF[path.split(".")[0]!]!, value, source: source(path) });
      const paths = [...ROLES.map((role) => role.path), ...all.filter((token) => token.segments[0] === "palette" && token.type === "color").map((token) => token.path)];
      return {
        name: mode.name,
        tokens: paths.filter((path) => map.has(path)).flatMap((path) => {
          const token = map.get(path)!;
          if (token.type !== "typography") return [row(path, cssValue(token))];
          const fields = cssTypography(token.value as TokenValues["typography"]);
          return Object.entries(FIELDS).map(([field, key]) => row(`${path}.${field}`, String(fields[key])));
        }),
      };
    });
    return { kinds: KINDS, modes, stale: live.problem() !== undefined };
  };
  const tablePath = (edit: Edit) => tableFor(live, edit.mode, edit.table);

  // What the editor shows for each mode: the palette and each editable role as it resolves, and what theme.toml sets.
  const state = () => {
    const current = live.current();
    const tables = (path: string) => path.split(".").reduce<unknown>((node, key) => (isTable(node) ? node[key] : undefined), current.toml);
    return {
      editor: {
        ownModes: current.statesModes,
        roles: EDITABLE.map(({ path, type, job }) => ({ path, type, job })),
        modes: current.permutations.map(({ mode, tokens }) => {
          const value = new Map(tokens.map((token) => [token.path, cssValue(token)]));
          const own = (table: "palette" | "roles") => flatten(tables(tablePath({ mode: mode.name, table, key: "", value: null })));
          // Each palette colour's uses: the colour roles whose aliases lead to it.
          const byPath = new Map(tokens.map((token) => [token.path, token]));
          const uses: Record<string, string[]> = {};
          for (const role of ROLES.filter((each) => each.type === "color")) {
            let at = byPath.get(role.path);
            for (const seen = new Set<string>(); at?.alias && !seen.has(at.path); at = byPath.get(at.alias)) seen.add(at.path);
            if (at?.segments[0] === "palette") (uses[at.segments.slice(1).join(".")] ??= []).push(role.path);
          }
          return {
            name: mode.name,
            palette: Object.fromEntries(tokens.filter((token) => token.segments[0] === "palette" && token.type === "color").map((token) => [token.segments.slice(1).join("."), value.get(token.path)])),
            roles: Object.fromEntries(EDITABLE.map((role) => [role.path, value.get(role.path)])),
            set: { palette: own("palette"), roles: own("roles") },
            uses,
          };
        }),
      },
    };
  };

  const check = (edit: unknown): Edit => {
    const { permutations } = live.current();
    if (!isTable(edit)) throw new Error("an edit is { mode, table, key, value }");
    const { mode, table, key, value } = edit as Record<string, unknown>;
    if (!permutations.some((each) => each.mode.name === mode)) throw new Error(`mode ${JSON.stringify(mode)} is not one of this theme's (${permutations.map((each) => each.mode.name).join(", ")})`);
    if (table === "palette") {
      if (typeof key !== "string" || !NAME.test(key)) throw new Error(`a palette colour's name is letters, digits, "-" or "_", not ${JSON.stringify(key)}`);
      if (value !== null && (typeof value !== "string" || !HEX.test(value))) throw new Error(`palette.${key} must be a hex like #rrggbb, not ${JSON.stringify(value)}`);
    } else if (table === "roles") {
      const role = EDITABLE.find((each) => each.path === key);
      if (!role) throw new Error(`${JSON.stringify(key)} is not a role studio edits (a colour, length or number role)`);
      const fits = value === null
        || (role.type === "color" && typeof value === "string" && (HEX.test(value) || NAME.test(value)))
        || (role.type === "dimension" && typeof value === "string" && LENGTH.test(value))
        || (role.type === "number" && typeof value === "number" && Number.isFinite(value));
      if (!fits) throw new Error(`${key} takes ${role.type === "color" ? "a palette name or a hex" : role.type === "dimension" ? "a px or rem length" : "a number"}, not ${JSON.stringify(value)}`);
    } else throw new Error(`an edit's table is "palette" or "roles", not ${JSON.stringify(table)}`);
    return edit as unknown as Edit;
  };

  const apply = (edit: Edit) => serial(async () => {
    let before: string;
    try { before = await readFile(themeFile, "utf8"); }
    catch (error) { throw new Error(`not saved: ${file} cannot be read (${(error as Error).message})`, { cause: error }); }
    const path = `${tablePath(edit)}.${edit.key}`;
    const after = edit.value === null ? removeValue(before, path) : setValue(before, path, edit.value);
    await write(after);
    try { await built(); }
    catch (error) {
      // Put the file back only if it still holds studio's edit: a save by hand during the build stays, and the
      // watcher builds it in turn.
      const now = await readFile(themeFile, "utf8").catch(() => undefined);
      if (now !== after) throw new Error(`not saved: ${file} changed on disk during the build, so studio left it as it is: ${(error as Error).message}`, { cause: error });
      await write(before);
      throw new Error(`not saved, ${file} is as it was: ${(error as Error).message}`, { cause: error });
    }
    // The edit must reach the mode it was for: a value a later table sets (a mode's own over the theme's) would hide it.
    const reads = readsIn(edit);
    if (edit.value !== null && !same(reads, expected(edit))) {
      await write(before);
      await built();
      throw new Error(`not saved, ${file} is as it was: ${path} = ${JSON.stringify(edit.value)} left ${edit.key} in the mode ${edit.mode} at ${reads ?? "no value"}, so another table sets it there`);
    }
    return path;
  });
  // What an edited key resolves to in its mode now, and what the edit means it to be, both as CSS writes them.
  const resolved = (mode: string, path: string) => {
    const token = live.current().permutations.find((each) => each.mode.name === mode)?.tokens.find((each) => each.path === path);
    return token && cssValue(token);
  };
  const readsIn = (edit: Edit) => resolved(edit.mode, edit.table === "palette" ? `palette.${edit.key}` : edit.key);
  // Two values as the same value, however typed: `.5rem` is `0.5rem`, `04px` is `4px`, `#ABCDEF` is `#abcdef`.
  const same = (a: string | undefined, b: string | undefined) => {
    if (a === undefined || b === undefined) return a === b;
    const length = (value: string) => value.match(/^(-?\d*\.?\d+)(px|rem)$/);
    const [x, y] = [length(a), length(b)];
    if (x && y) return Number(x[1]) === Number(y[1]) && x[2] === y[2];
    if (HEX.test(a) && HEX.test(b)) return a.toLowerCase() === b.toLowerCase();
    const [m, n] = [Number(a), Number(b)];
    return a === b || (a.trim() !== "" && b.trim() !== "" && !Number.isNaN(m) && m === n);
  };
  const expected = (edit: Edit) => {
    const value = edit.value!;
    if (typeof value === "number") return String(value);
    if (HEX.test(value)) return value.toLowerCase();
    // A length role's value is itself; a colour role's names a palette colour (`10px` would read as a name too).
    if (EDITABLE.find((role) => role.path === edit.key)?.type === "dimension") return value;
    return edit.table === "roles" && NAME.test(value) ? resolved(edit.mode, `palette.${value}`) : value;
  };

  return {
    state,
    async route(request, url) {
      if (url.pathname === "/api/tokens") {
        try { return json(tokens()); }
        catch (error) {
          console.error(`studio: the tokens cannot be read: ${error instanceof Error ? error.message : error}`);
          return json({ error: live.current().unbuilt !== undefined ? "The theme has not built yet, so there are no values to show." : "The values cannot be read right now." });
        }
      }
      if (url.pathname !== "/api/edit" || request.method !== "POST") return undefined;
      if (!fromPage(request)) return json({ error: "Edits come from a page this server serves" }, 403);
      try { return json({ saved: await apply(check(await request.json())) }); }
      catch (error) { return json({ error: (error as Error).message }, 400); }
    },
  };
};
