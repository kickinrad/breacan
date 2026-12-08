<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# The material addon

`packages/material/README.md` says how to use `@breacan/material`. It is checked against the 0.33 binary's kit, and the limits below say what it leaves out.

## The `--md-sys-*` demo

`packages/material/test/md-sys.test.ts` compares two builds of the Tokyo Material kit: the 0.33 binary's, kept in `packages/material/test/fixtures/0.33` (held to its golden digest first), and the core's. The core's build runs on `packages/material/test/fixtures/tokyo-material`. It has the same palettes and roles in the new shape on the `material` base. It compares names and values in both modes.

The same 309 `--md-sys-*` names come out of both. The Web output's stylesheet holds the colours and the type scale parts no role carries. `md-sys` writes the rest, and the type scale parts too. 255 of them have the same value in Night and Day. Every type scale, shape, motion, state and elevation value agrees except the faces.

The old dtcg output's `md.sys` type scale, shape, motion, state and elevation tokens also match name for name and value for value. The faces are the exception. `md-sys-differences.json` lists the 54 that differ, each with one of three reasons:

- `faces` (30 names, every `--md-sys-typescale-*-font`): the fixture states no `[fonts]` for the kit's faces (`Google Sans Flex, Roboto, sans-serif`), so the fixture's type scale takes the font roles' `Roboto, sans-serif`.
- `kit-derived` (20 colours): the 0.x CLI derived the kit's containers, fixed colours and their on-colours from its palette (`[derived]`). The fixture states none, so they hold Material's baseline. A theme sets one under `[system.material.roles]`, or its core role under `[roles]`.
- `contrast` (4 colours: Day's `secondary`, `tertiary`, `on-secondary` and `surface-dim`): the kit passed Day's teal and purple at 4.3:1 under a contrast exception. It held a `#d1d1d1` sunken surface. The fixture states no contrast exception, and the core holds every accent to 4.5:1 under its on-colour and 3:1 on each surface. So the fixture darkens Day's teal and purple and leaves Day's sunken surface at Material's value.

## Limits

- The fixture states no `[fonts]`, `[tokens]` or `[derived]`. The `faces` and `kit-derived` differences go when it states them.
- A name that differs between modes is in `md-sys.css` as each other mode's `@media` block and each mode's `[data-theme]` pin, as the Web output's stylesheet writes modes. It is also in `md-sys.<mode>.tokens.json`, which holds that mode's names that differ. A name that reads a role's variable, such as `var(--corner-control)`, needs no pin, since the variable follows the mode.
- The base publishes lengths only. Material's slider geometry is expressive (a 16px track and a 4×44 handle). The spec's 4px track and round thumb do not fit it, so the slider publishes its corners only. The dialog's elevation (Material level 3) has no core role, so the dialog keeps `elevation.overlay`.
- The button's padding, gap and the list item's padding already equal Material's (`space.md`, `space.xs`), so the base sets none of them.
- Material 3 has no `md.sys.color` roles beyond the vendored baseline plus `shadow`, which the vendored files lack (`PaletteTokens.Neutral0` in androidx's `ColorDarkTokens.kt` and `ColorLightTokens.kt`).
- `md.sys.state.focus-indicator.thickness` and `.outer-offset` (3px and 2px) come from Google's material-web library tokens, which the vendored androidx files lack. So do the elevation shadows (`elevation/internal/_elevation.scss`), which the base derives as `elevation.shadow.level0` to `level5`: androidx draws elevation natively and publishes heights only. Their DTCG values hold the base's shadow colour, since DTCG cannot give a reference an opacity. The renderer draws them from `--md-sys-color-shadow`, so a theme's override reaches what it draws but not those values. A spring's `easing` and `settle` are in the CSS only, since DTCG has no type for them.
- The renderer adds the Material 3 anatomy of a handful of components. It does not draw the switch handle's icon, the pressed handle growth, the slider's expressive handle or the list item's selected shape. Its text field floats the label on the outline always, not only when the field has focus or a value.
- The renderer writes its own role variables from the Material family (`variables` in `render.ts`), since the Web output's stylesheet holds the theme's own resolution. It repeats that stylesheet's layout of `:root`, `@media` and `[data-theme]` blocks, so a change there needs the same change here.
- The renderer edits the core web renderer's page (it inserts the stylesheet layer and each section's source data). A change to that page's markup fails the material test until the renderer follows.
- The vendored tokens are copied into the package (`packages/material/material.tokens.json`) by `scripts/vendor-m3.mjs`, so the package ships without the repo's `material/` folder. The test holds the copy equal.
- The `md-sys` and `material` outputs' options are named `sysPath` and `webPath`, since an addon's parts share one options block. A shared name would give both parts one folder.
