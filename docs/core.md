<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# The core

The package `breacan` in `packages/core` builds `theme.toml` into files through addons. This page is reference for addon authors and for anyone reading the core. The 0.x binary in `src/` and `bin/` is a separate CLI, described by the other pages here.

## Project files

A project's root is the nearest folder, from the cwd up, that holds `breacan.config.ts` or `theme.toml`. The commands run with the cwd at the root.

`theme.toml` holds five keys:

| Key | Holds |
| --- | --- |
| `name` | The theme's name, used in each generated header. The default is `theme`. |
| `base` | The base the theme starts from. The default is `neutral`, the core's built-in base. |
| `[palette]` | Named raw colours, each a `#rrggbb` hex. |
| `[roles]` | Core role paths, such as `color.surface.default`, set to a palette name, a hex, a `px` or `rem` length, or a number. |
| `[platform.<name>.roles]` | Role paths that base `<name>` has of its own, such as `md.sys.color.surface-container-lowest` for `material`, set to the same kinds of value. |

A `[roles]` path must be a core role, and each value must have the role's type. A misspelled role, or a colour given to a corner, fails and names the role. A platform's own role set under `[roles]` fails and names the table to use.

A `[platform.<name>.roles]` path must be one that base `<name>` sets outside the core roles, and `<name>` must be a base in the theme's chain. A core role set there fails and points back to `[roles]`. So does a platform name that aliases a core role, such as `md.sys.color.surface`, and the error names the core role to set. `[platform.<name>]` holds only `roles`.

`breacan.config.ts` is optional. It exports `defineConfig({ addons, paths, options })`:

- `addons` lists the addons beyond the built-ins, in order.
- `paths.theme` moves `theme.toml`.
- `options` maps an addon's name to its options, such as `{ breacan: { path: "styles/tokens.css" } }`. The core's built-ins are the addon `breacan`.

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

`permutations` lists each resolution of the theme's resolver document, as `{ input, tokens }`. Each token has a `path`, `segments`, a `type` and a `value` typed by that type, with every alias resolved. The `breacan/css` export turns a token into CSS: `cssVar(token)` gives `--color-surface-default`, and `cssValue(token)` gives `#fbf7f0`.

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

`packages/core/src/components.json` is the component spec: the one description of each component and screen that every platform's renderer draws. `breacan/components` exports it as `SPEC`, with `componentTokens()`, `componentTree()` (the tokens as a DTCG tree of role aliases) and `problems(spec)`, which the core runs on load.

A component has a `job`, its `parts`, and an `example` for the gallery. Each part sets a few properties, each naming the core role it uses:

| Property | Role family |
| --- | --- |
| `background`, `color`, `border-color` | `color.*`, or `transparent` |
| `corner` | `corner.*` |
| `padding-block`, `padding-inline`, `gap` | `space.*` |
| `min-height`, `size` | `size.*` or `space.*` |
| `type` | `type.*` |
| `elevation` | `elevation.*` |

Its tokens are `comp.<component>.<part>.<property>`, such as `comp.button.root.background`. A component's `variants` step its emphasis down, and each is the component `<component>-<variant>`: `comp.button-outlined.root.border-color`. Its `when` holds its own states, such as `checked`, `selected` and `invalid`, and a state prefixes the property: `comp.checkbox.indicator.checked-background`. `interactive` names the part the interaction states act on. Those states are the same for every component: hover and pressed lay the content colour over the fill at `state.hover` and `state.pressed`, focus draws a ring in `color.focus`, and disabled fades to `state.disabled`.

Part names follow Open UI where it names them: the customizable select's `button`, `picker`, `picker-icon` and `option`; the slider's `track`, `fill` and `handle`; the switch's `track` and `thumb`; and the radio's `indicator` and `checked-indicator`. The tabs take ARIA's `tablist`, `tab` and `tabpanel`. Every other part name is ours.

The 15 components are button, icon button, text field, select, checkbox, radio, switch, slider, chip, tabs, card, list item, dialog, alert and progress. They cover a form's controls (text, choice, toggle and range), the containers (card, list item and dialog), navigation (tabs) and feedback (alert and progress), and Material and Apple each have a native control for every one. Menu and tooltip wait for anchored popovers, avatar is a list item's `leading` part, and a navigation bar is tabs at a screen's edge.

The 4 screens are `sign-in`, `settings`, `list-detail` and `dashboard`. A screen's `layout` is a tree of nodes: a component with its content, or a `stack`, `row`, `grid`, `split`, `center`, `list` or `group` of more nodes. A card holds its `children`.

