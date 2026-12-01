// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Tokens page's server part. GET /api/tokens gives every token of each mode as a kind, a path, a value and one
// source, in the page's words. A text style gives one row per field, so each value has one source.
import { ROLES, type Token, type TokenValues } from "breacan";
import { cssTypography, cssValue } from "breacan/css";
import { json, type Studio, type View } from "../../respond.ts";
import { sourceWords } from "../theme/server.ts";

/** The kinds the page filters by, in its order. */
const KINDS = ["Colour", "Type", "Shape", "Space", "Motion", "Elevation", "Icons"] as const;
const KIND_OF: Record<string, (typeof KINDS)[number]> = {
  color: "Colour", palette: "Colour", type: "Type", font: "Type", corner: "Shape", space: "Space", size: "Space", density: "Space",
  motion: "Motion", state: "Motion", elevation: "Elevation", icon: "Icons",
};
const FIELDS = { family: "fontFamily", size: "fontSize", weight: "fontWeight", "line-height": "lineHeight", tracking: "letterSpacing" } as const;

export default ({ live }: Studio): View => {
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
  return {
    route(_request, url) {
      if (url.pathname !== "/api/tokens") return undefined;
      try { return json(tokens()); }
      catch (error) {
        console.error(`studio: the tokens cannot be read: ${error instanceof Error ? error.message : error}`);
        return json({ error: live.current().unbuilt !== undefined ? "The theme has not built yet, so there are no tokens to show." : "The tokens cannot be read right now." });
      }
    },
  };
};
