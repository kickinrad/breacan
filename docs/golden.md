<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# The golden harness

`tests/kits.test.ts` builds three frozen kits, Tokyo Mono, Tokyo Material and Boombox, and holds each build to a golden.

## Goldens

`tests/kits/golden/<output>.json` maps kit → output path → sha256, one file for each output part. A kit's build must match its golden exactly: every output, every path and every byte. A change that moves a byte refreshes the golden, and its pull request says why.

## Running it

- `bun test tests/kits.test.ts` builds each kit and compares.
- `bun scripts/golden.mjs [kit...]` rewrites the goldens and prints each digest that moved.
- Boombox runs when `BOOMBOX_DESIGN` names a checkout of boombox-design's `pre-breacan` tag. Make one with `git archive pre-breacan | tar -x -C "$(mktemp -d)"`.

## Fixture inputs

Each Tokyo kit holds its project: `theme.toml` and, for Tokyo Material, `breacan.config.ts` and the `design/` files its config names. Tokyo Material states `foundation = "material"`, and its config lists the material addon's base alone, so it writes no Material web files. Boombox's inputs stay private, so the harness migrates them each run: `tests/migrate-theme.ts` makes its `theme.toml` from `design/theme.toml`.

## Limits

- The Tokyo fixtures' `theme.toml` files state a palette, `[modes]` and `[roles]`, and no `[fonts]`, `[tokens]` or `[derived]`. A change that adds a section to the core extends `tests/migrate-theme.ts` and the fixtures.
- A fixture's theme.toml files are a copy. The core's studio and addons read them, but nothing checks they stay equal to the kits' own repositories.
- `design-md` and the coding-agent skill folder describe the default mode only, since a DESIGN.md holds one set of colours. Its Claude Design files show a theme per mode. Tokyo Material, the only kit that builds them, states `[modes] default = "night"`.
- The rules file's `usage` records read CSS blocks one at a time. So they miss a background set in another rule or by a class, and CSS-in-JS. A `variables` record flags a name in a namespace the theme owns, such as `--space-gutter`, that the consumer meant as its own, unless the line says `lint: own <why>`.
- `design-md` writes a component for each colour pair the spec draws in a resting state, 92 for the neutral roles. Every colour is referenced, so the lint has no orphan warning.
- `@breacan/claude` groups Claude Design's components under card names from a table in the addon. A component the spec adds fails the build until its group is in the table.
- `design-md` and `@breacan/claude` write their own generated-header line where the core's `stamp` cannot place it. These are inside DESIGN.md's front matter and after the first line of a `tokens.css` or preview. They match the core's wording by hand, because the core exports no header helper.
