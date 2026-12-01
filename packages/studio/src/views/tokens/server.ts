// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Tokens page's server part. GET /api/tokens gives every token of each mode as a kind, a path, a value and one
// source, in the page's words. A text style gives one row per field, so each value has one source.
import { ROLES, type Token, type TokenValues } from "breacan";
import { cssTypography, cssValue } from "breacan/css";
import { json, type Studio, type View } from "../../respond.ts";
import { attempt, sourceWords } from "../theme/server.ts";

/** The kinds the page filters by, in its order. */
const KINDS = ["Colour", "Type", "Shape", "Space", "Motion", "Elevation", "Icons"] as const;
const KIND_OF: Record<string, (typeof KINDS)[number]> = {
  color: "Colour", palette: "Colour", type: "Type", font: "Type", corner: "Shape", space: "Space", size: "Space", density: "Space",
  motion: "Motion", state: "Motion", elevation: "Elevation", icon: "Icons",
};
const FIELDS = { family: "fontFamily", size: "fontSize", weight: "fontWeight", "line-height": "lineHeight", tracking: "letterSpacing" } as const;

export default ({ context, live }: Studio): View => {
  const tokens = async () => {
    const { permutations, unbuilt } = live.current();
    if (unbuilt !== undefined) throw new Error(unbuilt);
    const sources = await sourceWords(context);
    const modes = permutations.map(({ mode, tokens: all }) => {
      const at = new Map<string, Token>(all.map((token) => [token.path, token]));
      const source = sources.of(mode.name);
      const row = (path: string, value: string) => ({ path, kind: KIND_OF[path.split(".")[0]!]!, value, source: source(path) });
      const paths = [...ROLES.map((role) => role.path), ...all.filter((token) => token.segments[0] === "palette" && token.type === "color").map((token) => token.path)];
      return {
        name: mode.name,
        tokens: paths.filter((path) => at.has(path)).flatMap((path) => {
          const token = at.get(path)!;
          if (token.type !== "typography") return [row(path, cssValue(token))];
          const fields = cssTypography(token.value as TokenValues["typography"]);
          return Object.entries(FIELDS).map(([field, key]) => row(`${path}.${field}`, String(fields[key])));
        }),
      };
    });
    return { kinds: KINDS, modes };
  };
  return {
    async route(_request, url) {
      return url.pathname === "/api/tokens" ? json(await attempt(tokens)) : undefined;
    },
  };
};
