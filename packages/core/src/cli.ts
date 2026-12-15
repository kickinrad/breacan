// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What the core's own commands share: reading a command's flags, describing them for `--help`, and asking a question
// that a flag or a default can answer instead.
import { parseArgs } from "node:util";

/** One flag a command takes. `value` names its argument in `--help`. */
export interface FlagSpec {
  type: "string" | "boolean";
  description: string;
  value?: string;
  multiple?: boolean;
}
type FlagValue<F extends FlagSpec> = F["type"] extends "boolean" ? boolean : F["multiple"] extends true ? string[] : string;
export type Flags<S extends Record<string, FlagSpec>> = { [K in keyof S]?: FlagValue<S[K]> };

/** A command line the command cannot take. The CLI prints its message with the command's first `--help` example. */
export class UsageError extends Error {}

/** Reads `args` against `spec`. An unknown flag fails, listing the known ones. */
export const readFlags = <S extends Record<string, FlagSpec>>(command: string, args: string[], spec: S) => {
  try {
    const { values, positionals } = parseArgs({
      args,
      allowPositionals: true,
      options: Object.fromEntries(Object.entries(spec).map(([name, { type, multiple }]) => [name, { type, ...(multiple && { multiple }) }])),
    });
    return { flags: values as Flags<S>, positionals };
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (code !== "ERR_PARSE_ARGS_UNKNOWN_OPTION") throw new UsageError(`${command}: ${message}`, { cause: error });
    const given = message.match(/'(-[^']*)'/)?.[1] ?? "";
    throw new UsageError(`${command}: unknown option "${given}"; ${Object.keys(spec).length ? `the known options are ${Object.keys(spec).map((name) => `--${name}`).join(", ")}` : "it takes no options"}`, { cause: error });
  }
};

/** `readFlags` for a command that takes flags alone: an argument fails too. */
export const readOnlyFlags = <S extends Record<string, FlagSpec>>(command: string, args: string[], spec: S) => {
  const { flags, positionals } = readFlags(command, args, spec);
  if (positionals.length) throw new UsageError(`${command}: takes no arguments, not "${positionals[0]}"`);
  return flags;
};

/** The flags as `--help` lists them, one per line. */
export const describeFlags = (spec: Record<string, FlagSpec>) => {
  const left = Object.entries(spec).map(([name, { value }]) => `  --${name}${value ? ` <${value}>` : ""}`);
  const width = Math.max(...left.map((each) => each.length)) + 2;
  return Object.values(spec).map(({ description }, at) => `${left[at].padEnd(width)}${description}`).join("\n");
};

/** Asks `question` and returns the answer, or `fallback` for an empty one. `yes`, or no terminal to ask on, takes the fallback. */
export const ask = (question: string, fallback: string, yes: boolean) => {
  if (yes || !process.stdin.isTTY) return fallback;
  return prompt(`${question}${fallback ? ` [${fallback}]` : ""}:`)?.trim() || fallback;
};
