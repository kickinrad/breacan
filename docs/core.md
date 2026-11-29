<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# The core

The package `breacan` in `packages/core` builds `theme.toml` into files through addons. This page is reference for addon authors and for anyone reading the core. The 0.x binary in `src/` and `bin/` is a separate CLI, described by the other pages here.

## Project files

A project's root is the nearest folder, from the cwd up, that holds `breacan.config.ts` or `theme.toml`. The commands run with the cwd at the root.

`theme.toml` holds six keys:

| Key | Holds |
| --- | --- |
| `name` | The theme's name, used in each generated header. The default is `theme`. |
| `base` | The base the theme starts from. The default is `neutral`, the core's built-in base. |
| `[palette]` | Named raw colours, each a `#rrggbb` hex. |
| `[roles]` | Core role paths, such as `color.surface.default`, set to a palette name, a hex, a `px` or `rem` length, or a number. |
| `[platform.<name>.roles]` | Role paths that base `<name>` has of its own, such as `md.sys.color.surface-container-lowest` for `material`, set to the same kinds of value. |
| `[components]` and `[platform.<name>.components]` | Component token paths, such as `comp.button.root.corner` (see Components). |

A `[roles]` path must be a core role, and each value must have the role's type. A misspelled role, or a colour given to a corner, fails and names the role. A platform's own role set under `[roles]` fails and names the table to use.

A `[platform.<name>.roles]` path must be one that base `<name>` sets outside the core roles, and `<name>` must be a base in the theme's chain. A core role set there fails and points back to `[roles]`. So does a platform name that aliases a core role, such as `md.sys.color.surface`, and the error names the core role to set. `[platform.<name>]` holds only `roles` and `components`.

`breacan.config.ts` is optional. It exports `defineConfig({ addons, paths, options })`:

- `addons` lists the addons beyond the built-ins, in order.
- `paths.theme` moves `theme.toml`.
- `options` maps an addon's name to its options, such as `{ breacan: { path: "styles/tokens.css" } }`. The core's built-ins are the addon `breacan`.

## Commands

`breacan` with no command, or with `--help`, lists the commands of the project's addons, and `breacan <command> --help` lists a command's options. Outside a project both list the core's. A command takes its options as flags, and every prompt has a flag, so a script never waits for an answer. An unknown flag fails and lists the known ones.

| Command | Does |
| --- | --- |
| `init` | Sets up the current folder, which has no project yet. |
| `add <addon>` | Installs an addon and wires it into `breacan.config.ts`. |
| `build` | Builds every output, writes `breacan.receipt.json` and prints a line for each file it writes, the receipt last. |
| `check` | Fails when a file differs from the receipt. |
| `lint` | Flags hand-typed values, and breaches of a data rules file (see Lint). |