A text colour in the spec must be a role with a contrast pair, and on a part's own background it must be a pair the role data lists: `color.on-accent.default` on `color.accent.default`, never `color.text.default` on it.

### The web renderer

`breacan/web` is the web renderer, an addon with one output, `web` (option `path`, default `ports/web`). It writes `components.css` and `index.html`. The page inlines the css output's variables and the stylesheet, and shows every component in its default, each variant, each of its own states and each interaction state, then the 4 screens. It opens from disk.

The stylesheet has three layers. The first sets each component token as a custom property aliasing its role's: `--comp-button-root-background: var(--color-accent-default)`. The second applies each token to its part by the property table, one class deep, so `.bc-button` for a root and `.bc-select__button` for a part. The third is each component's structure, the geometry no role names, and the interaction states. The markup uses real elements: a `button`, an `input` in its `label`, a `select`, a `progress`, a `dialog`, and `role="switch"` and `role="tab"` where HTML has no element.

`renderComponent(name, content, show?)`, `renderScreen(layout)`, `componentCss(spec)` and `page({ name, variables })` are exported, so studio can draw the same page. Another platform's renderer copies the shape: read the spec, map each property to the platform's own, and draw each component with the platform's real controls.

## Lint

`breacan lint [<path>…]` flags a value hand-typed in source that the theme defines, one `path:line: rule: value` line per finding, and exits 1 when it finds any. With no path it reads the project root. It reads a file with one of the extensions `.css`, `.scss`, `.yaml`, `.yml`, `.py`, `.js`, `.mjs`, `.ts`, `.jinja`, `.html`, `.kt`, `.kts`, `.astro`, `.tsx`, `.jsx`, `.vue` and `.svelte`, and skips hidden folders, `node_modules` and generated files. The built-in rules are colour, motion, type size, radius, spacing and z-index. A line with `lint: own <why>` and a reason is a deliberate local value and passes.

An addon adds rules with a `rules` list on any of its parts: `{ name, extensions?, check(text, file) }`. `check` reads the whole file and returns each value to flag as `{ index, value }`, where `index` is its offset in the text. Without `extensions` a rule reads every linted file. The rules field is the smaller hook: a new part kind would touch kind validation, `parts()` and the help listing, and a rule needs no options of its own.

## Build and check

`breacan build` compiles the theme over its base chain into a [DTCG 2025.10 resolver document](https://www.designtokens.org/tr/2025.10/resolver/). Each base is one set, root first, then each input's tokens, and the theme's palette and roles are the last set, named `theme`. The core resolves that document and runs every output part.

Before it writes anything, the build checks every output path. It fails, naming the outputs, on a path outside the project root, an input of the build, the receipt, or a path two outputs write. Each output's text files get the generated header, and the build writes the files and `breacan.receipt.json`.

`breacan check` builds in memory and holds the tree to the receipt. It uses the receipt code the 0.x CLI uses (`packages/core/src/receipt.mjs`), so an output edited by hand fails, naming the file.

## Limits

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
- The rules file (`breacan.rules.json`) checks of 0.x lint, such as unknown kit variables and emoji icons, are not ported; the `agent-plugin` addon brings them as rules.
- `breacan lint` runs from the project root, so a path is relative to the root, not the folder it was typed in.
- Component tokens do not join the theme's resolution, so `dtcg` does not write them and `theme.toml` cannot set one. A platform output that needs a different role for a part waits for them to join, with `[components]` or `[platform.<name>.components]`.
- A variant and a state do not combine: there is no `comp.button-outlined.root.pressed-background`. The interaction states need none, since they lay a state layer over whatever fill the part has.
- shortcut: the property table has no border width, track height or icon size: the web renderer's structure keeps them as `px` literals (the switch's 52 by 32, a 1px border, a 6px slider track). Add a property when a platform base needs another value.
- The select's `picker` and `option` parts draw only where `appearance: base-select` works (Chromium 135 and later); elsewhere the browser's own picker shows. The page cannot show an open picker.
- The slider's `fill` reads `--value`, which the markup sets inline; a page that moves the slider by script sets it too. Firefox draws the fill natively.
- The page shows hover, pressed and focus through `.is-hover`, `.is-pressed` and `.is-focus` classes beside the real pseudo-classes, so a static page can show them. The slider's handle shows no hover or pressed layer.
- The contrast test holds the spec to the role data's pairs and the fixture theme's colours to their ratios. It does not check a colour on a `transparent` part against the surface it lands on; the role's own pairs cover the surfaces.
- The web page has one scheme, since the css output writes one `:root` block until `[modes]`.
- The core ships its TypeScript source and runs on Bun only. Its sources use the `Bun` global, so a typecheck needs Bun's type definitions.
