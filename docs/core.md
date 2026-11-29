<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# The core

The package `breacan` in `packages/core` builds `theme.toml` into files through addons. This page is reference for addon authors and for anyone reading the core. The 0.x binary in `src/` and `bin/` is a separate CLI, described by the other pages here.

## Project files

A project's root is the nearest folder, from the cwd up, that holds `breacan.config.ts` or `theme.toml`. The commands run with the cwd at the root.

`theme.toml` holds these keys:

| Key | Holds |
| --- | --- |
| `name` | The theme's name, used in each generated header. The default is `theme`. |
| `base` | The base the theme starts from: a base part, or a kit (see Kits), or a list of them in order. The default is `neutral`, the core's built-in base. |
| `[modes]` | `default = "<mode>"`, the mode the theme's own tables describe, and optionally its `scheme`. Each other mode is a table, `[modes.<mode>]`, with `media` (the query that selects it), `scheme` (`"light"` or `"dark"`), and its own `[modes.<mode>.palette]`, `[modes.<mode>.roles]`, `[modes.<mode>.components]`, `[modes.<mode>.derived]`, `[modes.<mode>.platform.<name>.roles]` and `[modes.<mode>.platform.<name>.components]`. A mode is never named `default`, a whole number, `scheme`, or the name of a token group (a core role's group, `palette`, `comp`, or a group a base sets). `media` must be a media query list. |
| `[palette]` | Named raw colours, each a `#rrggbb` hex. |
| `[roles]` | Core role paths, such as `color.surface.default`, set to a palette name, a hex, a `px` or `rem` length, or a number. |
| `[fonts]` | The theme's faces: `body`, `display` and `mono`, each a family or a list of families with the fallbacks last, and `icon`, the icon set's name (see Fonts). |
| `[derived]` | Colours computed from the palette or the theme's roles, by name (see Derived colours). |
| `[contrast]` | Named exceptions to a role pair's contrast floor, each `[contrast.exceptions.<name>]`, and the pairs the theme requires, `[[contrast.pairs]]` (see Contrast). |
| `[tokens]` | The theme's own tokens by path, such as a kit's `kit.spacing.1 = "0.25rem"`: a value read as a role's is, or a duration (`"150ms"`), or an alias (`"{corner.control}"`), or a table with `value`, `type` and `description` for what a plain value cannot say (`{ value = [0.25, 1, 0.5, 1], type = "cubicBezier" }`). They join the resolution in every mode and every platform, so every output sees them. A path may not be a core role (`[roles]`), a component token (`[components]`), in the `palette` group, or a token a declared platform's base sets (`[platform.<name>.roles]`). A table with a `value` and only `value`, `type` and `description` keys is a token; any other table is a group, so a group may have a child named `value`. |
| `[platform.<name>.roles]` | Role paths that platform base `<name>` has of its own, such as `md.sys.color.surface-container-lowest` for `material`, set to the same kinds of value. A `[platform.<name>]` table, even an empty one, declares the platform: see Platforms. |
| `[components]` and `[platform.<name>.components]` | Component token paths, such as `comp.button.root.corner` (see Components). |

The default mode has one home: the plain `[palette]`, `[roles]`, `[components]` and `[platform.<name>.*]` tables. A mode's tables add to them, so it states only what differs: `[modes.day.palette]` gives day's `ground`, and `[modes.day.roles]` sets the roles that change. A role value `day.ground` is the colour `ground` has in the mode `day`, in every mode (a document cannot alias across its modes), so a snackbar can take the other mode's surface. A `[components]` value with a dot is a known token path first, else another mode's palette colour in the same form.

Every mode has a scheme: the one it states, else the one the base chain declares for a mode of that name (Material declares `light` and `dark`). A mode with neither fails and names the theme's modes and the chain's. The build also checks a mode's scheme against its colours: a light mode whose `color.surface.default` is darker than its `color.text.default` (or a dark one lighter) fails, naming the mode and the `scheme` line to add. A theme with no `[modes]` has the chain's modes, each with the query of its scheme, so a theme on `material` builds light and dark, and one on `neutral` builds one mode, `default`, which is light.

A `[roles]` path must be a core role, and each value must have the role's type. A misspelled role, or a colour given to a corner, fails and names the role. A platform's own role set under `[roles]` fails and names the table to use.

A `[platform.<name>.roles]` path must be one that base `<name>` sets outside the core roles, and `<name>` must be a platform base the project has. A core role set there fails and points back to `[roles]`. So does a platform name that aliases a core role, such as `md.sys.color.surface`, and the error names the core role to set. `[platform.<name>]` holds only `roles` and `components`.

### Kits

A kit is a theme published for other projects to use as a base. `base` names one by its theme.toml's path from the theme's own file (`base = "../../design/theme.toml"`), or by an installed package that exports `./theme.toml` (`base = "acme-kit"`). A value that starts with `./` or `../`, or ends in `.toml`, is a path, and an absolute path fails. Any other name is a base part when the project has one of that name, and a package otherwise. A name that is neither fails, listing the project's bases.

A kit named by path must lie, by its real path, inside the project or the git repository that holds it, so `material/` may start from `../design/theme.toml`; a symlink that leads elsewhere fails. A kit from elsewhere is an installed package. A package resolves from the folder of the file that names it, as an import does, so a package kit's own `base` is that package's dependency. A path kit named from inside a package must lie inside that package. The receipt holds each kit's file by its path from the project root.

`base` may list several, applied in order, later over earlier: `base = ["material", "../../design/theme.toml"]` starts from Material, then takes the root kit's decisions. Each entry's chain joins in turn, and a base two entries share appears once, at its first place, so `neutral` stays the one root. A later kit's tables lie over an earlier one's, and it keeps the earlier kit's default mode. A kit's tables lie over every base part, so a base part listed after a kit fails, naming both.

The kit's tables lie under the theme's own, table by table. Each of the theme's tables adds to the kit's and wins a clash. The kit's own `base` continues the chain, so a kit may start from another kit. The theme keeps its own `name`. The receipt holds each kit's file, so `breacan check` fails when a kit changes.

A theme on a kit takes the kit's modes. It may add tables to them, such as `[modes.day.roles]`, without restating `default` or a mode's `media`. It may add a mode of its own, with its `media`. It keeps the kit's default mode, and naming another default fails.

A kit's tables are the theme's decisions, so the build merges them into the theme's set and its tokens are `setBy: "theme"`. A dial keeps them as it keeps the theme's.

### Fonts

`[fonts]` sets the roles `font.body`, `font.display`, `font.mono` and `icon.set` from `body`, `display`, `mono` and `icon`:

```toml
[fonts]
body = ["Google Sans Flex", "Roboto", "sans-serif"]
mono = ["Cascadia Code", "Cascadia Mono", "monospace"]
icon = "Material Symbols Outlined"
```

The faces join the theme's own set, so every mode and every platform family has them. Each type role's face aliases a font role: `body` moves `type.body`, `type.label` and `type.caption`, and `display` moves the others.

A platform's own name that follows a font role follows the theme's face too, such as Material's `md.sys.typescale.*-font`. A theme that sets `body` and not `display` gets `display` aliased to `body`, so one face sets every type role. A face set under `[roles]` fails and names `[fonts]`.

### Text styles

`[roles]` sets a `type.*` role's fields over the value the base chain gives it: `family`, `size`, `weight`, `line-height` and `tracking`, as a table (`type.body = { size = "1rem", weight = 450 }`) or as dotted keys (`type.body.size = "1rem"`). A field left out keeps the base's. `family` is a face of `[fonts]` (`body`, `display` or `mono`), which the style then follows, or a family, or a list of families. `size` and `tracking` are `px` or `rem` lengths, and `weight` a number from 1 to 1000. `line-height` is a ratio, or a length in the size's unit, which the build turns into the ratio.

A mode's `[modes.<mode>.roles]` fields add to the theme's own for that mode.

A platform's own text tokens are set under `[platform.<name>.roles]` the same way, part by part. A face there also takes `body`, `display` or `mono`, and a weight takes a number.

### Derived colours

`[derived]` computes colours the palette has no step for, such as tinted containers and the text that reads on them. Each entry is a name and a rule:

| Rule | Gives |
| --- | --- |
| `"<colour>"` | That colour: an alias. |
| `{ tint = "<colour>", over = "<colour>", amount = 0.16 }` | `tint` laid over `over` at the fraction `amount`, as CSS `color-mix(in srgb)` mixes them. |
| `{ best = ["<colour>", …], on = "<colour>" }` | The colour of `best` with the highest contrast on `on`. With a list in `on`, the one whose lowest contrast across them is highest. |
| `{ text = "<colour>", toward = "<colour>", on = ["<colour>", …], ratio = 4.5 }` | `text`, mixed toward `toward` in 1% steps until it reads at `ratio` (default 4.5) on every colour of `on`. A mix that never reaches it fails. |

