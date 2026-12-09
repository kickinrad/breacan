<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# The golden harness

`tests/kits.test.ts` builds three frozen kits, Tokyo Mono, Tokyo Material and Boombox, with the core, and holds each addon's files to a golden. Each addon proves itself against its own golden.

## Goldens

`tests/kits/golden/<addon>.json` maps kit → output path → sha256, as the 0.33 binary built them. They are data: nothing rewrites them. The Tokyo goldens are frozen at d0d1c10. Boombox's moved once, when 09d8393 renamed the generated header; only that line of each file differs.

`tests/kits/golden/new/<addon>.json` holds a kit's files where the core's bytes differ from the frozen golden, and the PR that adds one says why. A kit with no entry there must match the old golden byte for byte, and so must any path with no reason. `MOVES` in `tests/golden.ts` lists each new digest that differs from a frozen one, with its reason. A test fails for any other.

The `template`, `obsidian` and `mealie` goldens have no new entry. So tokyo-mono's `ports/` files are held to the old bytes, header version included (the core reads the version from `VERSION`).

An addon's name is the name of its output part. `tests/golden.ts` (`owner`) says which addon a path belongs to, and a path that belongs to no addon fails the build.

## Running it

- `bun test tests/kits.test.ts` builds each kit with the core.
- The core runs the addons it has an output part for and skips the rest, naming each: `the new core has no "dtcg" output yet`. A task that ports an output removes its skip by adding the part.
- `bun scripts/golden.mjs [kit...]` rewrites `golden/new/` and prints each digest that moved. It writes only the kits whose bytes differ from the frozen golden.
- Boombox runs when `BOOMBOX_DESIGN` names a checkout of boombox-design's `pre-breacan` tag. Make one with `git archive pre-breacan | tar -x -C "$(mktemp -d)"`.

## Fixture inputs

Each Tokyo kit holds its project: `theme.toml` and, for Tokyo Material, `breacan.config.ts` and the `design/` files its config names. Tokyo Material states `foundation = "material"`, and its config lists the material addon's base alone, so it writes no Material web files. Boombox's inputs stay private, so the harness migrates them each run: `tests/migrate-theme.ts` makes its `theme.toml` from `design/theme.toml`.

## Limits

- The Tokyo fixtures' `theme.toml` files state a palette, `[modes]` and `[roles]`, and no `[fonts]`, `[tokens]` or `[derived]`. A change that adds a section to the core extends `tests/migrate-theme.ts` and the fixtures.
- The core's `css` golden is the neutral stylesheet: every core role, with the kit's palette and roles over it. Tokyo Material's and Boombox's differ from the old ones until the Material addon's output covers them.
- The core builds `src/styles/tokens.css` for a kit whose config sets no css path, since `css` is a built-in. Tokyo Mono's is in `golden/new/css.json`, its only entry, because it has no old golden.
- A test per kit fails when a build writes a path no addon owns, or an addon with no golden for the kit. Each addon's test compares the whole built map, not only the golden's paths.
- A fixture's theme.toml files are a copy. The core's studio and addons read them, but nothing checks they stay equal to the kits' own repositories.
- Boombox's migrated theme keeps its night and day modes (`tests/migrate-theme.ts`). So the core's `css` file for it now holds a `@media (prefers-color-scheme: light)` block, and its digest in `golden/new/css.json` moved for that reason.
- The core holds a theme to its scheme and its contrast in every mode, and Tartan has dark values, so the fixtures say so. The theme.toml of tokyo-material states `[modes] default = "night"` and `scheme = "dark"`. The migrated Boombox theme maps `color.text.accent`, `color.focus` and `color.on-accent.default` as well as its four neutral roles. This is because its orange is a fill and not a day-time text colour. Every new-core stylesheet moved for `color-scheme` (and the `[data-theme]` pins, for Boombox), and tokyo-material's dtcg tokens for Tartan's dark values.
- `design-md` and the coding-agent skill folder describe the default mode only, since a DESIGN.md holds one set of colours. Its Claude Design files show a theme per mode. Tokyo Material, the only kit that builds them, states `[modes] default = "night"`.
- The rules file's `usage` records read CSS blocks one at a time. So they miss a background set in another rule or by a class, and CSS-in-JS. A `variables` record flags a name in a namespace the theme owns, such as `--space-gutter`, that the consumer meant as its own, unless the line says `lint: own <why>`.
- `design-md` writes a component for each colour pair the spec draws in a resting state, 92 for the neutral roles. Every colour is referenced, so the lint has no orphan warning.
- `@breacan/claude` groups Claude Design's components under card names from a table in the addon. A component the spec adds fails the build until its group is in the table.
- `design-md` and `@breacan/claude` write their own generated-header line where the core's `stamp` cannot place it. These are inside DESIGN.md's front matter and after the first line of a `tokens.css` or preview. They match the core's wording by hand, because the core exports no header helper.
- The core's `tailwind` and `react-native` goldens (`golden/new/`) are the neutral roles, with no Material names. Tailwind's old golden names `md.sys.*` variables. React Native's is Boombox's `boombox-design.*` and `md.*` tokens (417 values for night, 2541 for day) and 15 Material text styles. The core has 91 values per mode and 6 text styles, in `tokens.ios.ts` and `tokens.android.ts`, where the old golden is one `tokens.ts`. The Material addon brings the old names back, and the new entries are then removed where the bytes match. Each is in `MOVES` with its reason.
