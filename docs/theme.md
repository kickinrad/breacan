<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# theme.toml

A project's decisions live in `theme.toml`. They sit in its files and tables, the roles it fills and the contrast it holds.

## Project files

A project's root is the nearest folder, from the cwd up, that holds `breacan.config.ts` or `theme.toml`. The commands run with the cwd at the root.

`theme.toml` holds these keys:

| Key | Holds |
| --- | --- |
| `name` | The theme's name, used in each generated header. The default is `theme`. |
| `foundation` | The [foundation](glossary.md#what-a-theme-is-made-of) the theme stands on: `"tartan"`, or a design system the project has, such as `"material"` or `"apple"`. It roots the chain. A theme with no `foundation` stands on the design system its chain holds, the chains of the themes it uses included, or on Tartan when there is none. A chain with two design systems fails, and so does a `foundation` the chain contradicts. `"breacan"` and `"neutral"`, Tartan's old names, fail and give the line to write: `foundation = "tartan"`. |
| `theme` | The theme or themes this one brings in: a kit's theme.toml by its path, or an installed package that exports one (see [Kits](theme.md#kits)). A list layers several, later over earlier. A kit is a foundation plus a theme, and `theme` names the theme part: Tokyo Material stands on Material 3 and brings the Tokyo Mono theme. |
| `[modes]` | `default = "<mode>"`, the mode the theme's own tables describe, and optionally its `scheme`. Each other mode is a table, `[modes.<mode>]`, with `media` (the query that selects it), `scheme` (`"light"` or `"dark"`), and its own `[modes.<mode>.palette]`, `[modes.<mode>.roles]`, `[modes.<mode>.components]`, `[modes.<mode>.derived]`, `[modes.<mode>.assets]`, `[modes.<mode>.system.<name>.roles]` and `[modes.<mode>.system.<name>.components]`. A mode is never named `default`, a whole number, `scheme`, or the name of a token group (a core role's group, `palette`, `comp`, or a group a base sets). `media` must be a media query list. |
| `[palette]` | Named raw colours, each a `#rrggbb` hex. |
| `[roles]` | Core role paths, such as `color.surface.default`, set to a palette name, a hex, a `px` or `rem` length, or a number. |
| `[fonts]` | The theme's faces: `body`, `display` and `mono`, each a family or a list of families with the fallbacks last, and `icon`, the icon set's name (see [Fonts](theme.md#fonts)). |
| `[derived]` | Colours computed from the palette or the theme's roles, by name (see [Derived colours](theme.md#derived-colours)). |
| `[contrast]` | Named exceptions to a role pair's contrast floor, each `[contrast.exceptions.<name>]`, and the pairs the theme requires, `[[contrast.pairs]]` (see [Contrast](theme.md#contrast)). |
| `[tokens]` | The theme's own tokens by path, such as a kit's `kit.spacing.1 = "0.25rem"`: a value read as a role's is, or a duration (`"150ms"`), or an alias (`"{corner.control}"`), or a table with `value`, `type` and `description` for what a plain value cannot say (`{ value = [0.25, 1, 0.5, 1], type = "cubicBezier" }`). They join the resolution in every mode and every platform, so every output sees them. A path may not be a core role (`[roles]`), a component token (`[components]`), in the `palette` group, or a token a declared system's base sets (`[system.<name>.roles]`). A table with a `value` and only `value`, `type` and `description` keys is a token; any other table is a group, so a group may have a child named `value`. |
| `[assets]` | The theme's brand assets: named slots, such as `logo`, each an image file (see [Brand assets](theme.md#brand-assets)). |
| `[system.<name>.roles]` | Role paths that design system `<name>` has of its own, such as `md.sys.color.surface-container-lowest` for `material`, set to the same kinds of value. A `[system.<name>]` table, even an empty one, declares the system: see [Design systems](platforms.md#design-systems). |
| `[components]` and `[system.<name>.components]` | Component token paths, such as `comp.button.root.corner` (see [Components](components.md)). |

An old `base` key fails and says to write `foundation` and `theme`.

The default mode has one home: the plain `[palette]`, `[roles]`, `[components]` and `[system.<name>.*]` tables. A mode's tables add to them, so it states only what differs: `[modes.day.palette]` gives day's `ground`, and `[modes.day.roles]` sets the roles that change. A role value `day.ground` is the colour `ground` has in the mode `day`, in every mode (a document cannot alias across its modes). So a snackbar can take the other mode's surface. A `[components]` value with a dot is a known token path first, else another mode's palette colour in the same form.

Every mode has a scheme: the one it states, else the one the base chain declares for a mode of that name (Material declares `light` and `dark`). A mode with neither fails and names the theme's modes and the chain's. The build also checks a mode's scheme against its colours. A light mode whose `color.surface.default` is darker than its `color.text.default` (or a dark one lighter) fails, naming the mode and the `scheme` line to add.

A theme with no `[modes]` has the chain's modes, each with the query of its scheme. So a theme on `material` builds light and dark, and one on `tartan` builds one mode, `default`, which is light.

A `[roles]` path must be a core role, and each value must have the role's type. A misspelled role, or a colour given to a corner, fails and names the role. A design system's own role set under `[roles]` fails and names the table to use.

A `[system.<name>.roles]` path must be one that base `<name>` sets outside the core roles, and `<name>` must be a design system the project has. A core role set there fails and points back to `[roles]`. So does a system's name that aliases a core role, such as `md.sys.color.surface`, and the error names the core role to set. `[system.<name>]` holds only `roles` and `components`.

### Kits

A kit is a foundation plus a theme, published for other projects to use. `theme` names one by its theme.toml's path from the theme's own file (`theme = "../../design/theme.toml"`), or by an installed package that exports `./theme.toml` (`theme = "acme-kit"`). A value that starts with `./` or `../`, or ends in `.toml`, is a path, and an absolute path fails. Any other name is a package. A name that is a foundation, such as `material`, fails and says to write `foundation` instead.

A kit named by path must lie, by its real path, inside the project or the git repository that holds it, so `material/` may start from `../design/theme.toml`. A symlink that leads elsewhere fails. A kit from elsewhere is an installed package. A package resolves from the folder of the file that names it, as an import does. So a package kit's own `theme` is that package's dependency.

A path kit named from inside a package must lie inside that package. The receipt holds each kit's file by its path from the project root.

`theme` may list several, applied in order, later over earlier: `foundation = "material"` with `theme = ["../../brand/theme.toml", "../../design/theme.toml"]` stands on Material, then takes the brand's decisions, then the design's. Each entry's chain joins in turn, and a base two entries share appears once, at its first place, so `neutral` stays the one root. A later kit's tables lie over an earlier one's, and it keeps the earlier kit's default mode. A kit's tables lie over the foundation.

The kit's tables lie under the theme's own, table by table. Each of the theme's tables adds to the kit's and wins a clash. The kit's own `foundation` and `theme` continue the chain, so a kit may start from another kit. The theme keeps its own `name`. The receipt holds each kit's file, so `breacan check` fails when a kit changes.

A theme on a kit takes the kit's modes. It may add tables to them, such as `[modes.day.roles]`, without restating `default` or a mode's `media`. It may add a mode of its own, with its `media`. It keeps the kit's default mode, and naming another default fails.

A kit's tables are the theme's decisions, so the build merges them into the theme's set and its tokens are `setBy: "theme"`. A platform's [blend](blend.md) treats them as the theme's.

### Brand assets

`[assets]` names the images that carry the theme's identity, one per slot. A slot is a name you choose, such as `logo`, `mark`, `favicon` or `texture.grain`. Its value is a path, or a table with `path`, `alt` (the text that stands for the image) and `tile` (`true` for an image that repeats to fill a surface). A slot's name uses letters, digits, `-` and `_`, with dots between its parts, and no part is `path`, `alt` or `tile`.

```toml
[assets]
logo = "assets/logo.svg"
mark = { path = "assets/mark.svg", alt = "The harbour mark" }

[assets.texture]
grain = { path = "assets/grain.png", tile = true }

[modes.night.assets]
logo = "assets/logo-night.svg"
```

A mode's table replaces a slot's file in that mode, and only the file: `alt` and `tile` stay the slot's. A slot needs a file for every mode before one mode replaces it.

A path is read from the theme.toml that writes it, so a kit's paths are read from the kit. The file is an SVG, PNG, WebP or JPG. It must lie where that theme.toml's [kits](theme.md#kits) may lie: inside the project or its git repository, or inside the package for a package's theme. No part of the path may be a symlink, and an absolute path fails. A file that is not there fails too, naming the slot.

A theme takes its kits' slots and replaces them by name. Slots merge as the palette does: the theme's own slot replaces the kit's, and a kit's replacement for a mode still applies in that mode. Replace it under `[modes.<mode>.assets]` too.

The receipt holds each file a slot or a mode names, so `breacan check` fails when one changes. No output copies the files. An output gets them as `ctx.theme.assets` (see [Addons](addons.md)).

### Fonts

`[fonts]` sets the roles `font.body`, `font.display`, `font.mono` and `icon.set` from `body`, `display`, `mono` and `icon`:

```toml
[fonts]
body = ["Google Sans Flex", "Roboto", "sans-serif"]
mono = ["Cascadia Code", "Cascadia Mono", "monospace"]
icon = "Material Symbols Outlined"
```

The faces join the theme's own set, so every mode and every system's family has them. Each type role's face aliases a font role: `body` moves `type.body`, `type.label` and `type.caption`, and `display` moves the others.

A design system's own name that follows a font role follows the theme's face too, such as Material's `md.sys.typescale.*-font`. A theme that sets `body` and not `display` gets `display` aliased to `body`, so one face sets every type role. A face set under `[roles]` fails and names `[fonts]`.

### Text styles

`[roles]` sets a `type.*` role's fields over the value the base chain gives it: `family`, `size`, `weight`, `line-height` and `tracking`, as a table (`type.body = { size = "1rem", weight = 450 }`) or as dotted keys (`type.body.size = "1rem"`). A field left out keeps the base's. `family` is a face of `[fonts]` (`body`, `display` or `mono`), which the style then follows, or a family, or a list of families. `size` and `tracking` are `px` or `rem` lengths, and `weight` a number from 1 to 1000. `line-height` is a ratio, or a length in the size's unit, which the build turns into the ratio.

A mode's `[modes.<mode>.roles]` fields add to the theme's own for that mode.

A design system's own text tokens are set under `[system.<name>.roles]` the same way, part by part. A face there also takes `body`, `display` or `mono`, and a weight takes a number.

### Derived colours

`[derived]` computes colours the palette has no step for, such as tinted containers and the text that reads on them. Each entry is a name and a rule:

| Rule | Gives |
| --- | --- |
| `"<colour>"` | That colour: an alias. |
| `{ tint = "<colour>", over = "<colour>", amount = 0.16 }` | `tint` laid over `over` at the fraction `amount`, as CSS `color-mix(in srgb)` mixes them. |
| `{ best = ["<colour>", …], on = "<colour>" }` | The colour of `best` with the highest contrast on `on`. With a list in `on`, the one whose lowest contrast across them is highest. |
| `{ text = "<colour>", toward = "<colour>", on = ["<colour>", …], ratio = 4.5 }` | `text`, mixed toward `toward` in 1% steps until it reads at `ratio` (default 4.5) on every colour of `on`. A mix that never reaches it fails. |

A rule reads a palette name, a derived name, `<mode>.<name>` (that colour in another mode) or a hex. It also reads a role path the theme sets in `[roles]` or `[system.<name>.roles]`, as the mode sets it. So `tint = "color.accent.default"` follows the theme's accent in each mode.

The build computes each entry after every entry it reads, and otherwise in the table's order, each in every mode before the next. So an entry may read another in any mode (`day.primary-container`), and a kit's entry may read one its theme adds. Entries that read each other fail, naming the cycle.

A `[modes.<mode>.derived]` entry replaces the default mode's entry of that name in that mode, and `[derived]` must give the name. Each derived colour joins its mode's palette, so a role, a token or a component takes it as it takes a palette colour. Outputs see it as `palette.<name>`, with its derivation in its `$description`.

An entry fails, naming itself, on a name the palette has or a colour it cannot read.

### Contrast

The build holds every role pair to the ratio its role's `contrast` gives (see [Roles](theme.md#roles)). A `[contrast.exceptions.<name>]` table lowers one pair's floor, with a reason:

```toml
[contrast.exceptions.secondary-label]
fg = "color.on-accent-2.default"
bg = "color.accent-2.default"
min = 4.3
why = "Day's teal reaches 4.41 with any palette neutral; a filled secondary carries a label, not body text"
```

`fg` must be a role with a `contrast`, `bg` one of the roles it reads on, and `min` below the role's ratio. The pair then fails below `min`, in every mode and every system's family. `breacan review --approve` writes this table (see [Review](commands.md#review)).

An exception with no `why`, or an empty one, is pending: it lowers nothing, so the pair still fails at its own floor. Its problem says the exception waits for a person's approval, and the check fails until one gives the reason. An exception whose pair reads at its floor or above in every mode and family excepts nothing, and fails.

The exception lowers the floor of a drawn component pair of the same roles only while its tokens resolve to the roles' own colours. A component token that draws another colour is held to the role's own ratio, and its failure names the exception it falls outside. The check of a platform's family with its [blend](blend.md) applied takes the exception too.

One pair has one exception. Two for the same `fg` and `bg` fail, naming both, whether one file or a kit and its theme gave them. A theme's exception replaces its kit's of the same name, and `drop = true` alone under a kit exception's name removes it.

A `[[contrast.pairs]]` entry is a pair of colour tokens the theme requires, with `fg`, `bg`, `min` and an optional `why`:

```toml
[[contrast.pairs]]
fg = "color.status.success.default"
bg = "color.surface.default"
min = 4.5
```

The build holds it in every mode and family that has both tokens, as it holds the roles' pairs. A pair of a design system's own tokens is checked in that system's family. A pair that no mode or family has fails, and so does a second entry for the same `fg` and `bg` in one file. A theme's pair replaces its kit's for the same `fg` and `bg`. It may raise the kit's `min` freely.

Lowering it needs a `why`, and the build and check print a line for it, as for an exception, and the receipt lists it under `lowered`. An output gets the pairs as `ctx.theme.pairs`. The check of a platform's family with its [blend](blend.md) applied holds them too.

An exception is never silent. `breacan build` and `breacan check` each print a line per exception, with the floor, the `min`, the lowest ratio the pair reads and where it reads it. The receipt lists each one under `contrast`, and an output gets them as `ctx.theme.contrast`.

`breacan.config.ts` is optional. It exports `defineConfig({ addons, paths, options, platforms })`:

- `addons` lists the addons beyond the built-ins, in order.
- `paths.theme` moves `theme.toml`.
- `paths.version` names the kit's version file, such as `VERSION`. It holds one semantic version, which every generated header names (`from tokyo-mono 0.7.0`), and the receipt holds the file. With no `paths.version` the build reads no version file and the headers name none. A path that cannot be read, or a file with no semantic version, fails and names it.
- `options` maps an addon's name to its options, such as `{ web: { path: "styles" } }`. The core's built-ins are the addon `breacan`, which takes no option. A project whose outputs need no stylesheet leaves `breacan/web` out of `addons`; an output that asks for `web` then fails naming it, unless it asks with [`ifPresent`](addons.md).
- `platforms` sets each platform's blend and the design system it follows, Tartan included. It also switches a platform on or off: see [Blend](blend.md#platforms).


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

The optional families alias `color.accent.*` and `color.on-accent.*` in the tartan base, so a theme's accent fills them until a base or the theme sets them. `color.focus` and `color.text.accent` alias `color.accent.default` there too. Each type role's face aliases a font role, so a theme's font moves every type role that uses it.

A base chain must give every core role a value; a chain that leaves one unset fails and lists the roles. A base that gives a core role another type fails and names the role. The tartan base gives every role a value, so a chain rooted at `tartan` always passes.

### Fill order and mapping tables

A base fills each core role in the fill order:

1. **published:** the design system's own value, from its tokens or its spec.
2. **derived:** a value computed from published values, or an alias of another role.
3. **judged:** a value we chose, where the system has none to derive from.
4. **kept:** no value of its own, so the role keeps the value of the base below.

A base returns its mapping table as `mapping`, keyed by path: one row per core role, and optionally rows for the base's own tokens. A row is `{ source, token?, value?, modes?, cite?, note?, symbols? }`:

- `source` is the fill-order step.
- `token` is the system's own name for the role. Two rows never share a token, so a system's token stands for one role.
- `value` is the value the base gives the role, and `modes` maps a mode name to its value when modes differ.
- `cite` is where the value comes from: a token path or a URL.
- `note` says why: the derivation, the judgment, or why the system has no value.
- `symbols` maps an API to its symbol for the role, such as `{ swiftui: "Color(.systemBackground)" }`.
- `resolved: true` marks a `published` row whose value the system names but does not publish numerically, such as Apple's semantic colours, which the OS resolves at runtime. It needs a `note` saying what the system resolves it to, and the row's `value` is our reading of it. Apple's [Human Interface Guidelines](https://developer.apple.com/design/human-interface-guidelines/color) name its semantic colours and say the system adapts them to appearance and accessibility settings. A coverage count keeps these apart from the numeric published rows.

The core checks the table against the tokens. A row must name a core role or one of the base's own tokens, with one of the four sources. A kept core role must be absent from the base's tokens, and every other row's path must be present. Two rows with the same `token` fail. A base that returns no table passes, and each role it leaves unset is kept.

The tartan base's table is `packages/core/src/tartan.json`, and the base builds its tokens from the rows' values. The `scheme` base returns a table too.
