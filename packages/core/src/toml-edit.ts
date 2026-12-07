// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Sets or removes one value in theme.toml's text in place, so a studio edit or a `breacan review` write changes that
// value's line and nothing else: every other line, comment and blank stays as written. `path` is the value's full key, such as
// `palette.sea`, `roles.color.accent.default` or `modes.night.palette.sea`. A key already set keeps its line, its
// spelling and its comment. A new key joins its table, in the spelling the table's keys already use, or a new table
// after the tables it sits beside. The result is parsed back, and an edit that does not land fails.
// Ported from the 0.x editor's toml-edit.
// Each line keeps its own ending, and a new line takes the file's: CRLF when the file has any, else LF.
// shortcut: no edit of a value in an inline table or across lines, until a theme.toml writes one that way.

type Value = string | number;

const literal = (value: Value) => (typeof value === "number" ? String(value) : JSON.stringify(value));
// A key as written (a.b, a."b.c", "x") to its parts.
const keyParts = (text: string) => [...text.trim().matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'|([A-Za-z0-9_-]+)/g)].map((m) => (m[1] !== undefined ? JSON.parse(`"${m[1]}"`) as string : m[2] ?? m[3]!));
// Where the scalar that starts `text` ends: a quoted string or a bare word.
const valueEnd = (text: string) => {
  const open = text[0];
  if (open === '"' || open === "'") {
    for (let i = 1; i < text.length; i++) {
      if (open === '"' && text[i] === "\\") { i++; continue; }
      if (text[i] === open) return i + 1;
    }
    return text.length;
  }
  return text.match(/^[^\s#,}\]]*/)![0].length;
};
// theme.toml reads a dotted key, quoted or not, as a path, as it reads tables, so keys compare joined.
const joined = (parts: string[]) => parts.join(".");
const within = (table: string, path: string) => path === table || path.startsWith(`${table}.`);
const isTable = (node: unknown): node is Record<string, unknown> => !!node && typeof node === "object" && !Array.isArray(node);
// The value at a joined path, through tables and dotted keys alike.
const lookup = (node: unknown, path: string): unknown => {
  if (path === "") return node;
  if (!isTable(node)) return undefined;
  for (const [key, child] of Object.entries(node)) if (within(key, path)) {
    const found = lookup(child, path === key ? "" : path.slice(key.length + 1));
    if (found !== undefined) return found;
  }
  return undefined;
};
const BARE = /^[A-Za-z0-9_-]+$/;
const HEADER = /^\s*\[([^[\]]+)\]\s*(#.*)?$/;
const PAIR = /^(\s*)((?:"(?:[^"\\]|\\.)*"|'[^']*'|[A-Za-z0-9_.-]+)(?:\s*\.\s*(?:"(?:[^"\\]|\\.)*"|'[^']*'|[A-Za-z0-9_-]+))*)(\s*=\s*)(.*)$/;

// The table a key of theme.toml belongs in: the path down to its `palette`, `roles` or `components` table, so
// `modes.night.roles.color.text.default` lives in [modes.night.roles]. Any other key lives in its parent.
const tableOf = (path: string) => {
  const parts = path.split(".");
  const at = parts.findIndex((part) => ["palette", "roles", "components"].includes(part));
  return at === -1 ? parts.slice(0, -1) : parts.slice(0, at + 1);
};

// Each line's table and, for a key = value line, its joined path.
const scan = (lines: string[]) => {
  let table: string[] = [];
  return lines.map((line) => {
    const header = line.match(HEADER);
    if (header) { table = keyParts(header[1]!); return { table, header: true }; }
    const pair = line.match(PAIR);
    return { table, header: false, pair, path: pair ? joined([...table, ...keyParts(pair[2]!)]) : undefined };
  });
};

const verify = (text: string, path: string, value: Value | undefined, name = "theme.toml") => {
  let parsed;
  try { parsed = Bun.TOML.parse(text); }
  catch (error) { throw new Error(`${name}: ${value === undefined ? "removing" : "setting"} ${path} would make it invalid TOML (${(error as Error).message})`, { cause: error }); }
  if (lookup(parsed, path) !== value) throw new Error(`${name}: ${value === undefined ? "removing" : "setting"} ${path} did not land`);
  return text;
};

// The file's lines without their endings, edited in place, and the text again with each line's own ending. A line
// added takes the file's ending: CRLF when the file has any, else LF.
const linesOf = (text: string) => {
  const raw = text.split("\n");
  const crlf = text.includes("\r\n");
  // cr[at]: line `at` ends in CRLF. The last line has no ending of its own.
  const cr = raw.map((line, at) => at < raw.length - 1 && line.endsWith("\r"));
  const lines = raw.map((line, at) => (cr[at] ? line.slice(0, -1) : line));
  return {
    lines,
    insert: (at: number, ...added: string[]) => { lines.splice(at, 0, ...added); cr.splice(at, 0, ...added.map(() => crlf)); },
    remove: (at: number) => { lines.splice(at, 1); cr.splice(at, 1); },
    // Ends the file with a table after one blank line, as a file that ends at its last table would be written.
    append: (...added: string[]) => {
      while (lines.length && !lines.at(-1)!.trim()) { lines.pop(); cr.pop(); }
      if (lines.length) cr[lines.length - 1] = crlf;
      for (const line of [...(lines.length ? [""] : []), ...added, ""]) { lines.push(line); cr.push(crlf); }
    },
    text: () => lines.map((line, at) => (at < lines.length - 1 && cr[at] ? `${line}\r` : line)).join("\n"),
  };
};

/** `text` with `path` set to `value`: the key's own line changed when it is set, else one line added. `name` is the
 * file's, for its errors: theme.toml, or the store an addon's approval names. */
// A system's table has two names, [system.<name>] and the older [platform.<name>]. A key under the older name goes where
// the file already keeps that table under system, so the build never reads one path from both.
const homeOf = (scanned: ReturnType<typeof scan>, given: string) => {
  const system = given.match(/^((?:modes\.[^.]+\.)?)platform\.([^.]+\.(?:roles|components))\.(.+)$/);
  return system && scanned.some((line) => line.path?.startsWith(`${system[1]}system.${system[2]}.`)) ? `${system[1]}system.${system[2]}.${system[3]}` : given;
};

export const setValue = (text: string, given: string, value: Value, name = "theme.toml"): string => {
  const file = linesOf(text);
  const { lines } = file;
  const scanned = scan(lines);
  const path = homeOf(scanned, given);
  const found = scanned.findIndex((line) => line.path === path);
  if (found !== -1) {
    const { pair } = scanned[found]!;
    const rest = pair![4]!;
    if (/^[[{]/.test(rest)) throw new Error(`${name}: ${path} is written as a list or inline table, which cannot be edited in place`);
    lines[found] = pair![1]! + pair![2]! + pair![3]! + literal(value) + rest.slice(valueEnd(rest));
    return verify(file.text(), path, value, name);
  }
  const table = tableOf(path);
  const key = path.split(".").slice(table.length);
  // The key's own table, when the file has it: the new line goes after its last key, spelt as its keys are.
  const home = scanned.map((line, at) => ({ ...line, at })).filter((line) => joined(line.table) === joined(table));
  const header = home.find((line) => line.header);
  if (header || (!table.length && scanned.length)) {
    const pairs = home.filter((line) => line.pair);
    const quoted = pairs.some((line) => /^["']/.test(line.pair![2]!) && keyParts(line.pair![2]!).length === 1 && keyParts(line.pair![2]!)[0]!.includes("."));
    const spelt = quoted && key.length > 1 ? JSON.stringify(key.join(".")) : key.map((part) => (BARE.test(part) ? part : JSON.stringify(part))).join(".");
    file.insert((pairs.at(-1)?.at ?? header?.at ?? -1) + 1, `${spelt} = ${literal(value)}`);
    return verify(file.text(), path, value, name);
  }
  // A new table: after the last table that shares its parent (so [modes.night.roles] follows [modes.night]), else at the end.
  const parent = joined(table.slice(0, -1));
  const kin = scanned.map((line, at) => ({ ...line, at })).filter((line) => parent && within(parent, joined(line.table)));
  const spelt = key.map((part) => (BARE.test(part) ? part : JSON.stringify(part))).join(".");
  const block = [`[${table.map((part) => (BARE.test(part) ? part : JSON.stringify(part))).join(".")}]`, `${spelt} = ${literal(value)}`];
  const end = kin.at(-1)?.at;
  if (end === undefined || !scanned.slice(end + 1).some((line) => line.header)) {
    file.append(...block);
    return verify(file.text(), path, value, name);
  }
  // Another table follows: back over the blank lines and comments that open it.
  let at = end;
  while (at > 0 && (!lines[at]!.trim() || lines[at]!.trim().startsWith("#"))) at--;
  file.insert(at + 1, "", ...block);
  return verify(file.text(), path, value, name);
};

/** `text` without `path`: the key's line removed, its table left in place. It fails when theme.toml does not set the key on a line of its own. */
export const removeValue = (text: string, given: string): string => {
  const file = linesOf(text);
  const scanned = scan(file.lines);
  const path = homeOf(scanned, given);
  const found = scanned.findIndex((line) => line.path === path);
  if (found === -1) throw new Error(`theme.toml does not set ${path} on a line of its own`);
  file.remove(found);
  return verify(file.text(), path, undefined);
};
