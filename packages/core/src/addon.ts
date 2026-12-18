// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The addon contract: one shape for every addon, the core's built-ins included. An addon is a name and a list of
// parts, and each part is an input (a starting point read from outside), a base (role values a theme starts from), an output (files) or a command (a CLI verb).
// An addon's parts share one options block, keyed by the addon's name in the config and checked against the
// union of the parts' schemas. Write a part with defineBase, defineOutput or defineCommand to get its options typed.

import type { BlendSwitches, BlendChange } from "./blend.ts";

/** The contract version this core reads. defineAddon stamps it; an addon without one is read as this version. */
export const CONTRACT = 2;

/** Where an app runs. One is on when an installed output runs on it (`OutputPart.platforms`) or the config's `platforms` map names it. */
export const PLATFORMS = ["web", "ios", "android"] as const;
export type Platform = (typeof PLATFORMS)[number];

/** A DTCG 2025.10 token tree: groups of tokens, each token an object with `$value`. */
export type TokenTree = { [key: string]: unknown };

type OptionType = "string" | "number" | "boolean";
type TypeOf<T extends OptionType> = T extends "string" ? string : T extends "number" ? number : boolean;

/** One option a part takes. `default` fills it when the config leaves it unset; `required` refuses it unset. */
export interface OptionSpec {
  type: OptionType;
  description: string;
  default?: string | number | boolean;
  required?: boolean;
}
/** A part's options, by name. */
export type OptionsSchema = Record<string, OptionSpec>;
/** The options a part runs with, typed from its schema: set when the option has a default or is required. */
export type OptionsOf<S extends OptionsSchema> = {
  [K in keyof S]: S[K] extends { default: string | number | boolean } | { required: true } ? TypeOf<S[K]["type"]> : TypeOf<S[K]["type"]> | undefined;
};

/** DTCG 2025.10 values by type, as an output reads them: every alias replaced by its target's value. */
export interface TokenValues {
  color: { colorSpace: string; components: (number | "none")[]; alpha?: number; hex?: string };
  dimension: { value: number; unit: "px" | "rem" };
  duration: { value: number; unit: "ms" | "s" };
  number: number;
  string: string;
  fontFamily: string | string[];
  fontWeight: number | string;
  cubicBezier: [number, number, number, number];
  strokeStyle: string | Record<string, unknown>;
  border: Record<string, unknown>;
  transition: Record<string, unknown>;
  shadow: Record<string, unknown> | Record<string, unknown>[];
  gradient: Record<string, unknown>[];
  typography: Record<string, unknown>;
}
interface TokenShape {
  /** The dotted path, such as `color.surface.default`. */
  path: string;
  segments: string[];
  /** The path this token aliases, when it is an alias. */
  alias?: string;
  description?: string;
  /** The token's `$extensions`, as the theme or an input gave them. */
  extensions?: Record<string, unknown>;
  /**
   * Where the token's value came from: the theme (its tables, a mode's included), the base chain (the component
   * spec's defaults too), or an input. For an alias it is the origin of the token it resolves to, not of the alias: a
   * base's `color.text.accent` that follows `color.accent.default` is the theme's when the theme set the accent. A composite value (a typography
   * token) is the origin of the token itself, whatever its fields alias.
   */
  setBy: "theme" | "base" | "input";
  /** The name of the set that holds that value: `theme`, `theme.<mode>`, a base's, an input's, or `comp`. */
  set: string;
}
/** One resolved token. Narrow on `type` to get its `value`'s shape. */
export type Token = { [T in keyof TokenValues]: TokenShape & { type: T; value: TokenValues[T] } }[keyof TokenValues];

/**
 * Who supplied a resolved value, found by following each alias and palette name to the table that writes it: "theme"
 * is the project's own theme.toml or an input it runs, and "kit" a kit it starts from (`kit` is that kit's theme.toml,
 * from the project root). A value with no source is the foundation's.
 */
export type Source = { source: "theme" } | { source: "kit"; kit: string };

/** A kit a theme starts from: its theme.toml from the project root, and the `name` it gives itself. */
export interface Kit { file: string; name: string }

/** A theme's name, its foundation, "tartan" or the system base its chain holds such as "material", and the themes (kits) it brings in, nearest first. */
export interface ThemeLayers {
  /** The `name` in theme.toml; absent when theme.toml states none, even though the theme is then called `theme` in its headers. */
  name?: string;
  foundation: string;
  kits: Kit[];
}

/**
 * By mode, then by token path, the source of each token and component token of the theme's own family that the
 * foundation did not supply. A text style is split into its fields (`type.body.size`), so that each value has one source.
 */
export type Sources = Record<string, Record<string, Source>>;

/**
 * What `breacan check --json` prints: whether it passes, its problems, and the theme's layers. `theme` is there whenever
 * theme.toml reads, and `theme.sources` whenever the theme's tables compile.
 */
export interface CheckReport {
  ok: boolean;
  problems: Problem[];
  theme?: ThemeLayers & { sources?: Sources };
  /** Each platform that is on, with the system it follows and its blend. There whenever theme.toml reads. */
  platforms?: Partial<Record<Platform, PlatformState>>;
}

/** One resolution of the theme's resolver document: its input (the modifier contexts chosen), the mode it is, the
 * tokens, and the component tokens (`comp.*`) apart, for the renderers that draw the component spec. */
export interface Permutation {
  input: Record<string, string>;
  /** The mode this resolution is. A theme with one mode has one resolution, with an empty `input` and that mode. */
  mode: ThemeMode;
  /** The design system this resolution is for, when it is one of a system's family (`OutputContext.systems`). */
  platform?: string;
  tokens: Token[];
  components: Token[];
}

