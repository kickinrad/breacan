// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// `breacan/css`'s mode blocks, for the sheets a design system writes beside the Web output's stylesheet: names that are no tokens,
// and a sheet that must win whole.
import { expect, test } from "bun:test";
import { modeStylesheet, stylesheet } from "../src/css.ts";
import type { Permutation } from "../src/addon.ts";

const day = { name: "day", scheme: "light" as const };
const night = { name: "night", scheme: "dark" as const, media: "(prefers-color-scheme: dark)" };
const of = (mode: Permutation["mode"], values: Record<string, string>) => ({ mode, declarations: new Map(Object.entries(values)) });

test("without color-scheme, only what differs is repeated, and modes that agree get :root alone", () => {
  const modes = [of(day, { "--a": "var(--x)", "--b": "1px" }), of(night, { "--a": "var(--x)", "--b": "2px" })];
  expect(modeStylesheet(modes, { colorScheme: false })).toBe(`:root {
  --a: var(--x);
  --b: 1px;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
    --b: 2px;
  }
}
[data-theme="day"] {
  --b: 1px;
}
[data-theme="night"] {
  --b: 2px;
}
`);
  expect(modeStylesheet([modes[0]!, of(night, { "--a": "var(--x)", "--b": "1px" })], { colorScheme: false })).toBe(":root {\n  --a: var(--x);\n  --b: 1px;\n}\n");
});

test("whole gives every mode block every property, through stylesheet too", () => {
  const token = (path: string, value: number) => ({ path, segments: path.split("."), type: "dimension" as const, value: { value, unit: "px" as const } });
  const modes = [day, night].map((mode, at) => ({ mode, tokens: [token("space.sm", 4), token("space.md", 8 + at)] })) as unknown as Permutation[];
  const pin = (css: string) => css.slice(css.indexOf('[data-theme="night"]'));
  expect(pin(stylesheet(modes))).not.toContain("--space-sm");
  expect(pin(stylesheet(modes, { whole: true }))).toBe('[data-theme="night"] {\n  color-scheme: dark;\n  --space-sm: 4px;\n  --space-md: 9px;\n}\n');
});

test("a second mode with no media query is refused by name", () => {
  expect(() => modeStylesheet([of(day, { "--a": "1" }), of({ name: "dusk", scheme: "dark" }, { "--a": "2" })])).toThrow("css: the mode dusk has no media query");
});

test("two token paths that give one custom property name stay apart, each in its place in every mode block", () => {
  // probe.one.two and probe.one-two both write --probe-one-two. Each keeps its own declaration, in token order, so the
  // later one wins in :root, and the night block still carries the one that differs. The expected text is what the
  // stylesheet gave before mode blocks were shared with modeStylesheet (origin/main at 428def8).
  const token = (path: string, value: number) => ({ path, segments: path.split("."), type: "dimension" as const, value: { value, unit: "px" as const } });
  const modes = [[day, 2], [night, 3]].map(([mode, px]) => ({ mode, tokens: [token("probe.one.two", px as number), token("probe.one-two", 1)] })) as unknown as Permutation[];
  expect(stylesheet(modes)).toBe(`:root {
  color-scheme: light;
  --probe-one-two: 2px;
  --probe-one-two: 1px;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
    color-scheme: dark;
    --probe-one-two: 3px;
  }
}
[data-theme="day"] {
  color-scheme: light;
  --probe-one-two: 2px;
}
[data-theme="night"] {
  color-scheme: dark;
  --probe-one-two: 3px;
}
`);
});
