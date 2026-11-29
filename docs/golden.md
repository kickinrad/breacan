<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# The golden harness

`tests/kits.test.ts` builds three frozen kits, Tokyo Mono, Tokyo Material and Boombox, with the old CLI and the new core, and holds each addon's files to a golden. Each addon task proves itself against its own golden.

## Goldens

`tests/kits/golden/<addon>.json` maps kit → output path → sha256, as the old CLI builds them. The Tokyo goldens are frozen at d0d1c10. Boombox's moved once, when 09d8393 renamed the generated header from "kumiko" to "Breacán"; only that line of each file differs.

`tests/kits/golden/new/<addon>.json` holds a kit's files where the new core's bytes differ from the old golden, and the PR that adds one says why. A kit with no entry there must match the old golden byte for byte. That is how tokyo-mono's `ports/` files are held: the `template`, `obsidian` and `mealie` goldens have no new entry, so each must stay identical when the new core builds them.

An addon's name is the name of its output part. `tests/golden.ts` (`owner`) says which addon owns a path, and a path no addon owns fails the old CLI's build. The old modules `beer` and `playground` have goldens until task 19 deletes them, and the old `plugin` module is the addon `agent-plugin`.

## Running it

- `bun test tests/kits.test.ts` runs both CLIs. `GOLDEN_CLI=old` or `GOLDEN_CLI=new` runs one. `BREACAN_BIN=dist/breacan` points the old CLI at the compiled binary.
- The new core runs the addons it has an output part for and skips the rest, naming each: `the new core has no "dtcg" output yet`. A task that ports an output removes its skip by adding the part.
- `bun scripts/golden.mjs --cli old|new [kit...]` rewrites goldens and prints each digest that moved. `--cli new` writes only the kits whose bytes differ from the old golden.
- Boombox runs when `BOOMBOX_DESIGN` names a checkout of boombox-design's `pre-breacan` tag. Make one with `git archive pre-breacan | tar -x -C "$(mktemp -d)"`.

## Fixture inputs

Each Tokyo kit holds its old inputs (`breacan.config.mjs`, `design/`) beside the new project: `theme.toml` and, for Tokyo Material, `breacan.config.ts`. Each CLI gets a copy without the other's root files. Boombox's inputs stay private, so the harness migrates them each run: the tag's `kumiko.config.mjs` becomes the old config (`targets` renamed `modules`, `storybook` dropped), and `tests/migrate-theme.ts` makes its `theme.toml` from `design/theme.toml`.

## The agent addons' shadow list

`design-md`, `claude-design` and `agent-plugin` write neutral role names (`--color-accent-default`, not `--md-sys-color-primary`) and describe the component spec, so most of their files differ from the old golden. Tokyo Material is the only kit that builds them. Each path in `golden/new/` has one reason below.

| Addon | Paths | Reason |
| --- | --- | --- |
| design-md | `DESIGN.md` | New: the old CLI wrote none for this kit. |
| agent-plugin | `references/DESIGN.md` | New: the plugin always carries the design-md output now; the old plugin did so only for a kit on the Material role contract. |
| agent-plugin | `.claude-plugin/plugin.json` | The `material-3` keyword is gone, since the kit's theme starts from the neutral base until the Material addon ports. |
| agent-plugin | `references/index.md`, `references/components.md` | Written from the component spec and its Material and Apple rows, naming the theme `tokyo-material` (the new theme has a name and no title), and listing DESIGN.md beside the rules file. The old table was Beer CSS's specimens. |
| agent-plugin | `references/notes.md`, `references/theme.toml` | The generated header names output `agent-plugin` and has no version, since the new theme has none. The theme.toml copy's header says it is a copy. The bodies are unchanged. |
| agent-plugin | `references/breacan.rules.json` | The rules file is the core's data rules format (`usage`, `variables`, `emoji-icon` records) over the neutral role variables, where the old one named the `--md-sys-*` variables and the kit's own usage. |
| claude-design | `README.md` | The header differs as above, the notes' wording is the same, and the "Exceptions to Material 3" section is gone, since it lists Material tokens the new core's base does not set. |
| claude-design | `components/bundle.js` | The header only: output name and no version. |
| claude-design | `tokens.json`, `tokens.css`, `components/bundle.css` | Neutral role names and values: the colour roles, the type, corner, space and state roles, and one theme. `bundle.css` holds the web renderer's component CSS where the old one held Beer CSS. |
| claude-design | `components/{Button,Card,Checkbox,Chip,Dialog,IconButton,Progress,Radio,Select,Slider,Switch,Tabs,TextField}/` | Drawn by the web renderer from the spec's example and each combination of its variant axes, where the old ones were Beer's markup. The README links the spec's Material and Apple pages. |
| claude-design | `components/Cover/preview.html` | Drawn from the accent roles and the corner roles, with the header's version and output name changed. |
| claude-design | `components/{Banner,ListItem}/` | New: components in the spec that the old specimen list lacked. |
| claude-design | `components/{Badge,BottomAppBar,ButtonGroup,Divider,Expansion,Fab,Icon,List,Media,Menu,NavigationBar,NavigationDrawer,NavigationRail,Overlay,Shape,Snackbar,Table,Textarea,Toolbar,Tooltip,TopAppBar}/` (removed) | The spec has no such component; the old list was Beer's. |

## Limits

- The new-shape `theme.toml` holds the night palette and three of the four neutral roles. The new core has no modes, faces, tokens, derived roles or contrast settings, and `color.on-accent.default` comes from a derived Material role. Each task that adds a section extends `tests/migrate-theme.ts` and the Tokyo fixtures.
- The new core's `css` golden is the neutral stylesheet: every core role, with the kit's palette and three roles over it. Tokyo Material's and Boombox's differ from the old ones until the Material addon ports them.
- The new core builds `src/styles/tokens.css` for a kit whose config sets no css path, since `css` is a built-in. Tokyo Mono's is in `golden/new/css.json`, its only entry, because it has no old golden.
- A test per kit and CLI fails when a build writes a path no addon owns, or an addon with no golden for the kit. Each addon's test compares the whole built map, not only the golden's paths.
- The new core's `dtcg` output writes no mode file yet, so Tokyo Material's `golden/new/dtcg.json` lacks `tokyo-material.day.tokens.json`. Modes bring it back, and the new entry is then removed if the bytes match.
- A fixture's new-shape files are a copy: the new core's studio and addons read them, but nothing checks they stay equal to the old inputs.
- `design-md`, `claude-design` and `agent-plugin` read the first permutation only, until the theme has modes. `claude-design` then shows one theme, `default`.
- The rules file's `usage` records read CSS blocks one at a time, so they miss a background set in another rule or by a class, and CSS-in-JS. A `variables` record flags a name in a namespace the theme owns, such as `--space-gutter`, that the consumer meant as its own, unless the line says `lint: own <why>`.
- `design-md` writes a component for each colour pair the spec draws in a resting state, 92 for the neutral roles, so every colour is referenced and the lint has no orphan warning.
- `claude-design` groups the spec's components under card names from a table in the addon; a component the spec adds fails the build until the table names its group.
- The three addons write their own generated-header line where the core's `stamp` cannot place it (inside DESIGN.md's front matter, after the first line of a `tokens.css` or preview): they match the core's wording by hand, because the core exports no header helper.