/** The resolutions of one design system: the theme's own modes, each resolved over the system's base. */
export interface SystemResolution {
  permutations: Permutation[];
  /**
   * The system base's own mapping table, as it returned it for the theme's default mode: for each core role the source of
   * the platform's value, the platform's token for it, a `resolved` row's note and the `symbols` by API. A row's `modes` holds
   * the other modes' values. Empty when the base returns none. A renderer or an output that writes a system's own code
   * (Apple's `Color.accentColor`) reads the symbols here.
   */
  mapping: Mapping;
  /**
   * The language alone: the system base's chain resolved in the theme's modes with none of the theme's tables, kits or
   * inputs. A platform's blend takes the system's values from here (`context.platforms`).
   */
  language: Permutation[];
}

/**
 * One entry of the `platforms` map in breacan.config.ts: its blend, how much of its system mixes over the theme (`"theme"`,
 * `"branded"`, `"tinted"`, the system's name, then any part that differs, docs/blend.md), `false` to switch the
 * platform off, or `{ follows, blend }` for a platform that follows a system other than its default.
 */
export type PlatformEntry = string | false | { follows: string; blend?: string };

/** A platform that is on, as the core reads it: the system it follows and its blend. */
export interface PlatformState {
  /** The design system it follows: "tartan", the built-in one, or a system base such as "material". */
  follows: string;
  /** Its blend as the config gives it, or "theme" when the config gives none. */
  blend: string;
}

/**
 * A platform in the snapshot's report: its state, and the output that draws it in studio, as `drawer()` names it, or
 * under `undrawn` why nothing can, in `drawer()`'s words.
 */
export type PlatformDrawn = PlatformState & ({ drawer: string } | { undrawn: string });

/** A platform as the core applied its blend (`OutputContext.platforms`). */
export interface PlatformBlend extends PlatformState {
  /** For each part, true when it takes the system's values (docs/blend.md). */
  parts: BlendSwitches;
  /** The family of the system it follows with the blend applied, held to the theme's contrast rules in every mode. */
  permutations: Permutation[];
  /** Each value the blend took from the system where the family's differs, by mode. */
  changes: BlendChange[];
}

/** A file a page needs beside it, such as an icon font or an image: its path is from the page's own folder, never the project root. */
export interface PageFile {
  path: string;
  content: string | Uint8Array;
}

/**
 * Where one part of a component is drawn in a page: `selector`, a CSS selector of the element, for `matches()`, and,
 * when the part is a pseudo-element of that element (`::placeholder`, `::after`, a slider's thumb, a progress bar's
 * value, `::picker(select)`), `pseudo`, for `getComputedStyle(element, pseudo)`. A click on such a part lands on the element.
 */
export interface AnatomySelector {
  selector: string;
  pseudo?: string;
}
/**
 * A renderer's anatomy table: for each component of the spec, by name, each of its parts (the spec's anatomy, not an
 * addon's parts), by name, with its selectors in the page. A part has more than one selector when it is drawn more
 * than one way, such as a slider's thumb, which each browser engine draws as its own pseudo-element.
 */
export type AnatomyTable = Record<string, Record<string, AnatomySelector[]>>;

/** What every page an output draws holds: the HTML, and any files it needs beside it, which the page names by their path. */
export interface Page {
  html: string;
  files?: PageFile[];
}

/** A page a renderer draws: a page and its anatomy table. */
export interface RenderedPage extends Page {
  anatomy: AnatomyTable;
}

/** An output's panel: its `title` in studio's navigator, known without running it, and `page`, which draws it. */
export interface Panel<O> {
  title: string;
  page(context: PanelContext<O>): Page | Promise<Page>;
}

/**
 * A panel or screen a project's own addon lists on the addon itself, with no output to carry it (`Addon.panels`,
 * `Addon.screens`): `name` keys it in `panel(name)` and `screen(name)`, unique among the project's panels, or screens,
 * an output's included, whose entries take the output's name.
 */
export interface OwnPanel extends Panel<Record<string, unknown>> {
  name: string;
}

/**
 * The sizes a screen may name for its `viewport`, each a width and height in CSS px: a phone's, a tablet's, a desktop
 * browser's and a 16:9 television's. Studio draws a screen at its size, and its Preview's Size choice offers the first three.
 */
export const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  desktop: { width: 1280, height: 800 },
  tv: { width: 1280, height: 720 },
} as const;
/** The size a screen is drawn at: one of `VIEWPORTS` by name, or a width and height in CSS px, each a positive number. */
export type Viewport = keyof typeof VIEWPORTS | { width: number; height: number };

/**
 * What a screen draws: a page, and, when the page marks components as a renderer's does, their anatomy table, so a
 * click on a part in studio opens it. The table follows a renderer's rules for each component it names (a spec
 * component, each part a spec part, each with at least one selector), and the page marks an instance of each one it
 * names with `data-component`, `data-variant` and `data-state`; it need not name every component.
 */
export interface ScreenPage extends Page {
  anatomy?: AnatomyTable;
}

/** An output's screen: a panel, with the size it is drawn at, and a page that may carry an anatomy table. */
export interface Screen<O> {
  title: string;
  /** The size studio draws it at; with none, Preview draws it at the size its Size choice picks, as it draws Web. */
  viewport?: Viewport;
  page(context: PanelContext<O>): ScreenPage | Promise<ScreenPage>;
}
/** A screen a project's own addon lists on the addon itself, keyed by `name` as an own panel is. */
export interface OwnScreen extends Screen<Record<string, unknown>> {
  name: string;
}

/**
 * A panel or screen as `panels()` and `screens()` list it: its output's name, or its own on an own addon's list, and its
 * title, `own` when a project's own addon supplies it, and, for a screen that names one, its `viewport`.
 */
export interface PanelEntry {
  name: string;
  title: string;
  addon?: string;
  own?: true;
  viewport?: Viewport;
}

/** A file an output writes, its path from the project root: text, or bytes such as a font. Only text gets the generated header. */
export interface OutputFile {
  path: string;
  content: string | Uint8Array;
}

/**
 * A base's mapping table: a row per core role, by role path, saying where the base's value comes from, and rows for
 * the base's own platform roles if it lists them. In the fill order a role takes the platform's own value
 * (`published`), else one computed from published values (`derived`), else one we chose (`judged`), else it keeps
 * the value of the base below (`kept`).
 */