A rule reads a palette name, a derived name, `<mode>.<name>` (that colour in another mode) or a hex. It also reads a role path the theme sets in `[roles]` or `[platform.<name>.roles]`, as the mode sets it. So `tint = "color.accent.default"` follows the theme's accent in each mode.

The build computes each entry after every entry it reads, and otherwise in the table's order, each in every mode before the next. So an entry may read another in any mode (`day.primary-container`), and a kit's entry may read one its theme adds. Entries that read each other fail, naming the cycle.

A `[modes.<mode>.derived]` entry replaces the default mode's entry of that name in that mode, and `[derived]` must give the name. Each derived colour joins its mode's palette, so a role, a token or a component takes it as it takes a palette colour. Outputs see it as `palette.<name>`, with its derivation in its `$description`.

An entry fails, naming itself, on a name the palette has or a colour it cannot read.

### Contrast

The build holds every role pair to the ratio its role's `contrast` gives (see Roles). A `[contrast.exceptions.<name>]` table lowers one pair's floor, with a reason:

```toml
[contrast.exceptions.secondary-label]
fg = "color.on-accent-2.default"
bg = "color.accent-2.default"
min = 4.3
why = "Day's teal reaches 4.41 with any palette neutral; a filled secondary carries a label, not body text"
```

`fg` must be a role with a `contrast`, `bg` one of the roles it reads on, and `min` below the role's ratio. `why` is required. The pair then fails below `min`, in every mode and every platform family. An exception whose pair reads at its floor or above in every mode and family excepts nothing, and fails.

The exception lowers the floor of a drawn component pair of the same roles only while its tokens resolve to the roles' own colours. A component token that draws another colour is held to the role's own ratio, and its failure names the exception it falls outside. The `apple` output's check after the dial takes the exception too.

One pair has one exception. Two for the same `fg` and `bg` fail, naming both, whether one file or a kit and its theme gave them. A theme's exception replaces its kit's of the same name, and `drop = true` alone under a kit exception's name removes it.

A `[[contrast.pairs]]` entry is a pair of colour tokens the theme requires, with `fg`, `bg`, `min` and an optional `why`:

```toml
[[contrast.pairs]]
fg = "color.status.success.default"
bg = "color.surface.default"
min = 4.5
```

The build holds it in every mode and family that has both tokens, as it holds the roles' pairs, so a pair of a platform's own tokens is checked in that platform's family. A pair that no mode or family has fails, and so does a second entry for the same `fg` and `bg` in one file. A theme's pair replaces its kit's for the same `fg` and `bg`. It may raise the kit's `min` freely. Lowering it needs a `why`, and the build and check print a line for it, as for an exception, and the receipt lists it under `lowered`. An output gets the pairs as `ctx.theme.pairs`, and the `apple` output's check after the dial holds them too.

An exception is never silent. `breacan build` and `breacan check` each print a line per exception, with the floor, the `min`, the lowest ratio the pair reads and where it reads it. The receipt lists each one under `contrast`, and an output gets them as `ctx.theme.contrast`.

`breacan.config.ts` is optional. It exports `defineConfig({ addons, paths, options })`:

- `addons` lists the addons beyond the built-ins, in order.
- `paths.theme` moves `theme.toml`.
- `paths.version` names the kit's version file, such as `VERSION`. It holds one semantic version, which every generated header names (`from tokyo-mono 0.7.0`), and the receipt holds the file. With no `paths.version` the build reads no version file and the headers name none. A path that cannot be read, or a file with no semantic version, fails and names it.
- `options` maps an addon's name to its options, such as `{ breacan: { path: "styles/tokens.css" } }`. The core's built-ins are the addon `breacan`. `{ breacan: { css: false } }` leaves the css output out, for a project whose outputs need no stylesheet; an output that asks for it then fails naming it.

## Commands

`breacan` with no command, or with `--help`, lists the commands of the project's addons, and `breacan <command> --help` lists a command's options. Outside a project both list the core's. A command takes its options as flags, and every prompt has a flag, so a script never waits for an answer. An unknown flag fails and lists the known ones.

| Command | Does |
| --- | --- |
| `init` | Sets up the current folder, which has no project yet. |
| `add [<addon>]` | Installs an addon and wires it into `breacan.config.ts`. With no addon, lists the index. |
| `build` | Builds every output, writes `breacan.receipt.json` and prints a line for each file it writes, the receipt last. |
| `check` | Fails when a file differs from the receipt. |
| `lint` | Flags hand-typed values, and breaches of a data rules file (see Lint). |

