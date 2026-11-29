// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Old kit inputs to the new core's project shape. A kit's design/theme.toml (palettes per mode, Material roles) becomes
// a theme.toml the new core reads: the palettes and the four neutral roles, each taken from the Material role it
// stands for, its modes and its own tokens. Roles the new core does not have yet (faces, derived, contrast) are dropped; each task
// that adds one extends this map, so the fixtures grow with the core. The two Tokyo fixtures were seeded from it and
// are edited by hand since; Boombox's inputs stay in its private repo, so its theme.toml is made from this each run.
import { readFileSync } from "node:fs";
import { join } from "node:path";

type Table = Record<string, unknown>;
const isTable = (value: unknown): value is Table => value !== null && typeof value === "object" && !Array.isArray(value);
const read = (file: string): Table => Bun.TOML.parse(readFileSync(file, "utf8")) as Table;

/** The neutral role, the Material role it takes its value from, and a palette name for a kit that derives that role. */
export const NEUTRAL_ROLES: [string, string, string?][] = [
  ["color.surface.default", "md.sys.color.surface"],
  ["color.text.default", "md.sys.color.on-surface"],
  ["color.accent.default", "md.sys.color.primary"],
  ["color.on-accent.default", "md.sys.color.on-primary", "primary-foreground"],
  // The kit's secondary colour reads as text and as the focus ring: its primary (Boombox's orange) is a fill, not a text colour by day.
  ["color.text.accent", "md.sys.color.secondary"],
  ["color.focus", "md.sys.color.secondary"],
];

// A mode's palette: `[palette.<mode>]`, or for the night mode a flat `[palette]` of colours. A kit that `extends` another file adds to it.
const paletteOf = (toml: Table, mode: string): Record<string, string> => {
  const palette = isTable(toml.palette) ? toml.palette : {};
  const own = isTable(palette[mode]) ? palette[mode] : mode === "night" ? palette : {};
  return Object.fromEntries(Object.entries(own as Table).filter((entry): entry is [string, string] => typeof entry[1] === "string"));
};

// The scheme the old kits' modes have: Tokyo's and Boombox's night is dark and their day is light.
const SCHEME: Record<string, "light" | "dark"> = { night: "dark", day: "light" };
const schemeOf = (mode: string) => SCHEME[mode] ?? (() => { throw new Error(`migrate-theme: the mode ${mode} has no scheme; add it to SCHEME`); })();

/** theme.toml's text for the kit at `kitDir`, which holds design/theme.toml. A kit with a `[media]` table keeps its
 * modes: `[modes]` names the default mode, `[modes.<mode>]` the others with their media query and scheme, and each
 * mode has its own palette (the default's is the plain `[palette]`). A role naming another mode's colour, `day.crust`, keeps it. */
export const migrateTheme = (kitDir: string): string => {
  const file = join(kitDir, "design/theme.toml");
  const toml = read(file);
  const parent = typeof toml.extends === "string" ? read(join(kitDir, "design", toml.extends)) : {};
  const media = { ...(isTable(parent.media) ? parent.media : {}), ...(isTable(toml.media) ? toml.media : {}) } as Record<string, string>;
  const named = toml.default ?? parent.default;
  if (Object.keys(media).length && typeof named !== "string") throw new Error(`${file}: a kit with [media] must name its default mode`);
  const first = String(named ?? "night");
  const others = Object.keys(media);
  const palettes = Object.fromEntries([first, ...others].map((mode) => [mode, { ...paletteOf(parent, mode), ...paletteOf(toml, mode) }]));
  const roles = { ...(isTable(parent.roles) ? parent.roles : {}), ...(isTable(toml.roles) ? toml.roles : {}) };
  const table = (name: string, colours: Record<string, string>) => [`[${name}]`, ...Object.entries(colours).map(([key, hex]) => `${key} = ${JSON.stringify(hex)}`), ""];
  const lines = [
    `name = ${JSON.stringify(toml.name)}`, "",
    ...(others.length ? [
      "[modes]", `default = ${JSON.stringify(first)}`, `scheme = ${JSON.stringify(schemeOf(first))}`, "",
      ...others.flatMap((mode) => [`[modes.${mode}]`, `media = ${JSON.stringify(media[mode])}`, `scheme = ${JSON.stringify(schemeOf(mode))}`, ""]),
    ] : []),
    ...table("palette", palettes[first]),
    ...others.flatMap((mode) => table(`modes.${mode}.palette`, palettes[mode])),
  ];
  // The kit's own tokens (its spacing, radii, measures, durations and easing); Material's `md.*` overrides are Material's to port.
  const kitTokens = Object.entries({ ...(isTable(parent.tokens) ? parent.tokens : {}), ...(isTable(toml.tokens) ? toml.tokens : {}) })
    .filter(([path]) => !path.startsWith("md."))
    .map(([path, value]) => {
      if (typeof value === "string" || typeof value === "number") return `${JSON.stringify(path)} = ${JSON.stringify(value)}`;
      if (isTable(value) && "value" in value) return `${JSON.stringify(path)} = { value = ${JSON.stringify(value.value)}${typeof value.type === "string" ? `, type = ${JSON.stringify(value.type)}` : ""} }`;
      throw new Error(`migrate-theme: the token ${path} is in no shape this reads`);
    });
  const picked = NEUTRAL_ROLES.flatMap(([role, from, fallback]) => {
    const value = typeof roles[from] === "string" ? (roles[from] as string) : fallback;
    const [mode, name] = value?.split(".") ?? [];
    const known = value !== undefined && (value in palettes[first] || (name !== undefined && name in (palettes[mode] ?? {})));
    return known ? [`${role} = ${JSON.stringify(value)}`] : [];
  });
  return `${[...lines, ...(picked.length ? ["[roles]", ...picked, ""] : []), ...(kitTokens.length ? ["[tokens]", ...kitTokens] : [])].join("\n").trimEnd()}\n`;
};