export type Mapping = Record<string, MappingRow>;
export interface MappingRow {
  source: "published" | "derived" | "judged" | "kept";
  /** The platform's own token for the role, such as `md.sys.color.surface`. Two rows never share one. */
  token?: string;
  /** The value the base gives the role, as DTCG writes it, when the table holds it. */
  value?: unknown;
  /** The value by mode name, when it differs between modes. */
  modes?: Record<string, unknown>;
  /** Where the value comes from: a token path or a URL. */
  cite?: string;
  /** Why: the derivation, the judgment, or why the platform has no value. */
  note?: string;
  /** The platform API's symbol for the role, by API, such as `{ swiftui: "Color(.systemBackground)" }`. */
  symbols?: Record<string, string>;
  /**
   * The platform names the value but does not publish it numerically: Apple's semantic colours (`systemBackground`)
   * are resolved by the OS at runtime. A `published` row only, with its `note` saying what the value stands for. The
   * row's `value` is then our reading of the colour, which a renderer may use and an output should not freeze; an
   * output reads the row, with its `symbols`, in `context.systems[name].mapping`. Apple's
   * colours are the example: its Human Interface Guidelines name them and say the system adapts them to appearance
   * and accessibility settings (https://developer.apple.com/design/human-interface-guidelines/color).
   */
  resolved?: true;
}

/** What every part may do besides return its result: read a project file, and tell the person running the build. */
export interface Talk {
  /** Reads a file from the project root and records it as a build input, so `breacan check` holds it. */
  read(path: string): Promise<string>;
  /** Prints a line to stdout, prefixed with the part's name. */
  log(message: string): void;
  /** Prints a line to stderr, prefixed with `warning:` and the part's name. The build goes on. */
  warn(message: string): void;
}

export interface InputContext<O> extends Talk {
  options: O;
}
export interface InputResult {
  /** Named raw colours, as #rrggbb. They join the theme's `[palette]` beneath its own, so a role can name them. */
  palette?: Record<string, string>;
  /** Primitives of the input's own, a token tree. They join the resolution as a set named after the part. */
  tokens?: TokenTree;
}

/** What a mode looks like: the colour scheme a platform reads it as. */
export type Scheme = "light" | "dark";

/** One mode of a theme, as an output reads it. */
/**
 * A theme.toml `[contrast.exceptions.<name>]`: the role pair fg on bg may read as low as `min`, below the floor its
 * role's `contrast` gives, for the reason `why`. The build lists each one, with the lowest ratio the pair reads.
 */
export interface ContrastException {
  name: string;
  fg: string;
  bg: string;
  min: number;
  why: string;
}

/** A theme.toml `[[contrast.pairs]]` entry: a pair of colour tokens the kit requires to read at `min`, checked as the roles' pairs are. */
export interface ContrastPair {
  fg: string;
  bg: string;
  min: number;
  why?: string;
}

export interface ThemeMode {
  name: string;
  scheme: Scheme;
  /** The media query that selects the mode. theme.toml states one for every mode but the default, which has none. */
  media?: string;
}

export interface BaseContext<O> extends Talk {
  options: O;
  /** The scheme of the mode being built. A base reads this, never the mode's name. */
  scheme: Scheme;
}
export interface BaseResult {
  tokens: TokenTree;
  /** The source of each role value, by role path. */
  mapping?: Mapping;
}

/** A brand asset the theme declares: a named slot and its image file. */
export interface AssetEntry {
  /** The slot, such as `logo` or `texture.grain`. */
  key: string;
  /** The file's path from the root. */
  path: string;
  /** The text that stands for the image. */
  alt?: string;
  /** Whether the image repeats to fill a surface. */
  tile?: boolean;
  /** The file each mode puts in its place, by mode name. */
  modes?: Record<string, string>;
}
export interface OutputContext<O> extends Talk {
  /**
   * The theme: its name, the version `paths.version` names (when set), its modes (the default first), the exceptions its
   * `[contrast]` makes to the role pairs' floors and the pairs it requires, its foundation with that base's `guidance`,
   * the kits it starts from, nearest first, and the same kits as `layers`, in the order their tables lie, each over the
   * ones before. `breacan/guidance` resolves `foundation` and `layers` into the chain.
   */
  theme: { name: string; version?: string; modes: ThemeMode[]; contrast: ContrastException[]; pairs: ContrastPair[]; foundation: { name: string; guidance?: string }; kits: Kit[]; layers: Kit[]; assets: AssetEntry[] };
  /**
   * The resolutions of each design system the theme declares with a `[system.<name>]` table, a platform follows, or an
   * output needs (its `system`), by the system's name (`apple`, `material`): the theme's own modes, each resolved with
   * that system's base under the theme's chain, so it holds the system's own tokens and its own tables' values. Empty
   * when there is none. `permutations` is the theme's own, without a system.
   */
  systems: Record<string, SystemResolution>;
  /** Each platform the output runs on (`OutputPart.platforms`) that is on, with its blend applied once for the build. */
  platforms: Partial<Record<Platform, PlatformBlend>>;
  /** Every resolution of the theme, one per mode, each with `input.mode` when the theme has more than one; an output writes each one it supports. */
  permutations: Permutation[];
  options: O;
  /**
   * The files another output of the project writes, as it wrote them: before the generated header, and before the
   * build checks their paths. It fails for an output the project lacks, one whose platforms are all switched off
   * included, and for two outputs that ask for each other. With `ifPresent`, an output the project lacks gives no files instead.
   */
  output(name: string, when?: { ifPresent?: boolean }): Promise<OutputFile[]>;
  /**
   * What the design system `platform` follows adds to it (`SystemLayer`), such as Material's component stylesheet and
   * md-sys.css for Web. It fails for a platform that is off, and a hook's call fails for a hook that throws or returns
   * the wrong shape, naming the base, and for a file path that is absolute or leaves the output's folder.
   */
  layer(platform: Platform): SystemLayer;
}

