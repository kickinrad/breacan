<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Bases and platforms

The Material and Apple bases, and how a theme sets a platform's own values.

## The material base

The addon `@breacan/material` in `packages/material` has the `material` base, which starts from `neutral`. It sets the core roles from Material 3's baseline scheme, in the vendored androidx tokens under `material/`. A mode whose scheme is dark builds the dark scheme, and a light one builds the light scheme, whatever the mode is called.

`packages/material/mapping.json` is its mapping table, and it drives the base:

- A published row takes the Material token it names, or its own `value` for a value Material publishes only in its docs.
- A derived row takes its `value`, an alias of another role, or runs its derivation in `packages/material/src/index.ts` on the published values.
- A judged row grows Material's custom colour (`customColor` in material-color-utilities) from our seed. The base cannot see the theme's primary, so the Material outputs harmonize every status colour to it ([the addon's README](../packages/material/README.md#the-material-output-and-the-renderer)).
- A kept row leaves the role to `neutral`.

The base also sets every `md.sys.color.*` role under its own name, and each elevation level's key and ambient shadows as `elevation.shadow.level0` to `level5`. Material defines no token for the shadows, so they take Breacán's name, from material-web.

The base sets each part (`font`, `size`, `weight`, `line-height`, `tracking`) of every `md.sys.typescale.*` style no core role carries, the face as an alias of `font.display` or `font.body`. A part of a carried style, such as `md.sys.typescale.body-large.size`, fails under `[platform.material.roles]` and names the role to set (`type.body.size`). One that a core role takes aliases that role, such as `md.sys.color.surface` to `{color.surface.default}`. The rest hold Material's values, and a theme sets them under `[platform.material.roles]`.

Of the 37 required colour roles, Material publishes 20 (54%), 5 are derived and 12 are judged. Material has no success, warning or info colours, so their 12 roles are judged. It also derives a shadow for each of its 6 elevation levels, from Material's heights and material-web's layers.

`color.text.subtle` is Material's outline, mixed toward on-surface-variant until it reads at 3:1 on each role its contrast lists. `color.text.accent`, `color.text.danger` and `color.focus` alias `color.accent.default`, `color.status.danger.default` and `color.accent-2.default`, since Material colours them primary, error and secondary. `color.scrim` is Material's scrim at its 32% opacity. `font.mono`, the `space.*` scale and `density` are kept.

## The apple base and output

The addon `@breacan/apple` in `packages/apple` has two parts. The `apple` base starts from `neutral` and is marked `platform: true`. The `apple` output names the platform it needs (`platform: "apple"`). A project that lists the addon gets Apple's family with no table of its own (see [Platforms](platforms.md#platforms)).

`packages/apple/mapping.json` is the base's mapping table, with Apple's symbols in each row's `symbols` (`uikit` and `swiftui`), and `packages/apple/src/values.ts` holds the numbers behind it. Apple's colours come from [HIG Color](https://developer.apple.com/design/human-interface-guidelines/color), whose swatch values are the alt text of its images. Its type comes from [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography)'s Large Dynamic Type table and SF Pro's tracking at each size. The 44 pt size comes from [HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility).

Of the 37 required colour roles, 10 are published, 14 are derived, 12 are judged and 1 is kept. Apple names a semantic token for the published ones, and 7 of them are `resolved`. Apple lists no numeric value for these (`systemBackground`, `label`, `separator`, `systemFill`). The system resolves them for the appearance and accessibility settings. The value in the table is our reading of them, as iOS has drawn them, and not checked on a device on iOS 26.

The other 3 (`systemBlue`, `systemRed` and the increased-contrast `systemGray`) are HIG Color's swatches. Of the 17 colour roles Apple has a counterpart for, 10 are published (59%, 7 resolved and 3 numeric). The coverage test holds the count to half. `secondarySystemBackground` has no listed value, so `color.surface.raised` is derived: it takes systemGray6's, which HIG Color lists.

Apple has no status colours of success, warning and info, and no inverse surface and its text. It has no scrim, no tonal container for the tint and for danger, and no focus colour on iOS. Each row says so.

`color.text.subtle` is derived from `tertiaryLabel`, which reads at 1.8:1 on white, mixed toward `label` until it reads at 3:1. `color.text.muted` does the same from `secondaryLabel` (3.4:1) to 4.5:1, and `color.text.accent` and `color.text.danger` start from HIG Color's increased-contrast blue and red. The fills composite `systemFill` and `tertiarySystemFill` over the base surface, since the contrast checks read opaque colours only. `color.on-accent.default` is black, because white on `systemBlue` reads at 3.5:1.

The `apple` output (options `path`, default `ports/apple`, `dial`, `keep` and `take`) writes `index.html` and renders the same page for studio (`render`). It draws each component of the spec in `ios-*` HTML and CSS that imitate SwiftUI's controls.

Each section has the spec's Apple row as data: `data-source` and, for a `published` or `derived` control, `data-source-name`, such as "Segmented control". A `kept` or `none` component draws the spec's design.

It shows the component's states and axes like the web page does, then the 4 screens. They are static specimens: no script, no tab roles, no `aria-pressed` and no dead links. It honours `data-theme` for every mode.

The dial has four levels, `native`, `tinted`, `branded` and `signature`, over seven foundations (colour, type, shape, spacing, motion, elevation, icons). `native` takes Apple's value for each foundation, `tinted` keeps the theme's colour, `branded` keeps its colour, type and shape, and `signature` keeps all. `keep` and `take` move one foundation against the level.

It replaces only a token the base chain gave (`setBy: "base"`) and leaves a token the theme or an input set alone. The value is always Apple's own (a token of the platform family set by the `apple` base). Each replacement appears on the page with the value it had, Apple's value and Apple's symbol from the platform's mapping.

Below `signature` the tint (`color.accent.*`, `color.on-accent.*`, `color.text.accent` and `color.focus`) is left as the theme has it. The core holds the platform family to the roles' contrast floors. After the dial, the output holds the dialled tokens to them too, failing with the pair, the mode and the dial.

The page follows iOS's accessibility settings through their media queries:

- `prefers-contrast: more` swaps each colour the page took from Apple for its increased-contrast swatch from [HIG Color](https://developer.apple.com/design/human-interface-guidelines/color)'s system colours, and the roles derived from it follow. A colour the theme set, and the tint, stay. The output holds these colours to the contrast floors too.
- The segmented control's bar and the alert are Liquid Glass: a translucent surface that blurs what is behind it ([HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)). They turn opaque under `prefers-reduced-transparency: reduce` and `prefers-contrast: more`, and where the browser has no `backdrop-filter`.
- `prefers-reduced-motion: reduce` stops the switch's slide ([HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)).
- Corners are continuous, as SwiftUI's [`RoundedCornerStyle.continuous`](https://developer.apple.com/documentation/swiftui/roundedcornerstyle/continuous), through `corner-shape: squircle` where the browser has it. Elsewhere they are the plain radius.
- Chips are 44 pt tall, iOS's default control size in HIG Accessibility. A segment draws shorter, by eye, as iOS's does, and its hit area reaches 44 pt.


## Platforms

A theme.toml with `[platform.<name>.roles]` or `[platform.<name>.components]` (in a mode's tables too) declares the platform `<name>`. It must be a platform base the project has: a base marked `platform: true`, such as `material` and `apple`.

An output part may also name the platform it needs (`platform: "apple"` on the part). The core resolves that family even when theme.toml has no table for it. A project that adds the output gets the platform's own values with no setup of its own. The theme can declare several at once, since they are not links of one chain.

The build resolves the theme once for itself and once for each platform. The theme's own resolution starts from the base chain it names, as before, and is what `permutations` holds. A platform's resolution is its own document. It starts with the platform base's chain, then adds the theme's chain over it.

That chain leaves out every other platform base, so a theme that starts from `material` gets none of Material's values in Apple's family. The theme's tables follow, with that platform's own tables applied to it alone. So a platform keeps the tokens only it has (`md.sys.*`, Apple's). The theme's and a kit base's values win over what the platform fills in for a core role. A table for `apple` never reaches `material`.

A theme that starts from `material` and declares it gets a platform resolution identical to its own.

Every family has the theme's own modes: the ones it states, or the ones its base chain declares. A platform base is asked for each by its scheme and nothing else. So a one-mode light theme has one mode in every platform's family, whatever modes the platform base could build. A contrast or scheme failure in a family names the platform (`the mode "light" of the platform apple does not hold:`), and so does any other error inside one (`in the platform apple: Missing token alias ...`).

The resolutions reach an output as `ctx.platforms`, by platform name, each `{ permutations, mapping }`. Every resolution is marked `platform`. `mapping` is the platform base's own mapping table (its `resolved` rows and `symbols` included), for an output that writes the platform's own code.

The platforms are separate documents. A modifier cannot read another's contexts (§4.1.5.1), and a platform base's values depend on the mode's scheme. The dial and a platform's layer stay alias-only over what the mode contexts carry (see [Limits](build.md#limits)). `@breacan/react-native` writes them as `themes`: `apple` is `ios` and `material` is `android`, and a declared platform it has no name for is left out with a warning.

A `[tokens]` path that a declared platform's base sets is the platform's to set. A theme that sets it under `[tokens]` fails, pointing to `[platform.<name>.roles]`. A kit base's own tokens stay the theme's to set.