`breacan init` takes `--name` (default: the folder's name), `--seed` (a hex that the `scheme` base grows the colours from; with none the theme starts from `neutral`), `--addons` (comma-separated, default `studio,design-md`, or `none`) and `--yes` (take every default; with no terminal to ask on, a prompt takes its default as `--yes` does). It refuses a folder that already holds `theme.toml` or `breacan.config.ts`, or a file its first build would write (the receipt, the css file and the two DTCG files), naming each, before it installs anything. It prints a line for each file it writes, `package.json` and the lockfile included. It installs `breacan` and the addons as dev dependencies with `bun add`, which makes a `package.json` where there is none. It writes `theme.toml` and a `breacan.config.ts` that lists `scheme` (with a seed), `dtcg` and the addons, then builds in a new process, so it needs no more than `breacan check` does.

`breacan add <addon>` takes the short name of an official addon, such as `tailwind` for `@breacan/tailwind`, a community package (`breacan-foo` or `@author/breacan-foo`), or `scheme` or `dtcg`, which the core ships and need no install. It installs the package with `bun add -d`, imports the addon in `breacan.config.ts` (made if there is none) and lists it in `addons`, as magicast edits it, so the rest of the file stays as written. It builds in a new process. When the build refuses, such as for a misspelled option, the config goes back as it was, or is removed if `add` made it. `--option name=value` sets an option of the addon, repeated for each; a boolean takes `true` or `false` and a number a number. An option the addon requires and the flags leave out is asked for, and without a terminal it fails naming the flag.

A bare `breacan add` lists the addon index, a line each of name, type and description, with no network call and in or out of a project, without loading its breacan.config.ts. It reads `src/addon-index.json`, a copy of the repo's `index/` folder (one YAML file per addon, added by pull request; see `index/README.md`). `bun scripts/addon-index.mjs` fails CI on a bad entry (an unknown type, a name that breaks the naming rule, a missing field or a duplicate) and on a stale copy; `--write` refreshes it.

## Roles

The core defines neutral roles, named `<property>.<role>.<emphasis>`, in `packages/core/src/roles.ts`. The public API exports them as `ROLES` and `roleAt(path)` finds one. Each role is `{ path, type, job, contrast?, optional? }`: `job` says what the role is for, and `contrast` is `{ ratio, on }`, the roles it must read on.

| Family | Roles | Type |
| --- | --- | --- |
| Surface | `color.surface.{default,raised,overlay,sunken,inverse}` | `color` |
| Text | `color.text.{default,muted,subtle,inverse,accent,danger}` | `color` |
| Accent | `color.accent.{default,muted}`, `color.on-accent.{default,muted}` | `color` |
| Fill | `color.fill.{default,muted}` | `color` |
| Border | `color.border.{default,strong}` | `color` |
| Status | `color.status.<kind>.{default,muted}`, `color.on-status.<kind>.{default,muted}`, for `danger`, `success`, `warning` and `info` | `color` |
| Focus and scrim | `color.focus`, `color.scrim` | `color` |
| Optional accents | `color.accent-2.*`, `color.on-accent-2.*`, `color.accent-3.*`, `color.on-accent-3.*`, each `{default,muted}` | `color` |
| Type | `type.{display,title,heading,body,label,caption}` | `typography` |
| Fonts and icons | `font.{body,display,mono}`; `icon.set` | `fontFamily`; `string` |
| Shape | `corner.{control,container,overlay,full}` | `dimension` |
| Space and size | `space.{3xs,2xs,xs,sm,md,lg,xl,2xl,3xl}`, `size.touch` | `dimension` |
| Density | `density` | `number` |
| Elevation | `elevation.{raised,overlay}` | `dimension` |
| Motion | `motion.duration.{short,medium,long}`; `motion.easing.{standard,enter,exit}` | `duration`; `cubicBezier` |
| State | `state.{hover,pressed,focus,disabled}`, each an opacity | `number` |

`color.surface.sunken` is an inset well, such as a code block. `color.fill.*` is a control's fill: a text field, a switch or slider track, progress, a chip or a skeleton. `color.border.default` is the everyday divider, and `color.border.strong` is a control's outline.

The contrast pairs follow [WCAG 2.2](https://www.w3.org/TR/WCAG22/) 1.4.3 and 1.4.11:

| Role | Reads on | Ratio |
| --- | --- | --- |
| `color.text.default`, `color.text.muted` | the four surfaces below inverse, and `color.fill.default` | 4.5:1 |
| `color.text.subtle` | the same | 3:1, so only for large text, icons and placeholders |
| `color.text.accent`, `color.text.danger` | the four surfaces below inverse | 4.5:1 |
| `color.text.inverse` | `color.surface.inverse` | 4.5:1 |
| each `color.on-*` role | its fill | 4.5:1 |
| `color.border.strong`, `color.focus` | the four surfaces below inverse | 3:1 |

The optional families alias `color.accent.*` and `color.on-accent.*` in the neutral base, so a theme's accent fills them until a base or the theme sets them. `color.focus` and `color.text.accent` alias `color.accent.default` there too. Each type role's face aliases a font role, so a theme's font moves every type role that uses it.

A base chain must give every core role a value; a chain that leaves one unset fails and lists the roles. A base that gives a core role another type fails and names the role. The neutral base gives every role a value, so a chain rooted at `neutral` always passes.

### Fill order and mapping tables

A base fills each core role in the fill order:

1. **published:** the platform's own value, from its tokens or its spec.
2. **derived:** a value computed from published values, or an alias of another role.
3. **judged:** a value we chose, where the platform has none to derive from.
4. **kept:** no value of its own, so the role keeps the value of the base below.

A base returns its mapping table as `mapping`, keyed by path: one row per core role, and optionally rows for the base's own tokens. A row is `{ source, token?, value?, modes?, cite?, note?, symbols? }`:

- `source` is the fill-order step.
- `token` is the platform's own name for the role. Two rows never share a token, so a platform token stands for one role.
- `value` is the value the base gives the role, and `modes` maps a mode name to its value when modes differ.
- `cite` is where the value comes from: a token path or a URL.
- `note` says why: the derivation, the judgment, or why the platform has no value.
- `symbols` maps a platform API to its symbol for the role, such as `{ swiftui: "Color(.systemBackground)" }`.
- `resolved: true` marks a `published` row whose value the platform names but does not publish numerically, such as Apple's semantic colours, which the OS resolves at runtime. It needs a `note` saying what the platform resolves it to, and the row's `value` is our reading of it. Apple's [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/color) name its semantic colours and say the system adapts them to appearance and accessibility settings. A coverage count keeps these apart from the numeric published rows.

The core checks the table against the tokens. A row must name a core role or one of the base's own tokens, with one of the four sources. A kept core role must be absent from the base's tokens, and every other row's path must be present. Two rows with the same `token` fail. A base that returns no table passes, and each role it leaves unset is kept.

The neutral base's table is `packages/core/src/neutral.json`, and the base builds its tokens from the rows' values. The `scheme` base returns a table too.

## Addons and parts

An addon is `{ name, contract, parts }`. `defineAddon` stamps `contract: 1`, and the core refuses an addon written for another contract, naming it. An addon with no `contract` reads as 1.

Each part has a `kind` and a `name`. A part's name is unique across the project's addons, whatever the kind, and unique within an addon among parts of one kind: an addon may give a base and an output the same name, as a platform addon does for its platform base and its output. Write a part with `defineInput`, `defineBase`, `defineOutput` or `defineCommand` to get its options typed from its schema.

| Kind | Method | Gets | Returns |
| --- | --- | --- | --- |
| `input` | `load` | `options` and the helpers `read`, `log` and `warn` | `{ palette?, tokens? }` |
| `base` | `tokens` | `options`, `scheme`, and the helpers `read`, `log` and `warn` | `{ tokens, mapping? }`, `mapping` being its mapping table |
| `output` | `write`, and optionally `render` | `theme: { name, version?, modes, contrast, pairs }`, `permutations`, `platforms`, `options`, the helpers, and `output(name)` | The files to write, as `{ path, content }`; `render` returns an HTML page |
| `command` | `run` | `root`, `args`, `options`, `build()`, `check()`, `tokens()`, `theme()`, `parts(kind)`, `renderers()` and `render(name)` | Nothing; it throws to fail |

An input reads a starting point from outside the theme, such as an image or a live site. Every input of the project runs first, before the bases. Its `palette` is named `#rrggbb` colours that join the theme's `[palette]` beneath its own, so a role can name them (`"color.accent.default" = "image-1"`); the theme's own name wins a clash. Its `tokens` are a token tree of primitives that join the resolution as a set named after the part, after the bases and before the theme. An input's name cannot be a base's or `theme`.

Any part may also carry `rules`, which `breacan lint` adds to its own (see Lint). A base's `base` names the base it starts from in turn. A command has a one-line `summary` for `--help`.

A base declares the modes it builds, each with its scheme, as `modes` on the part (`{ light: "light", dark: "dark" }`, or a function of the base's options), and is asked for each mode of the theme by `scheme`. A base reads the scheme, never the mode's name: Material builds its dark values for any mode whose scheme is dark.

`platforms` holds the resolutions of each platform the theme declares or an output needs (see Platforms), by the platform base's name, each as `{ permutations }` and each resolution marked with its `platform`. `permutations` is always the theme's own, without a platform. Each token also says where its value came from, as `setBy`: `"theme"` (the theme's tables, a mode's included), `"base"` (the base chain, and the component spec's defaults) or `"input"`, and `set`, the name of the set that holds it (`theme`, `theme.<mode>`, a base's, an input's, `comp`). An alias reports the token it resolves to, not its own set: a base's `color.text.accent` that follows `color.accent.default` is the theme's when the theme set the accent. So an output that adapts values, as the dial will, never replaces one the theme set. A composite value (a typography token) is the origin of the token itself, whatever its fields alias.

A command's `theme()` gives theme.toml's path from the root (`file`), the kits it starts from (`kits`), and `statesModes`, whether it or a kit has `[modes]`.

`theme.modes` lists each mode as `{ name, scheme, media? }`, the default first. `theme.contrast` lists the theme's contrast exceptions, each `{ name, fg, bg, min, why, floor, reads, mode, platform? }`, and `theme.pairs` the pairs it requires, its kits' included.

`permutations` lists each resolution of the theme's resolver document, as `{ input, mode, tokens, components }`, `mode` being that resolution's `{ name, scheme, media? }`: one for a theme with one mode, with an empty `input`, and one per mode otherwise, the default first, each with `input: { mode }`. `components` holds the component tokens (`comp.*`, see Components) apart from `tokens`, so an output that draws no components never sees them, and the renderers read them there. Each token has a `path`, `segments`, a `type` and a `value` typed by that type, with every alias resolved. The `breacan/css` export turns a token into CSS: `cssVar(token)` gives `--color-surface-default`, and `cssValue(token)` gives `#fbf7f0`, and `cssTypography(value)` gives a text style's fields as CSS (`fontSize` `16px`, `lineHeight` `1.5`).

### Renderers

An output may also carry `render(context)`, which returns `{ html, files? }`: the HTML page studio frames for it, and any files it needs beside it (an icon font, images) as `{ path, content }`, the path from the page's own folder and not the project root. The context is the one `write` gets, built from the project as `build` builds it, so the page shows what the output would write: it gets the output's real `options` and `output(name)`, and a platform output's dial applies in the page as it does in its files. The contract a page keeps:

- It opens by itself, with its styles inline, and draws static specimens: no script, no `tablist`, `tab`, `tabpanel`, `aria-pressed` or dead `href="#"`, since a specimen that looks interactive but ignores the keyboard is worse than a picture.
- It honours `data-theme="<mode>"` on its root element for every mode of the theme (`ctx.theme.modes`), so studio shows a mode by setting the attribute. A one-mode theme needs no pin.
- It marks each component's section with `data-component="<name>"`, so studio can find one.

A command reaches renderers through its context: `renderers()` lists the names of the outputs that have one (`parts("output")` carries each part's `render`, so a part's own check is `typeof part.render === "function"`), and `render(name)` returns that output's page. It fails for an unknown output, and for one with no renderer, naming the ones that have. It fails for a renderer that returns a bare string, naming the output. `web` is the core's own renderer (see Components); the platform addons add theirs.

### Helpers

A base and an output both get three helpers:

- `read(path)` reads a file from the project root and records it as a build input, so `breacan check` holds it.
- `log(message)` prints a line to stdout, prefixed with the part's name.
- `warn(message)` prints a line to stderr, prefixed with `warning:` and the part's name. The build goes on.

An output's `output(name)` returns the files another output writes, as it wrote them: before the generated header and before the build checks their paths. Each output runs once however many ask for it. It fails for an output the project lacks, and for two outputs that ask for each other.

### Options

All parts of one addon share the addon's options block. The core checks the block against the union of the parts' schemas. Each option in a schema is `{ type, description, default?, required? }`, where `type` is `string`, `number` or `boolean`. A value of the wrong type fails, naming the addon and the option. So does an option no part declares, which lists the known ones, a required option left unset, or a block for an addon the project lacks.

### Reserved names

The verbs `init`, `add`, `build`, `check` and `lint` belong to the core. `studio` belongs to `@breacan/studio`. A command part of another addon with one of these names fails.

### The built-ins

The built-ins are the `neutral` base, which gives every core role a value, light or dark by the scheme it is asked for, the `css` output (option `path`, default `src/styles/tokens.css`, and `css`, default `true`), and the `build` and `check` commands.

### Colour helpers

`breacan/color` exports the colour helpers an addon needs, over `#rrggbb` strings: `contrast`, `luminance`, `mix`, `bestOn`, `textSafe`, `stateLayer`, `hsl`, `rgb`, `srgb` (a hex as a DTCG colour value) and `byPath`.

`breacan` exports `paletteOf(permutations, mode)`, a mode's palette colours by name: the theme's mode of that name, or for a theme with no such mode, the default mode's entries named `<mode>-<colour>`, the prefix dropped. The `template`, `obsidian` and `mealie` addons read each mode's colours through it.

### Addons the core ships

Three addons live in the core and a project lists them, as it lists any addon: `import scheme from "breacan/scheme"`, `import dtcg from "breacan/dtcg"` and `import web from "breacan/web"`.

- `scheme` is a base that starts from `neutral`. Its options are `seed` (a hex that Material's tonal-spot scheme grows the four colour roles from), `file` (a Base16, Base24 or iTerm2 scheme file; give it or a seed) and `dark` (with a seed, make the dark scheme). A file also writes `scheme.palette.base00` to `base17` and `scheme.ansi.0` to `15`.
- `dtcg` is an output with the option `path`, default `ports/tokens`. It writes `<name>.tokens.json`, the resolved tokens as DTCG 2025.10, and `<name>.resolver.json`, a resolver over it. The bytes match the 0.x dtcg output's for the same tokens.
- `web` is the web renderer, an output with the option `path`, default `ports/web` (see Components).

Two inputs ship as separate packages. `@breacan/image` takes `file` and gives the palette names `image-1` to `image-3`. `@breacan/website` takes `url` and `snapshot` (default `design/site.json`), gives `site-1` to `site-3` and the `site.*` primitives, and adds the command `breacan site`. An addon's options are keyed by its package name, such as `options: { "@breacan/image": { file: "logo.png" } }`.

Two outputs ship as separate packages, each with the option `path`:

- `@breacan/tailwind` writes Tailwind v4 theme variables in two blocks (default `src/styles/tailwind.css`) and names the `css` output's stylesheet in its header. A colour keeps its runtime name, `--color-surface-default`, which is already Tailwind's, and holds the value in `@theme`: a variable that named itself would loop, and the utility reads the very variable the stylesheet overrides per mode and per `[data-theme]` pin. Every other role points at the runtime variable in `@theme inline`: `--radius-control: var(--corner-control)`, `--spacing-*`, `--font-sans` (the body face), `--ease-*`, and the default transition's duration and timing. Inline makes the utility read `var(--corner-control)` itself, so a nested `[data-theme]` reaches it; a plain `@theme` would resolve the pointer once, at the root. `--font-display` and `--font-mono` hold their values, being named as their runtime variables are. A text style is written out as `--text-<role>` with its `--line-height`, `--letter-spacing` and `--font-weight`, since the runtime variable is one shorthand, so it does not change with a mode. Breakpoints and shadows stay Tailwind's. A test compiles the file with Tailwind's own compiler and reads each utility's rule.
- `@breacan/react-native` writes one typed TypeScript file (default `ports/react-native/tokens.ts`; it must end in `.ts`). The theme's own resolutions go under `tokens` and `textStyles`, by mode. A theme that declares the platforms `apple` or `material` also gets `themes[ios|android][mode]`, each holding that platform's `tokens` and `textStyles` from its own resolutions (see Platforms); a declared platform with no React Native name fails. The 0.x output never wrote platform themes. Dimensions become points (a rem is 16), durations milliseconds, families their first face, and a unitless line height a number of points. Shadows, typography and `md.comp.*` tokens stay out of `tokens`; the `type.*` roles become `textStyles`.

## The material base

The addon `@breacan/material` in `packages/material` has the `material` base, which starts from `neutral`. It sets the core roles from Material 3's baseline scheme, in the vendored androidx tokens under `material/`. A mode whose scheme is dark builds the dark scheme, and a light one builds the light scheme, whatever the mode is called.

`packages/material/mapping.json` is its mapping table, and it drives the base:

- A published row takes the Material token it names, or its own `value` for a value Material publishes only in its docs.
- A derived row takes its `value`, an alias of another role, or runs its derivation in `packages/material/src/index.ts` on the published values.
- A judged row grows Material's custom colour (`customColor` in material-color-utilities) from our seed, harmonized to the scheme's primary.
- A kept row leaves the role to `neutral`.

The base also sets every `md.sys.color.*` role under its own name, and each part (`font`, `size`, `weight`, `line-height`, `tracking`) of every `md.sys.typescale.*` style no core role carries, the face as an alias of `font.display` or `font.body`. A part of a carried style, such as `md.sys.typescale.body-large.size`, fails under `[platform.material.roles]` and names the role to set (`type.body.size`). One that a core role takes aliases that role, such as `md.sys.color.surface` to `{color.surface.default}`. The rest hold Material's values, and a theme sets them under `[platform.material.roles]`.

Of the 37 required colour roles, Material publishes 20 (54%), 5 are derived and 12 are judged. Material has no success, warning or info colours, so their 12 roles are judged.

`color.text.subtle` is Material's outline, mixed toward on-surface-variant until it reads at 3:1 on each role its contrast lists. `color.text.accent`, `color.text.danger` and `color.focus` alias `color.accent.default`, `color.status.danger.default` and `color.accent-2.default`, since Material colours them primary, error and secondary. `color.scrim` is Material's scrim at its 32% opacity. `font.mono`, the `space.*` scale and `density` are kept.

## The apple base and output

The addon `@breacan/apple` in `packages/apple` has the `apple` base, which starts from `neutral` and is marked `platform: true`, and the `apple` output, which names the platform it needs (`platform: "apple"`), so a project that lists the addon gets Apple's family with no table of its own (see Platforms).

`packages/apple/mapping.json` is the base's mapping table, with Apple's symbols in each row's `symbols` (`uikit` and `swiftui`), and `packages/apple/src/values.ts` holds the numbers behind it. Apple's colours come from [HIG Color](https://developer.apple.com/design/human-interface-guidelines/color), whose swatch values are the alt text of its images; its type from [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography)'s Large Dynamic Type table and SF Pro's tracking at each size; the 44 pt size from [HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility).

Of the 37 required colour roles, 10 are published, 14 are derived, 12 are judged and 1 is kept. Apple names a semantic token for the published ones, and 7 of them are `resolved`: Apple lists no numeric value (`systemBackground`, `label`, `separator`, `systemFill`), the system resolves them for the appearance and accessibility settings, and the value in the table is our reading of them, as iOS has drawn them and not checked on a device on iOS 26. The other 3 (`systemBlue`, `systemRed` and the increased-contrast `systemGray`) are HIG Color's swatches. Of the 17 colour roles Apple has a counterpart for, 10 are published (59%, 7 resolved and 3 numeric), and the coverage test holds the count to half. `secondarySystemBackground` has no listed value, so `color.surface.raised` is derived: it takes systemGray6's, which HIG Color lists. Apple has none of the roles for the status colours of success, warning and info, an inverse surface and its text, a scrim, a tonal container for the tint and for danger, or a focus colour on iOS, and each row says so.

`color.text.subtle` is derived from `tertiaryLabel`, which reads at 1.8:1 on white, mixed toward `label` until it reads at 3:1. `color.text.muted` does the same from `secondaryLabel` (3.4:1) to 4.5:1, and `color.text.accent` and `color.text.danger` start from HIG Color's increased-contrast blue and red. The fills composite `systemFill` and `tertiarySystemFill` over the base surface, since the contrast checks read opaque colours only. `color.on-accent.default` is black, because white on `systemBlue` reads at 3.5:1.

The `apple` output (options `path`, default `ports/apple`, `dial`, `keep` and `take`) writes `index.html` and renders the same page for studio (`render`). It draws each component of the spec in `ios-*` HTML and CSS that imitate SwiftUI's controls, and marks each gallery card from the spec's Apple row: `published` draws the control and names it, `derived` names the control it is derived from, and `kept` and `none` draw the spec's design under a "No native control" marker. It shows the component's states and axes like the web page does, then the 4 screens, as static specimens: no script, no tab roles, no `aria-pressed` and no dead links. It honours `data-theme` for every mode.

The dial has four levels, `native`, `tinted`, `branded` and `signature`, over seven foundations (colour, type, shape, spacing, motion, elevation, icons). `native` takes Apple's value for each foundation, `tinted` keeps the theme's colour, `branded` keeps its colour, type and shape, and `signature` keeps all. `keep` and `take` move one foundation against the level. It replaces only a token the base chain gave (`setBy: "base"`), never one the theme or an input set, and only with a value of Apple's own (a token of the platform family set by the `apple` base). The page lists each replacement, with the value it had, Apple's value and Apple's symbol from the platform's mapping. Below `signature` the tint (`color.accent.*`, `color.on-accent.*`, `color.text.accent` and `color.focus`) is left as the theme has it. The core holds the platform family to the roles' contrast floors, and after the dial the output holds the dialled tokens to them too, failing with the pair, the mode and the dial.

## Components

`packages/core/src/components.json` is the component spec: the one description of each component and screen that every platform's renderer draws. `breacan/components` exports it as `SPEC`, with `componentTokens()`, `componentTree()`, `axes()`, `combos()` and `problems(spec)`, which the core runs on load.

A component has a `job`, its `props`, its `parts`, an `example` for the gallery, and a row per platform. Each part sets a few properties, each a core role, `transparent` for a colour, or a `px` length where the table allows one:

| Property | Takes |
| --- | --- |
| `background`, `color`, `border-color` | a `color.*` role, or `transparent` |
| `border-width` | a length |
| `corner` | a `corner.*` role or a length |
| `padding-block`, `padding-inline`, `gap` | a `space.*` role |
| `width`, `height`, `size`, `icon-size` | a `size.*` or `space.*` role, or a length; `height` is the visual height, `size` a square's side |
| `target` | a `size.*` role or a length: the smallest hit area, whatever the visual size |
| `type` | a `type.*` role |
| `elevation` | an `elevation.*` role |

A part's `in` names the part it sits inside, the root when unset, so a test can find the background under its text.

### The grammar

A component token's path is `comp.<component>.<axis value>….<part>.<state>….<property>`:

- Each axis value that is not its axis's default, in the order the props declare the axes: `comp.button.root.color` is the default button and `comp.button.outlined.danger.root.color` a variant. A new axis adds paths and renames none, and an axis value may sit on one axis of a component only.
- The part.
- The states, in this order: `selected`, `invalid`, `hover`, `pressed`, `focus`, `disabled`: `comp.switch.thumb.selected.size`.
- The property.

Every name is used for one kind of thing only, across components, axis values, parts, states and properties, so a path reads one way. `problems()` refuses a clash. So Open UI's `button` part of a select is `field` here, since `button` is a component.

The tokens are a full matrix: every part's every property for every combination of axis values. A variant may override only a property its part sets, and a state the same. A combination's token that no variant sets aliases the token of the combination that does, and finally the default combination, each axis's first value. So `comp.button.outlined.danger.root.corner` aliases `comp.button.root.corner`, and a kit that rounds the default button rounds every variant that does not set its own corner. A state's token in another combination aliases the same state's token in the default combination.

The interaction states are the same for every interactive component, and `interactive` names the part they act on: hover and pressed lay the content colour over the fill at `state.hover` and `state.pressed`, focus draws a ring in `color.focus`, and disabled fades to `state.disabled`. A component's own states, such as `selected` and `invalid`, are its `states`.

### Props and screens

Each component declares its `props`, each `{ type, values?, required?, axis?, state? }`. The types are `string`, `number`, `boolean`, `enum`, `list` (strings), `actions` and `nodes`. An `axis` prop is an enum whose values are path segments, the first the default. A `state` prop is a boolean that turns that state on. A dialog's `actions` are `{ label, role }`, the role `cancel`, `confirm` or `destructive`, and each platform's renderer picks each action's emphasis. A text field's `kind` (`text`, `email`, `password` and so on) says what it takes, not how HTML spells it.

Every example and screen node must fit its component's props: an unknown prop, a value of the wrong type or a missing required prop fails. A screen is `{ job, layout, overlay? }`. Its `layout` is a tree of nodes: a component with its props, a `stack`, `row`, `grid`, `split`, `center` or `list` of more nodes, or a `radio-group`, which names the group, holds the selected `value`, and holds radios that each have a `value`. The `overlay` is drawn over the layout behind the scrim, such as a dialog. A card holds its `children`.

### The components

The 15 components are button, icon button, text field, select, checkbox, radio, switch, slider, chip, tabs, card, list item, dialog, banner and progress. They cover a form's controls (text, choice, toggle and range), the containers (card, list item and dialog), switching views (tabs) and feedback (banner and progress). Menu and tooltip wait for anchored popovers, and avatar is a list item's `leading` part.

The button has two axes: `emphasis` (`filled`, `tonal`, `outlined`, `text`) and `tone` (`neutral`, `danger`). The banner's `tone` is `info`, `success`, `warning` or `danger`. The icon button's `emphasis` is `standard` or `filled`.

Part names follow Open UI where it names them: the customizable select's `picker`, `picker-icon` and `option`; the slider's `track`, `fill` and `thumb`; the switch's `track` and `thumb`. Checkbox and radio have a `control` (the box or ring) and an `indicator` (the mark). Progress has a `track` and a `fill`, and tabs take ARIA's `tablist`, `tab` and `tabpanel` with an `active-indicator`. Content has one pair of text parts everywhere, `headline` and `supporting`, after Material's list and card anatomy; a control's own text is its `label`, and a field's message is its `error`.

A part that draws text or an icon (it sets `color`, `type` or `icon-size`) takes the nearest `color` up its `in` chain and the nearest background under it, else the page's `color.surface.default`. That colour must be a role whose contrast pairs list that background, and the test holds the fixture theme's colours to each pair's ratio. The build checks every drawn pair after the bases, inputs and theme have set the component tokens: a pair that reads below its colour role's ratio, where the same roles alone meet it, fails and names the token, what it reads and the ratio. A pair that fails on the roles alone is the roles' to fix.

#### Platforms

Each component has a row for `material` and for `apple`: `published` when the platform has the component, `derived` when the renderer builds it from the platform's pieces, `kept` when the platform has none and its renderer draws the spec's own design in its toolkit, and `none` when it leaves the component out. Every row cites the platform's page: the component's, or the component list for one the platform lacks. A row other than `published` has a note that says why.

| Component | Material | Apple |
| --- | --- | --- |
| button | published (Buttons) | published (Button) |
| icon-button | published (Icon buttons) | derived (a Button with a symbol) |
| text-field | published (Text fields) | published (TextField) |
| select | derived (an exposed dropdown menu) | published (Picker, menu style) |
| checkbox | published (Checkbox) | derived (Toggle, checkbox style, macOS) |
| radio | published (Radio button) | derived (Picker, radio group style, macOS) |
| switch | published (Switch) | published (Toggle) |
| slider | published (Sliders) | published (Slider) |
| chip | published (Chips) | kept |
| tabs | published (Tabs) | derived (Segmented control) |
| card | published (Cards) | derived (GroupBox) |
| list-item | published (Lists) | published (List row) |
| dialog | published (Dialogs) | published (Alert) |
| banner | kept | kept |
| progress | published (Progress indicators) | published (ProgressView) |

Material publishes 13 of the 15 and Apple 8; the coverage test holds Material to 80% and Apple to half. A part or prop only one platform has, such as Material's floating action button or iOS's large title, is a component token its platform base sets under its own `comp.*` path, and a theme sets it under `[platform.<name>.components]`.

### Theme overrides

The component tokens join the theme's resolution as the set `comp`, first, so a base, an input and the theme each override them in turn. `theme.toml`'s `[components]` sets one by its path, to a role or token path (`"corner.full"`), a palette name, or a value as `[roles]` takes one (a hex, a `px` or `rem` length, a number), and the value must have the token's type. A path outside the spec fails, and so does a component token set under `[roles]`. `[platform.<name>.components]` sets a component token base `<name>` has of its own; a spec path there points back to `[components]`. A mode's tables hold both, as `[modes.<mode>.components]` and `[modes.<mode>.platform.<name>.components]`, and a dotted value is a known token path first, else `<mode>.<colour>`, another mode's palette colour.

### The web renderer

`breacan/web` is the web renderer, an addon with one output, `web` (option `path`, default `ports/web`). It writes `components.css` and `index.html`. The page inlines the css output's variables and the stylesheet, and shows every component in its default, each other combination of its axes, each of its own states and each interaction state, then the 4 screens. It opens from disk.

The stylesheet has four layers. The first sets each component token as a variable, such as `--comp-button-root-background`. A token that aliases another reads that token's variable (`var(--color-accent-default)`), so it follows each mode the css output writes and each edit to the token it names; any other token holds its value, and each other mode gets a `@media` block and every mode a `[data-theme]` pin, each holding every token whose value differs between modes (so overlapping queries leave the later mode whole). The second applies each token to its part, under the classes of its combination: `.bc-button` for the default and `.bc-button.bc-button--outlined.bc-button--danger` for a variant, one class per axis value that is not the default. The third is each component's structure, the layout no token names, and the fourth the interaction states. `target` becomes spacing around a part with a visual height or size, which [WCAG 2.2's 2.5.8](https://www.w3.org/TR/WCAG22/#target-size-minimum) counts toward the target, or the minimum height of a part with none. The markup uses real elements: a `button`, an `input` in its `label`, a `select`, a `progress`, a `dialog`, a `fieldset` for a radio group, and `role="switch"` and `role="tab"` where HTML has no element. A dialog's `cancel` action is a text button, `confirm` a filled one and `destructive` a filled danger one.

The web output is a renderer: its `render` is the page it writes as `index.html`. Its controls are static specimens. The tabs have no `tablist`, `tab` or `tabpanel` roles, no tab stops and no buttons, and the chips and list items mark a selection with `data-selected` instead of `aria-pressed` and `aria-current`, a list item being a `div` and not a link to `#`, since the page has no script to give them the WAI-ARIA tabs keyboard pattern (arrow keys between tabs, one tab stop). Native controls (`button`, `input`, `select`) stay, as the browser makes them work. A project that makes real tabs from the tokens adds the pattern.

`renderComponent(name, props, show?)`, `renderScreen(screen)`, `componentCss(tokens, spec?, modes?)` and `page({ name, variables, components, modes? })` are exported, so studio can draw the same page. Another platform's renderer copies the shape: read the spec, map each property to the platform's own, and draw each component with the platform's real controls.

## Studio

`@breacan/studio`, a default addon `init` installs, adds the command `breacan studio [--port <n>] [--dev <url>]`. It serves a page on 127.0.0.1 (port 4400 by default; `0` picks a free one) and prints its address.

The page shows a frame side by side for each output of the project that has a renderer (see Renderers), in the config's order: `web` from `breacan/web`, `material-web` from `@breacan/material` and `apple` from `@breacan/apple` when the project lists those addons. Each frame is the page the core's `render(name)` returns, drawn from theme.toml as it is now, at `/frame/<output>/`, with the page's own files beside it at `/frame/<output>/<path>`. A renderer that fails gets a frame that shows its message, and the other frames still draw. A project with no renderer gets a line that says to add one. A mode switch pins every frame to one of the theme's modes, through `data-theme` on the frame's root. `--dev <url>` adds a frame of the project's own pages from its dev server; that frame is another origin, so the mode switch does not reach it.

The editor beside the frames sets palette colours and the roles `[roles]` takes (colours, lengths and numbers), in the chosen mode: the theme's plain tables for the default mode, or `[modes.<mode>.palette]` and `[modes.<mode>.roles]` for another; a theme with no `[modes]` of its own has one set of tables for every mode. A role set back to "From the base" loses its line. Each edit changes one line of theme.toml (`packages/studio/src/toml-edit.ts`): a key already set keeps its spelling and comment, and a new key joins its own table in the spelling the table uses, or a new table beside its kin. Then studio builds, as `breacan build` does, and every open page reloads its frames. An edit whose build fails puts theme.toml back as it was and shows the build's message. A change to theme.toml on disk also rebuilds and reloads; one that does not build, or a file that cannot be read, shows why and writes nothing, and the page shows that problem until a build succeeds, a page opened later included. When a build after an edit fails but theme.toml changed on disk meanwhile, studio leaves the file as it is and builds it in turn. An edit that cannot reach the server, or a page that loses it, says so in the status line.

The server answers only to `127.0.0.1` and `localhost` on its port, so a DNS-rebinding page can neither read the theme nor edit it, and it takes an edit only as JSON from its own origin.

## Platforms

A theme.toml with `[platform.<name>.roles]` or `[platform.<name>.components]` (in a mode's tables too) declares the platform `<name>`, which must be a platform base the project has: a base marked `platform: true`, such as `material` and `apple`. An output part may also name the platform it needs (`platform: "apple"` on the part), and the core resolves that family even when theme.toml has no table for it, so a project that adds the output gets the platform's own values with no setup of its own. The theme can declare several at once, since they are not links of one chain.

The build resolves the theme once for itself and once for each platform. The theme's own resolution starts from the base chain it names, as before, and is what `permutations` holds. A platform's resolution is its own document: the platform base's chain, then the theme's chain over it (leaving out every other platform base in it, so a theme that starts from `material` gets none of Material's values in Apple's family), then the theme's tables, with that platform's own tables applied to it alone. So a platform keeps the tokens only it has (`md.sys.*`, Apple's), the theme's and a kit base's values win over what the platform fills in for a core role, and a table for `apple` never reaches `material`. A theme that starts from `material` and declares it gets a platform resolution identical to its own.

Every family has the theme's own modes: the ones it states, or the ones its base chain declares. A platform base is asked for each by its scheme and nothing else, so a one-mode light theme has one mode in every platform's family, whatever modes the platform base could build. A contrast or scheme failure in a family names the platform (`the mode "light" of the platform apple does not hold:`), and so does any other error inside one (`in the platform apple: Missing token alias ...`).

The resolutions reach an output as `ctx.platforms`, by platform name, each `{ permutations, mapping }` with every resolution marked `platform`, and `mapping` the platform base's own mapping table (its `resolved` rows and `symbols` included) for an output that writes the platform's own code. The platforms are separate documents, not a second modifier: a modifier cannot read another's contexts (§4.1.5.1), and a platform base's values depend on the mode's scheme. The dial and a platform's layer stay alias-only over what the mode contexts carry (see Limits). `@breacan/react-native` writes them as `themes`: `apple` is `ios` and `material` is `android`, and a declared platform it has no name for is left out with a warning.

A `[tokens]` path that a declared platform's base sets is the platform's to set, and fails pointing to `[platform.<name>.roles]`; a kit base's own tokens stay the theme's to set.

## Lint

`breacan lint [<path>…]` flags a value hand-typed in source that the theme defines, one `path:line: rule: value` line per finding, and exits 1 when it finds any. With no path it reads the project root. It reads a file with one of the extensions `.css`, `.scss`, `.yaml`, `.yml`, `.py`, `.js`, `.mjs`, `.ts`, `.jinja`, `.html`, `.kt`, `.kts`, `.astro`, `.tsx`, `.jsx`, `.vue` and `.svelte`, and skips hidden folders, `node_modules` and generated files. The built-in rules are colour, motion, type size, radius, spacing and z-index. A line with `lint: own <why>` and a reason is a deliberate local value and passes.

`breacan lint --rules <file>` adds the rules of a data rules file, and `--rules` repeats. An addon writes such a file so that a project holding only the file, not the theme, lints against the theme's rules; the agent-plugin's `breacan.rules.json` is one. Lint runs in a folder with no `theme.toml` or `breacan.config.ts` too, with the built-in rules and the files given. The file is `{ "rules": [ … ] }`, each record one of three kinds, and a record of any other kind fails the load, naming the file and the known kinds, so a file from a newer Breacán is never half read:

| Kind | Fields | Flags |
| --- | --- | --- |
| `usage` | `variable`, `on` (variables) | A `color`, `fill`, `stroke` or `caret-color` declaration of `variable` in a CSS block whose last `background` variable is not in `on`. |
| `variables` | `names` (variables, each starting `--`) | A `var(--x)` whose first segment is one the `names` use, when `--x` is not in `names`. |
| `emoji-icon` | none | An emoji in `.html` or `.jinja` as a stand-in for an icon: one drawn as an emoji by default, or a symbol followed by the emoji selector. Text symbols such as ©, ® and ™ pass. |

`usage` and `variables` read `.css`, `.scss`, `.html` and `.jinja` files, and the findings print as `path:line: usage:`, `theme ref:` and `icon:`. Each rule reads the file with its comments blanked, so a `var()` or an emoji inside one is not flagged: `/* */` in `.css` and `.scss`, plus `<!-- -->` in `.html`, and `{# #}` in `.jinja`. A malformed record fails, naming the file and the record's number.

An addon adds rules with a `rules` list on any of its parts: `{ name, extensions?, check(text, file) }`. `check` reads the whole file and returns each value to flag as `{ index, value }`, where `index` is its offset in the text. Without `extensions` a rule reads every linted file. The rules field is the smaller hook: a new part kind would touch kind validation, `parts()` and the help listing, and a rule needs no options of its own.

## Build and check

`breacan build` compiles the theme over its base chain into a [DTCG 2025.10 resolver document](https://www.designtokens.org/tr/2025.10/resolver/). Each base is one set, root first, then each input's tokens, and the theme's palette and roles are the last set, named `theme`. The core resolves that document and runs every output part.

Before it writes anything, the build checks every output path. It fails, naming the outputs, on a path outside the project root, an input of the build, the receipt, or a path two outputs write. Each output's text files get the generated header, and the build writes the files and `breacan.receipt.json`. The receipt's `contrast` lists the theme's contrast exceptions, when it has any.

A file inside the project that the last receipt lists as an output, which this build no longer writes, goes once the build has written the rest, and the build prints `removed <path>`. So a stylesheet that `css: false` drops does not stay behind for the check to pass. A file edited since the last build stops the build before it writes anything, naming the file.

`breacan check` builds in memory and holds the tree to the receipt. It uses the receipt code the 0.x CLI uses (`packages/core/src/receipt.mjs`), so an output edited by hand fails, naming the file.

## Limits

- `init` cannot know the files a default addon writes until it is installed, so it checks only the core's own outputs for a collision. The build refuses a path an input holds, but it replaces an existing file that is neither.
- `add` and `init` call `bun add`, so they need Bun on the PATH, and the registry bun is set to. A failed `add` leaves the package installed and in `package.json`, since only the config is put back.
- `add` takes one addon at a time. `breacan add --option x=y` with no addon fails naming one; only a bare `add` lists the index. The index holds an entry for each `@breacan/*` package, so a stub with no parts yet (`parts: []`) is listed although it is private and cannot be installed; the entry is the plan's record of it until its task publishes it, and a listed name is not proof it is on npm.
- `add` and `init` read the addon's default export. An addon that exports its parts another way is wired by hand.
- magicast edits `export default defineConfig({ ... })` or a plain object. Another shape fails with the import line to add by hand, and its answer to `some` on an array is wrong, so `add` spreads the array first.
- A bare `bunx breacan` runs a `breacan` on the PATH first, such as the 0.x binary. `bunx breacan@latest` always asks the registry.
- `scripts/local-registry.mjs` is the way to try the packages before they are on npm: it runs Verdaccio, publishes every workspace package to it from its packed tarball, and proxies the rest to npm. It runs bun with a temporary HOME, no inherited registry, scope or token, and a `@breacan` scope set to its own URL, and it refuses to publish unless `bun publish --dry-run` names localhost or 127.0.0.1. Until a package has an entry point it is published as an addon with no parts, so `init` and `add` wire it and it builds nothing. A package with an entry point is published as it is. Now the stub is `@breacan/design-md` (no `DESIGN.md`).
- An input cannot make roles by itself: it gives palette names and primitives, and a theme (or a later seed-reading base) points roles at them. The 0.x sources grew every role from their seeds through a colour engine.
- An input reads text through `read`. A binary file such as an image goes through `read` only to record it as a build input, then through `Bun.file`.
- `@breacan/website` reads the page with `breacan site`, not on build, so a build never touches the network. It needs Chrome, from `$CHROME`, the PATH or Playwright's download, and it keeps `design/site.json`, which the receipt holds. Its `site.brand` and `site.plain` fonts are primitives, since `[roles]` takes no font value yet.
- Every resolution is held to what the roles and the drawn components need, in every mode: each role's `contrast` pairs (roles.ts) and each colour pair the component spec draws, whether the roles or a component token is to blame. The first failing mode fails the build, naming the mode, the pair and the ratio. A hand-set role that reads badly on a base's other roles therefore fails; set the roles it reads on too, or start from a base whose scheme matches (neutral and Material build light and dark).
- Part names cannot hold a `.`, so the sets made for modes (`<base>.<mode>`, `theme.<mode>`) cannot meet a part's.
- A base cannot return its own modes' tokens: it declares its mode names and schemes, and the build asks for each mode's tokens by name and scheme.
- `[roles]` and `[platform.<name>.roles]` take colours, lengths, numbers, faces and the fields of a text style. `[fonts]` sets the `font.*` roles and `icon.set`. The `motion.*` and `elevation.*` roles come from bases; `[tokens]` sets a kit's own tokens, not these roles.
- shortcut: a `[derived]` rule reads a role only where the theme's own tables set it, since the build derives before it resolves. Resolve twice when a kit needs to derive from a base's value.
- shortcut: a kit's tables merge into the theme's set, so the resolver document has no set of the kit's own and a token cannot say which kit set it. Give each kit a set when an output needs that provenance.
- A kit's `base` continues the chain, so a theme on a kit that starts from `neutral` has `neutral` as its own family's root. It reaches a platform base through the platform's family, as `[platform.material.roles]` or the `md-sys` output asks for it.
- `[derived]` has no `tone` rule, the 0.x marks' tone 40 of an accent's hue.
- A `[derived]` rule reads another mode's role only through an alias entry, such as `inverse = "<role>"` overridden in `[modes.<mode>.derived]`: `<mode>.<name>` names a colour, never a role.
- shortcut: an exception applies in every mode. Add a `mode` key when a kit needs one only in a mode.
- `[fonts]` holds faces and the icon set's name, without font files or URLs. An output that loads a face, such as the studio, builds its own link to it.
- The mapping check does not hold a row's `cite`, `token` or `value` to the base's tokens. The material coverage test holds the cites and tokens, for that base alone.
- Modes are the document's one modifier, `mode` (§4.1.5). The dial and a platform's layer are alias-only over values the mode contexts carry, since the [resolver spec](https://www.designtokens.org/tr/2025.10/resolver/) bars a modifier from referencing another modifier, even one of its own contexts (§4.1.5.1). Task 13 builds them as sets whose tokens alias the mode's, and adds no second modifier that reads a mode's values. A platform is a document of its own (see Platforms), so a platform layer never references the mode modifier.
- `render(name)` resolves the project again on every call, and throws on any contrast failure, so studio cannot frame a theme while it is being fixed. Later: an optional theme-text argument for a draft, and the problems returned beside the page.
- A platform family is keyed by the theme's mode names, which are one modifier's contexts. When contrast becomes a second orthogonal modifier (Apple's increased contrast, Material's medium and high), the families will have a resolution per pair, and an output reading `permutations[i].mode` will need to read the contrast too.
- Contrast, as a second orthogonal modifier (Apple's increased contrast, Material's medium and high), is not built. It would be a modifier of its own whose contexts layer values over each mode, and a document with two modifiers has one resolution per pair (§4.1.5.4).
- The core reads only the resolver documents it writes: references to its own sets with inline sources. Modifiers and file references come with the dial.
- The receipt holds `theme.toml`, `breacan.config.ts` and each file a base reads. It does not hold an addon's own files, so an addon upgrade that changes no output passes `check`.
- `scheme` makes one variant: a file gives its own, and a seed builds the dark scheme when the mode's scheme is dark or the option `dark` is set. It declares one mode, `default`, light, so a theme on a dark file states `scheme = "dark"` in `[modes]`; nothing checks that it matches the file. The 0.x source took a light and a dark file together. It sets four roles and returns no mapping table, so every other role is kept from `neutral`.
- `dtcg` writes the default mode and a file of what each other mode changes, with the modes as the resolver's modifier. Its platform files come with the dial. `css` writes the default mode as `:root` with its `color-scheme`, each other mode as a `@media` block of its query on `:root:not([data-theme])`, and each mode as a `[data-theme="<mode>"]` block that pins it on any element. A block holds every token that differs between modes, as that mode resolves it, and resets (`initial`) one that mode lacks and another has, so when two queries match at once the later mode wins whole, not a mix. A theme with one mode writes only `:root`.
- `@breacan/tailwind` and `@breacan/react-native` build the roles the core has. The 0.x outputs read Material's `md.sys.*` names; their goldens in `tests/kits/golden/new/` are the neutral roles, each with its reason in `MOVES` in `tests/golden.ts`. React Native writes every mode the theme has, and `themes` for the platforms the theme declares. A mode's colours reach Tailwind through the stylesheet's variables, which the `css` output writes for every mode.
- `@terrazzo/plugin-tailwind` (2.11) was tried first and not used. It needs `@terrazzo/cli`, the parser and the css plugin beside it, a template file with an `@tz` rule, and a Tailwind-shaped theme map that we would generate anyway. It writes the css plugin's values (`rgb(30.98% 35.69% 57.25%)`, not `#fbf8ff`) and its own header, so no byte of it matches the golden. Its query matched none of the seed fixture's tokens with the file or the resolver as input, and the cause was not found. Revisit it when the studio needs Terrazzo anyway.
- `ctx.log` and `ctx.warn` print straight to the console, so `breacan check` prints them too. An output that logs is noisy on every check.
- `ctx.output` returns another output's files before their path check, so it can hand back a path the build then refuses for the other output. The path check runs after every output has run, so a file any output read is an input.
- `@breacan/material` carries a copy of the vendored tokens (`packages/material/material.tokens.json`, written by `scripts/vendor-m3.mjs`). Its base sets Material's platform roles for colour only; the `md-sys` output writes the other `md.sys.*` names (docs/material.md).
- The status seeds (`#1a7f37`, `#9a6700`, `#0969da`) and most neutral values are our judgment, marked `judged`. The neutral colours follow GitHub Primer's light theme, and its dark values (the scheme `dark`) follow Primer's dark theme, with the danger red lightened so it reads on the greys a kit's surface may be.
- shortcut: `elevation.*` is a height and `state.*` a state-layer opacity, which are Material's models. Revisit both when the Apple or Fluent base needs shadows or another state model.
- shortcut: `type.title` sits above `type.heading` in size, as a page title over a section heading. Revisit the order when a platform base's scale disagrees, such as Apple's title and headline.
- shortcut: a platform's resolution puts the platform base's chain under the theme's, so a kit base that wants to override the platform base's own tokens cannot, only the core roles it fills in. Revisit when a kit sets another platform's own tokens by base rather than by `[platform.<name>.*]`.
- `color.surface.sunken` is Material's `surface-dim`, which equals `surface` in the dark scheme, so a dark sunken well has no step of its own.
- The `css` output writes every resolved token, the palette included.
- An output's file content is text. Binary files arrive with the Material addon.
- Lint reads each file whole, so it flags a value split across lines, but not one built from parts in a template literal. A `#abc` is a reference, not a colour, after `href=` or in `url(`, and an unquoted one before a `{` is a selector; a quoted selector such as `querySelector("#abc")` is flagged. It checks no theme values: it flags the shape of a hand-typed value, not whether the theme defines that exact value.
- A data rules file's `usage` rule reads a CSS block on its own, so it misses a background set by another rule or a class, and `variables` flags a namespace's name that the consumer meant as its own unless the line says `lint: own <why>`.
- `breacan lint` runs from the project root, so a path is relative to the root, not the folder it was typed in.
- shortcut: a state token exists only for a property the spec's state overrides, so a kit cannot set `comp.tabs.tab.selected.type` until the spec does. Widen the matrix to every property per state when a kit asks.
- A variant and a state combine only through aliasing: a state's token in another combination follows the default combination's, and the spec cannot set it apart (#202).
- The select's `picker` and `option` parts draw only where `appearance: base-select` works (Chromium 135 and later); elsewhere the browser's own picker shows, and the page's own `picker-icon` takes its place. The page cannot show an open picker.
- The slider's `fill` reads `--value`, which the markup sets inline; a page that moves the slider by script sets it too. Firefox draws the fill natively.
- The page shows hover, pressed and focus through `.is-hover`, `.is-pressed` and `.is-focus` classes beside the real pseudo-classes, so a static page can show them. The slider shows no hover or pressed layer.
- The web renderer's checkmark and switch travel are geometry the structure computes from the tokens; the focus ring's 2px width and offset are fixed.
- The `dtcg` output writes `tokens` only, so a kit's published DTCG files hold no component decisions yet.
- The contrast checks read opaque colours only, and they fail on one they cannot read: a role or a drawn component colour with alpha (a scrim over text, say) cannot be held to a ratio, so a theme that sets one where a pair is checked fails and names it. Computing a ratio over a stated background would lift this.
- The dial is applied in the `apple` output, over each mode's resolved tokens, not as resolver sets (the dial stays alias-only over the mode contexts, as the Limit above has it). A theme's `[platform.apple]` table reaches the platform family and not the dial; the `dtcg` output writes no platform file of what the dial changes.
- The Apple renderer reads the core roles and no component tokens, so `[components]` and `[platform.apple.components]` do not reach the iOS controls. Its control sizes (a 56 pt row, a 51 by 31 switch, a 28 pt slider thumb, a 4 pt track) imitate iOS by eye: Apple publishes the 44 pt minimum and no other control geometry. The switch and slider thumbs are white in both schemes, as iOS draws them.
- The Apple renderer draws tabs as a static specimen of a segmented control, with no tab roles and no tabindex, since the WAI-ARIA tabs keyboard pattern (arrow keys, Home and End, roving focus) is not built.
- The renderer's glyphs are plain strokes. SF Symbols is Apple's licensed set and cannot ship in a page.
- Apple's values for the semantic backgrounds, `label`, `separator` and the translucent fills are the system's resolved colours as iOS has drawn them: the UIKit docs name each colour and list no values. They are not checked against a device on iOS 26. The system colours and grays are HIG Color's swatches.
- A theme that sets `color.accent.default` must set `color.on-accent.default` too, and `color.text.accent` on a theme that sets the accent's text itself: the core resolves Apple's family for every project that lists the addon, Apple's on-accent is the black that reads on its own blue, and a brand accent it cannot read on fails the build naming the platform.
- `type.heading` is Title 3 in its emphasized (semibold) weight and `type.label` is Headline, so Apple's headline is the same size as its body; the order of `type.title` over `type.heading` holds (28 pt over 20 pt).
- The corner scale (10, 12, 14 pt) is judged: Apple publishes no corner radii. Spacing, motion, elevation and the state opacities are kept from `neutral` for the same reason.
- Apple's `success`, `warning` and `info` colours are HIG Color's green, orange and cyan, our pairing of them with those jobs.
- The core ships its TypeScript source and runs on Bun only. Its sources use the `Bun` global, so a typecheck needs Bun's type definitions.
- Studio writes a mode's edit to `[modes.<mode>.<table>]` whenever the theme or its kit states its modes. After the build it checks that the edited mode now reads the new value, comparing values as values (`.5rem` is `0.5rem`), and otherwise puts theme.toml back and says so.
- Studio edits a value written on one line as a string or a number. One written as an inline table or a list fails and names the key, and a theme.toml that already holds `[modes.<mode>]` as an inline table cannot take a new table for that mode.
- Studio adds a new role to `[roles]` (or `[modes.<mode>.roles]`). A theme.toml that writes its roles as sub-tables, such as `[roles.color]`, cannot take a new key there: the edit fails as invalid TOML, names the role, and writes nothing. Editing a role already set in a sub-table works.
- Studio edits palette colours and the colour, length and number roles. Text styles, platform roles, component tokens, modes and fonts are edited in theme.toml by hand until the editor grows them.
- shortcut: each studio edit is saved and built at once, with no unsaved preview or undo, since theme.toml is in version control. Add a draft step when a kit wants to try values without writing them.
- `obsidian` and `mealie` take each colour they use as an option, since the core has only the neutral roles. The full role set brings them back to roles, and `[mealie]` and the Minimal slots then read the role table.
- `template` lists `from` once per build. A template added after the last build is not an input until it is built, and `breacan check` then fails for the file it would write.
- The version in each generated header comes from a `VERSION` file at the project root, as in the 0.x CLI, and a project with none leaves it out. `theme.toml` has no version key.