/**
 * What a renderer gets: the output's own context, and the `platform` it draws, one its output's `draws` names, with that
 * platform's blend applied in `platforms`, so a renderer standing in for another platform draws that platform's values.
 * A renderer whose output names no `draws` draws no platform, and `platform` is absent.
 */
export interface RenderContext<O> extends OutputContext<O> {
  platform?: Platform;
}

/**
 * What a design system's renderer and layer hooks get (`BasePart.render`, `webLayer`, `webFiles`, `dtcgFiles`): an output's
 * context with the system's own addon's options, and `platform`, the platform it draws or the output asking writes for,
 * with that platform's blend applied in `platforms`. `systems` holds the system's own resolution whenever the system
 * has a renderer or a platform follows it. A hook's `output()` fails: an output asks for the hook, so it cannot wait on one.
 */
export interface SystemContext<O> extends OutputContext<O> {
  platform: Platform;
  /**
   * The design system whose family the hook draws, its resolution in `systems`: the system `platform` follows when this
   * base is in that system's chain, so a system that extends this one inherits its hooks on its own family, else this
   * base's own system.
   */
  system: string;
}

/**
 * What the design system a platform follows adds to an output's files there (`OutputContext.layer`). `system` is the
 * system's name. Each call runs the hook of the nearest base in the system's chain that has it, from the system itself
 * down to `tartan`, and Tartan's after a chain that does not hold it: `webLayer` is the stylesheet that draws the component spec (Tartan's when the system has none of its
 * own), and `webFiles` and `dtcgFiles` are the extra files a Web or DTCG output writes, each path from that output's own
 * folder, empty when no base in the chain has the hook.
 */
export interface SystemLayer {
  system: string;
  webLayer(): Promise<string>;
  webFiles(): Promise<OutputFile[]>;
  dtcgFiles(): Promise<OutputFile[]>;
}

/** What a panel gets: the output's own context, the `mode` it draws, and `readBytes` for binary files. */
export interface PanelContext<O> extends OutputContext<O> {
  mode: ThemeMode;
  /** Reads a file from the project root as bytes and records it as a read, so studio redraws the page when it changes. */
  readBytes(path: string): Promise<Uint8Array>;
}

/**
 * An output as `outputs()` lists it: its `name`, its `addon`, the `system` it needs, the `platforms` it runs on, its own `options` (the keys of its schema,
 * not the rest of its addon's block) and, from the receipt of the last build, the `files` it wrote. `error` says why
 * the list cannot be trusted. With no `files`, the receipt cannot speak for the output: it is missing, from an older
 * engine, or does not list the output. With `files`, an input or one of the output's files differs from the receipt
 * now, or the receipt is marked `building`: a build is running, or the last one stopped partway.
 */
export interface OutputSummary {
  name: string;
  /** The addon that provides it, whose name keys its options in the config. */
  addon: string;
  system?: string;
  platforms?: Platform[];
  options: Record<string, unknown>;
  files?: string[];
  error?: string;
}

/**
 * theme.toml as the build reads it: its path from the root, the kits it starts from (nearest first), its base chain
 * as resolved (nearest first, so `["material", "tartan"]` for a theme on Material), each system's chain by
 * system, nearest first too (`systemBases.apple` is `["apple", "tartan"]` for a theme on Material), and
 * whether it (or a kit) states its modes in [modes], and its [contrast.exceptions] as the kits and theme.toml merge
 * them: each kit's from the farthest, then theme.toml's own, a later one replacing one of its name and `drop = true`
 * removing it. A pending exception, with no `why`, is listed too.
 */
export type ThemeRead = ThemeLayers & { file: string; layers: Kit[]; bases: string[]; systemBases: Record<string, string[]>; statesModes: boolean; exceptions: { name: string; fg: string; bg: string; min: number }[]; assets: AssetEntry[] };

/** A part of a snapshot that cannot be had: the reason, as the error that stopped it says it. */
export interface Unread { error: string }

/** What `CommandContext.snapshot()` gives: one read of theme.toml and its kits, and each part of the project shown from it. */
export interface Snapshot {
  /** theme.toml's path from the root, as the config sets it. */
  file: string;
  /** theme.toml's text, as this read took it; `Unread` when it cannot be read. The theme and its kits come from the same bytes. */
  text: string | Unread;
  /** The tables theme.toml's text parses to, under `tables`; `Unread`, with the parser's reason, when it is not valid TOML or cannot be read. */
  parsed: { tables: Record<string, unknown> } | Unread;
  /** As `theme()` gives it; `Unread` when theme.toml or a kit cannot be read. */
  theme: ThemeRead | Unread;
  /**
   * The theme resolved: each mode's permutation; each system's resolution, by the system's name, for each system the
   * build resolves, as an output gets them in `OutputContext.systems` less the mapping table; and the mapping table of
   * every base in any chain the build loads, the theme's own and each system's (a system base's parents too), by base
   * name, for the default mode. A base that returns none has no entry. Walk `bases` or `systemBases` from `theme` to
   * find the table that gives a role its source. `Unread` when the theme does not hold.
   */
  resolved: { permutations: Permutation[]; systems: Record<string, Pick<SystemResolution, "permutations" | "language">>; mappings: Record<string, Mapping> } | Unread;
  /** As `problems()` gives them. */
  problems: Problem[];
  /**
   * As `report()` gives it, with each platform's drawer beside its state, from the same read; `Unread` when its layers
   * or sources fail and the check does not say why.
   */
  report: (Omit<CheckReport, "platforms"> & { platforms?: Partial<Record<Platform, PlatformDrawn>> }) | Unread;
}

