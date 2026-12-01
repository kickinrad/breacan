// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The fonts output: for each face the theme names that Breacán ships, its `@font-face` rules in `<path>/fonts.css` and
// its font files in `<path>/files/`, so an app that loads the stylesheet beside the css output's draws in the theme's
// faces with nothing fetched from elsewhere. Studio loads its frames' faces through `withFaces`.
import { join } from "node:path";
import { defineAddon, defineOutput, type OutputFile, type Token } from "breacan";
import { FACES, facesOf } from "./faces.ts";

export { FACES, facesOf, withFaces } from "./faces.ts";

// CSS's generic families and the system faces, which every viewer has, so the theme names them as fallbacks.
const GENERIC = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "math", "emoji", "fangsong", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded", "-apple-system", "BlinkMacSystemFont"]);

/** Each face the theme's resolutions name: every family of the font roles, and the icon set. */
export const familiesOf = (tokens: Token[]): string[] => [...new Set(tokens
  .filter((token) => (token.type === "fontFamily" && token.path.startsWith("font.")) || token.path === "icon.set")
  .flatMap((token) => [token.value as string | string[]].flat()))];

const options = {
  path: { type: "string", description: "The folder fonts.css and its font files go in, from the project root.", default: "src/styles/fonts" },
} as const;

export default defineAddon({
  name: "@breacan/fonts",
  parts: [defineOutput({
    name: "fonts",
    options,
    write: ({ permutations, options: { path }, warn }): OutputFile[] => {
      const families = familiesOf(permutations.flatMap((each) => each.tokens));
      // The face a stack asks for first is the one the theme means; a fallback after it is the viewer's by design.
      const firsts = new Set(permutations.flatMap((each) => each.tokens.filter((token) => token.type === "fontFamily" && token.path.startsWith("font.")).map((token) => [token.value as string | string[]].flat()[0]!)));
      for (const family of firsts) if (!Object.hasOwn(FACES, family) && !GENERIC.has(family)) warn(`${family} is not a face @breacan/fonts ships (${Object.keys(FACES).join(", ")}), so the viewer's own loads`);
      const { css, files } = facesOf(families, "files");
      if (!files.length) return [];
      return [
        { path: join(path, "fonts.css"), content: `${css}\n` },
        ...files.map((file) => ({ path: join(path, file.path), content: file.content })),
      ];
    },
    snippet: ({ path }) => `@import "./${path}/fonts.css";`,
  })],
});