`breacan init` takes `--name` (default: the folder's name), `--seed` (a hex that the `scheme` base grows the colours from; with none the theme starts from `neutral`), `--addons` (comma-separated, default `studio,design-md`, or `none`) and `--yes` (take every default; with no terminal to ask on, a prompt takes its default as `--yes` does). It refuses a folder that already holds `theme.toml` or `breacan.config.ts`, or a file its first build would write (the receipt, the css file and the two DTCG files), naming each, before it installs anything. It prints a line for each file it writes, `package.json` and the lockfile included. It installs `breacan` and the addons as dev dependencies with `bun add`, which makes a `package.json` where there is none. It writes `theme.toml` and a `breacan.config.ts` that lists `scheme` (with a seed), `dtcg` and the addons, then builds in a new process, so it needs no more than `breacan check` does.

`breacan add <addon>` takes the short name of an official addon, such as `tailwind` for `@breacan/tailwind`, a community package (`breacan-foo` or `@author/breacan-foo`), or `scheme` or `dtcg`, which the core ships and need no install. It installs the package with `bun add -d`, imports the addon in `breacan.config.ts` (made if there is none) and lists it in `addons`, as magicast edits it, so the rest of the file stays as written. It builds in a new process. When the build refuses, such as for a misspelled option, the config goes back as it was, or is removed if `add` made it. `--option name=value` sets an option of the addon, repeated for each; a boolean takes `true` or `false` and a number a number. An option the addon requires and the flags leave out is asked for, and without a terminal it fails naming the flag.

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

The core checks the table against the tokens. A row must name a core role or one of the base's own tokens, with one of the four sources. A kept core role must be absent from the base's tokens, and every other row's path must be present. Two rows with the same `token` fail. A base that returns no table passes, and each role it leaves unset is kept.

The neutral base's table is `packages/core/src/neutral.json`, and the base builds its tokens from the rows' values. The `scheme` base returns a table too.

## Addons and parts

An addon is `{ name, contract, parts }`. `defineAddon` stamps `contract: 1`, and the core refuses an addon written for another contract, naming it. An addon with no `contract` reads as 1.

Each part has a `kind` and a `name`. A part's name is unique across all the project's addons, whatever the kind. Write a part with `defineInput`, `defineBase`, `defineOutput` or `defineCommand` to get its options typed from its schema.

| Kind | Method | Gets | Returns |
| --- | --- | --- | --- |
| `input` | `load` | `options` and the helpers `read`, `log` and `warn` | `{ palette?, tokens? }` |
| `base` | `tokens` | `options`, `mode`, `platform`, and the helpers `read`, `log` and `warn` | `{ tokens, modes?, mapping? }`, `mapping` being its mapping table |
| `output` | `write` | `theme: { name }`, `permutations`, `options`, the helpers, and `output(name)` | The files to write, as `{ path, content }` |
| `command` | `run` | `root`, `args`, `options`, `build()`, `check()`, `tokens()` and `parts(kind)` | Nothing; it throws to fail |

An input reads a starting point from outside the theme, such as an image or a live site. Every input of the project runs first, before the bases. Its `palette` is named `#rrggbb` colours that join the theme's `[palette]` beneath its own, so a role can name them (`"color.accent.default" = "image-1"`); the theme's own name wins a clash. Its `tokens` are a token tree of primitives that join the resolution as a set named after the part, after the bases and before the theme. An input's name cannot be a base's or `theme`.

Any part may also carry `rules`, which `breacan lint` adds to its own (see Lint). A base's `base` names the base it starts from in turn. A command has a one-line `summary` for `--help`.

`permutations` lists each resolution of the theme's resolver document, as `{ input, tokens, components }`. `components` holds the component tokens (`comp.*`, see Components) apart from `tokens`, so an output that draws no components never sees them, and the renderers read them there. Each token has a `path`, `segments`, a `type` and a `value` typed by that type, with every alias resolved. The `breacan/css` export turns a token into CSS: `cssVar(token)` gives `--color-surface-default`, and `cssValue(token)` gives `#fbf7f0`.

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

The built-ins are the `neutral` base, which gives every core role a value, the `css` output (option `path`, default `src/styles/tokens.css`), and the `build` and `check` commands.

### Colour helpers

`breacan/color` exports the colour helpers an addon needs, over `#rrggbb` strings: `contrast`, `luminance`, `mix`, `bestOn`, `textSafe`, `stateLayer`, `hsl`, `rgb`, `srgb` (a hex as a DTCG colour value) and `byPath`.

### Addons the core ships

Three addons live in the core and a project lists them, as it lists any addon: `import scheme from "breacan/scheme"`, `import dtcg from "breacan/dtcg"` and `import web from "breacan/web"`.

- `scheme` is a base that starts from `neutral`. Its options are `seed` (a hex that Material's tonal-spot scheme grows the four colour roles from), `file` (a Base16, Base24 or iTerm2 scheme file; give it or a seed) and `dark` (with a seed, make the dark scheme). A file also writes `scheme.palette.base00` to `base17` and `scheme.ansi.0` to `15`.
- `dtcg` is an output with the option `path`, default `ports/tokens`. It writes `<name>.tokens.json`, the resolved tokens as DTCG 2025.10, and `<name>.resolver.json`, a resolver over it. The bytes match the 0.x dtcg output's for the same tokens.
- `web` is the web renderer, an output with the option `path`, default `ports/web` (see Components).

Two inputs ship as separate packages. `@breacan/image` takes `file` and gives the palette names `image-1` to `image-3`. `@breacan/website` takes `url` and `snapshot` (default `design/site.json`), gives `site-1` to `site-3` and the `site.*` primitives, and adds the command `breacan site`. An addon's options are keyed by its package name, such as `options: { "@breacan/image": { file: "logo.png" } }`.

## The material base

The addon `@breacan/material` in `packages/material` has the `material` base, which starts from `neutral`. It sets the core roles from Material 3's baseline scheme, in the vendored androidx tokens under `material/`. The `dark` mode builds the dark scheme, and any other mode builds the light one.

`packages/material/mapping.json` is its mapping table, and it drives the base:

- A published row takes the Material token it names, or its own `value` for a value Material publishes only in its docs.
- A derived row takes its `value`, an alias of another role, or runs its derivation in `packages/material/src/index.ts` on the published values.
- A judged row grows Material's custom colour (`customColor` in material-color-utilities) from our seed, harmonized to the scheme's primary.
- A kept row leaves the role to `neutral`.

The base also sets every `md.sys.color.*` role under its own name. One that a core role takes aliases that role, such as `md.sys.color.surface` to `{color.surface.default}`. The rest hold Material's values, and a theme sets them under `[platform.material.roles]`.

Of the 37 required colour roles, Material publishes 20 (54%), 5 are derived and 12 are judged. Material has no success, warning or info colours, so their 12 roles are judged.

`color.text.subtle` is Material's outline, mixed toward on-surface-variant until it reads at 3:1 on each role its contrast lists. `color.text.accent`, `color.text.danger` and `color.focus` alias `color.accent.default`, `color.status.danger.default` and `color.accent-2.default`, since Material colours them primary, error and secondary. `color.scrim` is Material's scrim at its 32% opacity. `font.mono`, the `space.*` scale and `density` are kept.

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

### Platforms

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

The component tokens join the theme's resolution as the set `comp`, first, so a base, an input and the theme each override them in turn. `theme.toml`'s `[components]` sets one by its path, to a role or token path (`"corner.full"`), a palette name, or a value as `[roles]` takes one (a hex, a `px` or `rem` length, a number), and the value must have the token's type. A path outside the spec fails, and so does a component token set under `[roles]`. `[platform.<name>.components]` sets a component token base `<name>` has of its own; a spec path there points back to `[components]`.

### The web renderer

`breacan/web` is the web renderer, an addon with one output, `web` (option `path`, default `ports/web`). It writes `components.css` and `index.html`. The page inlines the css output's variables and the stylesheet, and shows every component in its default, each other combination of its axes, each of its own states and each interaction state, then the 4 screens. It opens from disk.

The stylesheet has four layers. The first sets each resolved component token as a variable, such as `--comp-button-root-background`. The second applies each token to its part, under the classes of its combination: `.bc-button` for the default and `.bc-button.bc-button--outlined.bc-button--danger` for a variant, one class per axis value that is not the default. The third is each component's structure, the layout no token names, and the fourth the interaction states. `target` becomes spacing around a part with a visual height or size, which [WCAG 2.2's 2.5.8](https://www.w3.org/TR/WCAG22/#target-size-minimum) counts toward the target, or the minimum height of a part with none. The markup uses real elements: a `button`, an `input` in its `label`, a `select`, a `progress`, a `dialog`, a `fieldset` for a radio group, and `role="switch"` and `role="tab"` where HTML has no element. A dialog's `cancel` action is a text button, `confirm` a filled one and `destructive` a filled danger one.

`renderComponent(name, props, show?)`, `renderScreen(screen)`, `componentCss(tokens)` and `page({ name, variables, tokens })` are exported, so studio can draw the same page. Another platform's renderer copies the shape: read the spec, map each property to the platform's own, and draw each component with the platform's real controls.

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

Before it writes anything, the build checks every output path. It fails, naming the outputs, on a path outside the project root, an input of the build, the receipt, or a path two outputs write. Each output's text files get the generated header, and the build writes the files and `breacan.receipt.json`.

`breacan check` builds in memory and holds the tree to the receipt. It uses the receipt code the 0.x CLI uses (`packages/core/src/receipt.mjs`), so an output edited by hand fails, naming the file.

## Limits

- `init` cannot know the files a default addon writes until it is installed, so it checks only the core's own outputs for a collision. The build refuses a path an input holds, but it replaces an existing file that is neither.
- `add` and `init` call `bun add`, so they need Bun on the PATH, and the registry bun is set to. A failed `add` leaves the package installed and in `package.json`, since only the config is put back.
- `add` takes one addon at a time. A bare `breacan add` fails naming one; task 16 lists the index there.
- `add` and `init` read the addon's default export. An addon that exports its parts another way is wired by hand.
- magicast edits `export default defineConfig({ ... })` or a plain object. Another shape fails with the import line to add by hand, and its answer to `some` on an array is wrong, so `add` spreads the array first.
- A bare `bunx breacan` runs a `breacan` on the PATH first, such as the 0.x binary. `bunx breacan@latest` always asks the registry.
- `scripts/local-registry.mjs` is the way to try the packages before they are on npm: it runs Verdaccio, publishes every workspace package to it from its packed tarball, and proxies the rest to npm. It runs bun with a temporary HOME, no inherited registry, scope or token, and a `@breacan` scope set to its own URL, and it refuses to publish unless `bun publish --dry-run` names localhost or 127.0.0.1. Until a package has an entry point it is published as an addon with no parts, so `init` and `add` wire it and it builds nothing. A package with an entry point is published as it is. Now the stubs are `@breacan/studio` (no `studio` command or page), `@breacan/design-md` (no `DESIGN.md`) and `@breacan/tailwind` (no Tailwind stylesheet).
- An input cannot make roles by itself: it gives palette names and primitives, and a theme (or a later seed-reading base) points roles at them. The 0.x sources grew every role from their seeds through a colour engine.
- An input reads text through `read`. A binary file such as an image goes through `read` only to record it as a build input, then through `Bun.file`.
- `@breacan/website` reads the page with `breacan site`, not on build, so a build never touches the network. It needs Chrome, from `$CHROME`, the PATH or Playwright's download, and it keeps `design/site.json`, which the receipt holds. Its `site.brand` and `site.plain` fonts are primitives, since `[roles]` takes no font value yet.
- A base that returns `modes` fails, and the build passes every base the mode `default`. A build on `material` is light until theme.toml has `[modes]`.
- `[roles]` and `[platform.<name>.roles]` take colours, lengths and numbers only. The `type.*`, `font.*`, `icon.set`, `motion.*` and `elevation.*` roles come from bases until theme.toml has `[fonts]` and `[tokens]`.
- A `[platform.<name>]` table names a base in the theme's chain. A platform output that layers its base in through the dial needs this to widen.
- The mapping check does not hold a row's `cite`, `token` or `value` to the base's tokens. The material coverage test holds the cites and tokens, for that base alone.
- `permutations` holds one entry with an empty `input`, and the `css` output writes only that one, in one `:root` block. Modes and the dial add more.
- The core reads only the resolver documents it writes: references to its own sets with inline sources. Modifiers and file references come with the dial.
- The receipt holds `theme.toml`, `breacan.config.ts` and each file a base reads. It does not hold an addon's own files, so an addon upgrade that changes no output passes `check`.
- `scheme` makes one variant, since bases return no modes yet: a file gives its own, and a seed gives the one `dark` picks. The 0.x source took a light and a dark file together. It sets four roles and returns no mapping table, so every other role is kept from `neutral`.
- `dtcg` writes the one permutation, so it has no mode or platform files yet. Those come with modes and the dial.
- `ctx.log` and `ctx.warn` print straight to the console, so `breacan check` prints them too. An output that logs is noisy on every check.
- `ctx.output` returns another output's files before their path check, so it can hand back a path the build then refuses for the other output. The path check runs after every output has run, so a file any output read is an input.
- `@breacan/material` reads the vendored tokens from the repo's `material/` folder, outside its package, so it cannot publish until it carries them. It sets Material's platform roles for colour only; `md.sys.*` names for type, shape and motion come with the Material output.
- The status seeds (`#1a7f37`, `#9a6700`, `#0969da`) and most neutral values are our judgment, marked `judged`. The neutral colours follow GitHub Primer's light theme.
- shortcut: `elevation.*` is a height and `state.*` a state-layer opacity, which are Material's models. Revisit both when the Apple or Fluent base needs shadows or another state model.
- shortcut: `type.title` sits above `type.heading` in size, as a page title over a section heading. Revisit the order when a platform base's scale disagrees, such as Apple's title and headline.
- shortcut: a theme has one linear base chain, so one `theme.toml` cannot hold both `[platform.material.roles]` and `[platform.apple.roles]`. Revisit it in task 18, when Boombox builds on both.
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
- `components.css` writes each component token's resolved value, not a `var()` of its role, so a component follows a mode only once the renderer writes one block per mode. The core's modes work (task 8) takes this, with components joining the per-mode layer.
- The build's contrast check reads opaque colours only: a component colour with alpha is not checked.
- The web page has one scheme, since the css output writes one `:root` block until `[modes]`.
- The core ships its TypeScript source and runs on Bun only. Its sources use the `Bun` global, so a typecheck needs Bun's type definitions.