export interface CommandContext<O> {
  /** The project root; the command runs with it as the cwd. */
  root: string;
  /** The arguments after the verb. */
  args: string[];
  options: O;
  /**
   * Reads breacan.config.ts again, so the calls after it use the config as it stands now: a process holds the one it
   * started with. It fails with the config's own error and leaves the context as it was. `context.options` and the parts
   * a command already holds stay as started.
   *
   * shortcut: files breacan.config.ts imports are read once; restart studio after editing them. Upgrade when Bun can evict a module.
   * shortcut: context.options and parts a command holds stay as started after reload(); upgrade when a command needs them fresh.
   */
  reload(options?: { addons?: string[] }): Promise<void>;
  build(): Promise<OutputFile[]>;
  check(): Promise<void>;
  /**
   * Every problem `check` finds, as data: empty when it passes. It runs `check` itself, so the two never disagree, and
   * prints nothing. It waits for a `build()` of this context in progress, and reads the tree afresh on each call.
   */
  problems(): Promise<Problem[]>;
  tokens(): Promise<Permutation[]>;
  /** theme.toml as the build reads it (`ThemeRead`). It reads theme.toml and the project's parts and runs no base. */
  theme(): Promise<ThemeRead>;
  /**
   * What `breacan check --json` prints: `problems()`, and the theme's layers and sources from the same run of the
   * inputs. The sources come from the compiled theme with no check run, so a theme that fails a contrast pair keeps
   * them. It prints nothing, and waits for a `build()` of this context in progress.
   */
  report(): Promise<CheckReport>;
  /**
   * The resolutions of each design system the build resolves, by the system's name, as an output gets them in
   * `OutputContext.systems`, less the mapping table, which `mappings()` holds under the base's name. It fails for a
   * theme that does not hold, and resolves it again on each call.
   */
  systems(): Promise<Record<string, Pick<SystemResolution, "permutations" | "language">>>;
  /** Each platform that is on, with the system it follows and its blend. It reads theme.toml and runs no base. */
  platforms(): Promise<Partial<Record<Platform, PlatformState>>>;
  /**
   * The renderer that draws `platform` in studio, as `drawerOf` picks it: the nearest base in the chain of the system
   * the platform follows whose renderer draws it, down to `tartan`, whose renderer draws every platform.
   */
  drawer(platform: Platform): Promise<string>;
  /**
   * The mapping table of every base in any chain the build loads, the theme's own and each system's (a system
   * base's parents too), by base name, for the default mode. A base that returns none has no entry. Walk `bases` or
   * `systemBases` from `theme()` to find the table that gives a role its source. It fails for a theme that does
   * not hold, and resolves it again on each call.
   */
  mappings(): Promise<Record<string, Mapping>>;
  /**
   * One read of theme.toml and its kits, and everything a command shows from it: theme.toml's text and tables, the
   * theme as `theme()` gives it, its resolutions, `problems()` and `report()`. Each part comes from the same bytes, so a
   * value never pairs with a source or a problem of another edit; the check hashes those bytes too, and reads neither
   * file again. A part that cannot be had holds why instead. The inputs and bases tell their lines once, as a build's
   * do. It waits for a `build()` of this context in progress.
   */
  snapshot(): Promise<Snapshot>;
  /**
   * Each output part, in order, with its `system`, its `platforms`, its own `options` and the files the last build's receipt says it
   * wrote, as paths from the root. It reads the receipt and the tree and runs no output, and it runs on the same queue
   * as `build()`. An output the receipt cannot speak for has an `error` and no `files`. One whose inputs or files differ
   * now has its `files` and an `error`, and so does every output while the receipt is marked `building`, which a build
   * does before it writes and clears when it finishes. A build that stops partway leaves the mark. A path in the receipt that leaves the project (by name or by a link) or is not a regular file is never a file: the output's `error` names it.
   */
  outputs(): Promise<OutputSummary[]>;
  parts<K extends Part["kind"]>(kind: K): readonly Extract<Part, { kind: K }>[];
  /**
   * The names of the renderers: each design system's base that has one, `tartan` first, then each output part that
   * runs and has one. No two share a name.
   */
  renderers(): string[];
  /** Every lint rule of the project: each part's, in addon order, and a project's own addon's. */
  rules(): LintRule[];
  /** The actions of every part, in addon order. It runs none. */
  actions(): ActionEntry[];
  /**
   * Runs the action `name` once `confirm` says yes to its summary, and returns whether it ran, with the text the action
   * returned. It fails for an
   * unknown action, naming the ones there are, and for one that throws, naming it.
   */
  act(name: string, confirm: (summary: string) => boolean | Promise<boolean>): Promise<ActionRun>;
  /**
   * The page the renderer `name` draws, a system's base's or an output's, from the project as `build` would give it:
   * its real options and `output()`. It draws `platform`, which must be on and named in the renderer's `draws`; with
   * none, the first platform it draws that is on. Given a platform, it draws an installed output whose own platforms
   * are all off, as `drawer()` may name one. It fails for a name with no renderer, naming the ones that have, and for a
   * system's renderer that draws no platform that is on.
   */
  render(name: string, platform?: Platform): Promise<RenderedPage>;
  /** The output parts that have a panel, then each panel an own addon lists itself, each with its title. It runs no panel. A panel with no `title` or `page` fails when the project loads, naming it. */
  panels(): PanelEntry[];
  /** The output parts that have a screen, then each screen an own addon lists itself, each with its title and the viewport it names. It runs no screen. */
  screens(): PanelEntry[];
  /**
   * The page the panel of output `name` draws in the mode named `mode` (the theme's default mode when omitted), from
   * the project as `build` would give it. It fails for an output with no panel, naming the ones that have, for a mode
   * the theme lacks, naming its modes, and for a panel that throws or returns no `html`, naming the output.
   */
  panel(name: string, mode?: string): Promise<Page>;
  /**
   * The page the screen of output `name` draws in the mode named `mode`, as `panel` draws a panel, and it fails in the
   * same ways, and for an anatomy table that breaks `ScreenPage`'s rules, naming the screen.
   */
  screen(name: string, mode?: string): Promise<ScreenPage>;
}

/**
 * A value `breacan review --fix` sets: `key` to `value` in the TOML file `file` (theme.toml when unset). The core's
 * own fix is the nearest passing colour, a palette entry when the value names one, and a full resolve with it set adds
 * no problem in any mode or family; it lists in `moves` every table key and derived colour that names the entry, since
 * each moves with it. An addon check's fix is its own claim.
 */
