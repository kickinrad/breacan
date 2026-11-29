// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What every base's coverage test holds it to, from the role data in roles.ts: a mapping row with a source and a
// citation or note for each core role, and each role's contrast pairs met in the resolved tokens.
import type { Mapping, Token } from "../src/addon.ts";
import { contrast } from "../src/color.mjs";
import { ROLES } from "../src/roles.ts";

/** Each core role the mapping lacks, or whose row gives no reason. */
export const mappingGaps = (mapping: Mapping | undefined): string[] => ROLES.flatMap(({ path }) => {
  const row = mapping?.[path];
  if (!row) return [`${path} has no mapping row`];
  return row.cite || row.note ? [] : [`${path}'s row has no cite or note`];
});

/** Each contrast pair the resolved tokens miss, one line each. */
export const contrastFailures = (tokens: Token[]): string[] => {
  const hex = new Map(tokens.flatMap((token) => token.type === "color" && token.value.hex ? [[token.path, token.value.hex] as const] : []));
  return ROLES.flatMap(({ path, contrast: pairs }) => (pairs?.on ?? []).flatMap((on) => {
    const [fg, bg] = [hex.get(path), hex.get(on)];
    if (!fg || !bg) return [`${path} on ${on}: no colour`];
    const ratio = contrast(fg, bg);
    return ratio >= pairs!.ratio ? [] : [`${path} (${fg}) on ${on} (${bg}) is ${ratio.toFixed(2)}:1, under ${pairs!.ratio}:1`];
  }));
};

/** A mapping's rows by source, over the core roles only. A published row the platform only names (`resolved: true`, such
 * as Apple's semantic colours) counts under `resolved`, not under `published`, which holds the numeric ones. */
export const countRows = (mapping: Mapping | undefined): Record<"published" | "resolved" | "derived" | "judged" | "kept", number> => {
  const counts = { published: 0, resolved: 0, derived: 0, judged: 0, kept: 0 };
  for (const { path } of ROLES) {
    const row = mapping?.[path];
    if (row) counts[row.resolved ? "resolved" : row.source]++;
  }
  return counts;
};