export interface Fix {
  key: string;
  value: string;
  file?: string;
  moves?: string[];
}

/**
 * How a person approves a problem, so the check stops failing on it. `breacan review --approve <id> --reason "…"`
 * writes each `record` entry, then `why` (the reason), under `key` in the TOML file `file` (theme.toml when unset).
 * Only a person approves: with `--yes` it writes nothing.
 * - `state`: `open` while nothing approves it, or what is recorded lowers too little; `pending` while `key` is
 *   recorded with no `why`, which approves nothing until a person gives one.
 * - `covers`: the id of every problem the approval clears.
 *
 * A contrast pair's approval is the role pair's `[contrast.exceptions.<name>]`: `id` is `pair:<fg>:<bg>`, and `record`
 * is `{ fg, bg, min }`, `min` the lowest ratio the pair reads in any mode or family, so it clears the pair everywhere.
 * An addon check's approval clears its one problem, and its `id` is the problem's.
 */
export interface Approval {
  id: string;
  state: "open" | "pending";
  key: string;
  file?: string;
  record?: Record<string, string | number>;
  covers: string[];
}

/**
 * One problem `breacan check` reports. Its `message` is the line the CLI prints for it, and its `id` names it to
 * `breacan review`: the same problem in the same place has the same id on every run. Its `kind` is a string; the
 * core's own are:
 * - `contrast`: a colour pair reads below its floor;
 * - `opaque`: a colour the contrast checks read has alpha, or no hex, so no ratio can be measured;
 * - `scheme`: a mode's colours contradict the scheme it states;
 * - `receipt`: the tree no longer matches `breacan.receipt.json`;
 * - `build`: the build itself fails, such as on a theme.toml error or a config that does not load.
 * An addon check's kind is `<addon>/<check>`.
 * A token problem names its `token` (a pair's foreground), the `mode` it is in, and the `platform`, the system, when it is in a
 * system's family. A receipt problem names its `file`.
 */
export interface Problem {
  kind: string;
  id: string;
  message: string;
  token?: string;
  file?: string;
  mode?: string;
  platform?: string;
  /** A pair problem's background. */
  bg?: string;
  /** A contrast problem's ratio, rounded down to two places, and the ratio it must reach. */
  reads?: number;
  needs?: number;
  /** For a pair problem, the check that measured it: a role's own floor (`role`), a `[[contrast.pairs]]` entry
   * (`required`), or a component part as drawn (`drawn`). */
  check?: "role" | "required" | "drawn";
  /** The approval that would clear the problem, when it takes one. */
  approve?: Approval;
  /** The value that fixes it, when there is one. `report()` and `check --json` give it; `problems()` leaves it out,
   * since each core fix costs a resolve. */
  fix?: Fix;
}

/**
 * One problem an addon check finds. The core places it: its kind is `<addon>/<check>`, and the core mints its id as it
 * does a core problem's, from the mode and the token or file, then `at`. Two problems of one check with one id fail the
 * check. `mode` is one of the theme's modes. A `fix` or `approve` names a TOML file in the project, never
 * the receipt or a file an output writes. `approve` names its `file`, since theme.toml holds no addon's table; the
 * core reads `key` there to give the approval its state: a `why` there clears the problem while each `record` entry
 * stored beside it matches the finding's, so an approval lapses when its facts change. Problems of one check that
 * share a store share one approval.
 */
export interface Finding {
  message: string;
  token?: string;
  file?: string;
  mode?: string;
  platform?: string;
  bg?: string;
  /** Where in its file or token the problem is, such as the key or the line, when the check finds more than one there: it joins the id. */
  at?: string;
  fix?: Omit<Fix, "moves">;
  approve?: { key: string; file: string; record?: Record<string, string | number> };
}

/**
 * A check an addon adds to `breacan check`. It runs once the theme holds, with the context an output's `write` gets,
 * and returns what it finds, empty when it passes. It throws only when it cannot check, and the check then fails as a
 * build does, naming it.
 */
export interface Check<O> {
  /** Its problems' kind is `<addon>/<name>`. Letters, digits and `-`. */
  name: string;
  run(context: OutputContext<O>): Finding[] | Promise<Finding[]>;
}

/**
 * Something an addon does when a person asks, such as pushing the theme to a design tool. The core asks before it runs
 * one, showing its `summary`: `breacan action <name>` asks on the terminal, and `--yes` answers for the person. It gets
 * the context a command gets.
 *
 * shortcut: an action is the type and the confirm step only, and the core ships none. Upgrade when the first consumer
 * (Penpot push, #229) lands.
 */
export interface Action<O> {
  /** Unique across the project's actions. Letters, digits and `-`. */
  name: string;
  /** One line saying what it does, asked as the question before it runs. */
  summary: string;
  /** What it does. It may return a line saying what it did, which studio and `breacan action` show. */
  run(context: CommandContext<O>): void | string | Promise<void | string>;
}

/** What `act` returns: whether the action ran and, when it did, the line it returned. */
export type ActionRun = { ran: false } | { ran: true; result?: string };

/** An action as `actions()` lists it: its name, its summary and its addon. */
export interface ActionEntry {
  name: string;
  summary: string;
  addon: string;
  /** Set when a project's own addon supplies it. */
  own?: true;
}

/** One value a lint rule flags: where it starts in the file's text, and the text to show. */
export interface LintFinding {
  index: number;
  value: string;
}
/** One `breacan lint` rule. It sees a whole file, so it can read a declaration that spans lines. */
export interface LintRule {
  /** Names the rule in each finding: `path:line: <name>: <value>`. */
  name: string;
  /** File extensions it reads, with the dot. It reads every linted file when unset. */
  extensions?: string[];
  /** The values in `text` this rule flags; empty when the file is fine. */
  check(text: string, file: string): LintFinding[];
}

interface PartShape<S extends OptionsSchema> {
  /** Unique across the project's addons. */
  name: string;
  options?: S;
  /**
   * Options this part no longer takes, each with what to write instead; a config that sets one fails with that message.
   * A function writes the message from the addon's whole block as the config gives it, and the names of the addons the
   * project lists (`project.addons`), so it can name the exact line. It must take any value: one that throws still fails
   * the build naming the addon and the option, with its own error beside it.
   */
  removed?: Record<string, string | ((given: Record<string, unknown>, project: { addons: string[] }) => string)>;
  /** Rules `breacan lint` adds to its own. Any kind of part may carry them. */
  rules?: LintRule[];
  /** Checks `breacan check` adds to its own. Any kind of part may carry them. */
  checks?: Check<OptionsOf<S>>[];
  /** Actions a person can run, each asked before it runs. Any kind of part may carry them. */
  actions?: Action<OptionsOf<S>>[];
}
/** Reads a starting point from outside the theme, such as an image. Every input runs before the bases. */
export interface InputPart<S extends OptionsSchema = OptionsSchema> extends PartShape<S> {
  kind: "input";
  load(context: InputContext<OptionsOf<S>>): InputResult | Promise<InputResult>;
}
/** Supplies role values a theme starts from. `base` names the base it starts from in turn. */
export interface BasePart<S extends OptionsSchema = OptionsSchema> extends PartShape<S> {
  kind: "base";
  base?: string;
  /**
   * A design system's base, one a theme can declare in a `[system.<name>]` table and a platform can follow: Material,
   * Apple. A system's resolution has its own base and the theme's chain over it, and leaves out every other system base
   * the theme starts from.
   */
  system?: true;
  /** The platforms this system is the default for, such as `["ios"]` for Apple: each follows it when it is installed. */
  defaultFor?: Platform[];
  /** The foundation's design rules, as Markdown in the format of a kit's notes.md (`breacan/guidance`). Only the foundation's is read. */
  guidance?: string;
  /**
   * The modes this base builds, each with its scheme, the default first, such as Material's `{ light: "light", dark: "dark" }`.
   * A theme with no `[modes]` has these. A theme's own mode names its scheme, or takes one of these names.
   */
  modes?: Record<string, Scheme> | ((options: OptionsOf<S>) => Record<string, Scheme>);
  tokens(context: BaseContext<OptionsOf<S>>): BaseResult | Promise<BaseResult>;
  /**
   * A design system's renderer in studio, on a base marked `system: true` or on `tartan`, the core's own: it draws each
   * platform in `draws` that follows the system, or follows a system whose chain holds this base with no nearer renderer
   * for it (`drawerOf`). It keeps every rule of an output's renderer (`OutputPart.render`) and gets the platform it
   * draws in `context.platform`. A system's renderer writes no files, so a design system needs no output to be drawn.
   */
  render?(context: SystemContext<OptionsOf<S>>): RenderedPage | Promise<RenderedPage>;
  /** The platforms the system's renderer draws, such as `["ios"]`: given with `render`, and never without it. */
  draws?: Platform[];
  /**
   * The system's stylesheet for the component spec: the text of the components.css a Web output writes where Web
   * follows the system (`OutputContext.layer`). `tartan`'s is the plain one.
   */
  webLayer?(context: SystemContext<OptionsOf<S>>): string | Promise<string>;
  /** Files of the system's own that a Web output writes beside its stylesheet where Web follows it, such as Material's md-sys.css: each path from the output's folder. */
  webFiles?(context: SystemContext<OptionsOf<S>>): OutputFile[] | Promise<OutputFile[]>;
  /** Files of the system's own that a DTCG output writes where Web follows it, such as Material's md-sys.tokens.json: each path from the output's folder. */
  dtcgFiles?(context: SystemContext<OptionsOf<S>>): OutputFile[] | Promise<OutputFile[]>;
}
/** The groups studio's Files place lists outputs under. */
export const OUTPUT_GROUPS = ["apps", "themes", "tools", "agents"] as const;
export type OutputGroup = (typeof OUTPUT_GROUPS)[number];
/** Writes files from the resolved tokens. */
export interface OutputPart<S extends OptionsSchema = OptionsSchema> extends PartShape<S> {
  kind: "output";
  /** The output's name as a person reads it, such as "Web CSS", which studio shows in place of `name`. One line; with none, studio shows `name`. */
  title?: string;
  /** One line saying what the output is for, in plain words, which studio's Outputs page shows under its name. */
  summary?: string;
  /** Where studio lists it: `apps` (files an app ships), `themes` (a theme for an app such as Obsidian), `tools` (files other design tools read) or `agents` (files coding agents read). */
  group?: OutputGroup;
  /**
   * The platforms its files run on, such as `["ios", "android"]`. Each appears in the project when the output is
   * installed, and the output gets each one that is on in `context.platforms`, with its blend applied. An output with
   * platforms and none of them on does not run.
   */
  platforms?: Platform[];
  /**
   * The platforms its renderer draws in studio, such as `["ios"]`, apart from `platforms`: naming one never makes it
   * appear. Where a platform follows this output's design system, `drawerOf` picks this renderer to draw it, and the
   * renderer is told which platform it draws (`RenderContext.platform`).
   */
  draws?: Platform[];
  write(context: OutputContext<OptionsOf<S>>): OutputFile[] | Promise<OutputFile[]>;
  /**
   * The design system this output needs, such as `apple`. The core resolves that system's family for the output
   * (`context.systems[name]`) even when theme.toml has no `[system.<name>]` table, so a project that adds the output
   * gets the system's own values with no setup of its own.
   */
  system?: string;
  /**
   * The output's renderer: the HTML page studio frames, drawn from the same context `write` gets, so the page shows
   * what the output would write (a platform's blend applies in the page as it does in its files). The contract:
   * the page opens by itself, its styles inline, and any files it needs come back in `files`; it draws static specimens,
   * never script-driven widgets; it honours `data-theme="<mode>"` on its root element for every mode of the theme
   * (`context.theme.modes`), so studio can show a mode by setting the attribute; it marks each component's section
   * with `data-component="<name>"`, so studio can find one; it marks each instance of a component (`instanceMarks` in
   * `breacan/components` gives the attributes); and it returns the page's `anatomy` table, with a selector for every
   * part of every component in the spec, so studio can tell which part a click is on. An instance's root element
   * carries `data-component="<name>"`, `data-variant`, each of the component's axes as `axis=value` in the spec's
   * axis order, the default included, space-separated (empty for a component with none), and `data-state`, the
   * states it shows in the spec's order (`STATES`), space-separated (empty for none). A state that one part carries,
   * such as the selected tab, is marked by `data-state` on that part's element instead. So a click finds its
   * component token path: `comp.<name>`, each axis value that is not the default, then the part and the states. A
   * section and its instances both carry `data-component`; an instance is the one with `data-variant`, so a section is
   * `[data-component]:not([data-variant])`. `render()` fails a page with a component no instance marks.
   */
  render?(context: RenderContext<OptionsOf<S>>): RenderedPage | Promise<RenderedPage>;
  /**
   * A page of its own in studio, under Panels: `{ title, page(context) }`. `title` names its entry in the navigator, so
   * studio lists panels without running them, and a panel that throws still has its entry. `page` returns
   * `{ html, files? }`, the page of a renderer without the anatomy table, since a panel has no components to click.
   * The context is the one `write` gets, and `mode` besides: the theme's `ThemeMode` (name, `scheme`) to draw, which
   * studio takes from `?mode=<name>`. The panel draws that mode itself, whatever the page does with `data-theme`.
   * Keep `files` the same in every mode: that is the author's rule, which the core does not check, since studio
   * requests a file by relative path and the request carries no mode. Studio's rule for panels, built in a later task,
   * is a sandboxed frame with an opaque origin: it runs no script (a panel is static, like a renderer's page), it takes
   * fonts and images from `files` or inline, and it cannot call studio's edit API. A panel reads and draws: it never writes files and never edits theme.toml. It
   * calls its own writer code directly, since `output(name)` of the panel's own output fails. Only an output has
   * one; a command's panel is out of scope.
   */
  panel?: Panel<OptionsOf<S>>;
  /**
   * A page of the project's own app drawn with the theme, shown in studio's Project place in the mode the header names. It
   * is a panel in every rule: the same `page(context)`, the same sandbox, and a page that is `{ html, files? }`; and it
   * may name the `viewport` it is drawn at and return an `anatomy` table (`ScreenPage`).
   */
  screen?: Screen<OptionsOf<S>>;
}
/** A CLI verb. It throws to fail; the message is what the CLI prints. */
export interface CommandPart<S extends OptionsSchema = OptionsSchema> extends PartShape<S> {
  kind: "command";
  /** One line for `breacan --help`. */
  summary: string;
  /** More for `breacan <command> --help`: its usage and options. */
  help?: string;
  run(context: CommandContext<OptionsOf<S>>): void | Promise<void>;
}

export type Part = InputPart<any> | BasePart<any> | OutputPart<any> | CommandPart<any>;

export interface Addon {
  /** An npm package name, such as `@breacan/tailwind`, or a project's own addon's name; the config keys the addon's options by it. */
  name: string;
  /** Set on a project's own addon, the one its `breacan.config.ts` imports from a file of its own, so studio shows its screens, panels and actions under Project. */
  own?: boolean;
  /** The contract version the addon was written for. */
  contract?: number;
  /** Its parts; an own addon with nothing to write may have none. */
  parts: Part[];
  /**
   * The addons whose outputs this one reads, each as `breacan add` takes it, such as `"web"` for the core's Web output.
   * `breacan add` wires each one the config lacks before this addon.
   */
  needs?: string[];
  /**
   * On a project's own addon (`own: true`) only, which may then carry these with no part at all: pages of the app drawn
   * with the theme, each `{ name, title, viewport?, page }` and a panel in every rule, as an output's `screen` is. Its
   * context is an output's, with every platform that is on in `platforms`. Studio shows them under Project, and as
   * columns in Preview.
   */
  screens?: OwnScreen[];
  /** On a project's own addon only: panels, as `screens` are. */
  panels?: OwnPanel[];
  /** On a project's own addon only: checks `breacan check` adds, with the context a screen gets less `mode`. */
  checks?: Check<Record<string, unknown>>[];
  /** On a project's own addon only: rules `breacan lint` adds. */
  rules?: LintRule[];
  /** On a project's own addon only: actions a person can run. */
  actions?: Action<Record<string, unknown>>[];
}

/** A project's optional breacan.config.ts. */
export interface Config {
  /** Addons beyond the core's built-ins, in order. */
  addons?: Addon[];
  /** Where the project keeps its files, from the root. */
  paths?: { theme?: string; version?: string };
  /** Each addon's options, by addon name; the core's built-ins are `breacan`. */
  options?: Record<string, Record<string, unknown>>;
  /** Each platform's entry, by platform, such as `{ web: "theme", ios: "branded", android: false }`. */
  platforms?: Partial<Record<Platform, PlatformEntry>>;
}

/** Stamps the contract version on an addon. */
export const defineAddon = (addon: Omit<Addon, "contract">): Addon => ({ ...addon, contract: CONTRACT });
export const defineInput = <const S extends OptionsSchema = {}>(part: Omit<InputPart<S>, "kind">): InputPart<S> => ({ ...part, kind: "input" });
export const defineBase = <const S extends OptionsSchema = {}>(part: Omit<BasePart<S>, "kind">): BasePart<S> => ({ ...part, kind: "base" });
export const defineOutput = <const S extends OptionsSchema = {}>(part: Omit<OutputPart<S>, "kind">): OutputPart<S> => ({ ...part, kind: "output" });
export const defineCommand = <const S extends OptionsSchema = {}>(part: Omit<CommandPart<S>, "kind">): CommandPart<S> => ({ ...part, kind: "command" });

/** Types breacan.config.ts for editors; returns it unchanged. */
export const defineConfig = (config: Config): Config => config;
