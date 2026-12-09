<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Design systems and their bases

The Material and Apple design systems, and how a theme sets a system's own values.

## The material base

The addon `@breacan/material` in `packages/material` has the `material` base, which starts from `tartan`. It sets the core roles from Material 3's baseline scheme, in the vendored androidx tokens under `material/`. A mode whose scheme is dark builds the dark scheme, and a light one builds the light scheme, whatever the mode is called.

`packages/material/mapping.json` is its mapping table, and it drives the base:

- A published row takes the Material token it names, or its own `value` for a value Material publishes only in its docs.
- A derived row takes its `value`, an alias of another role, or runs its derivation in `packages/material/src/index.ts` on the published values.
- A judged row grows Material's custom colour (`customColor` in material-color-utilities) from our seed. The base cannot see the theme's primary. Material's own web and DTCG files, where Web's [blend](blend.md) takes Material's colour, harmonize every status colour to it ([the addon's README](../packages/material/README.md#harmonized-status-colours)).
- A kept row leaves the role to `tartan`.

The base also sets every `md.sys.color.*` role under its own name, and each elevation level's key and ambient shadows as `elevation.shadow.level0` to `level5`. Material defines no token for the shadows, so they take Breacán's name, from material-web.

The base sets each part (`font`, `size`, `weight`, `line-height`, `tracking`) of every `md.sys.typescale.*` style no core role carries, the face as an alias of `font.display` or `font.body`. A part of a carried style, such as `md.sys.typescale.body-large.size`, fails under `[system.material.roles]` and names the role to set (`type.body.size`). One that a core role takes aliases that role, such as `md.sys.color.surface` to `{color.surface.default}`. The rest hold Material's values, and a theme sets them under `[system.material.roles]`.

Of the 37 required colour roles, Material publishes 20 (54%), 5 are derived and 12 are judged. Material has no success, warning or info colours, so their 12 roles are judged. It also derives a shadow for each of its 6 elevation levels, from Material's heights and material-web's layers.

The base is the addon's only part, so Material writes no file of its own. As a design system it gives the files of a platform that follows it, which the outputs there write ([the addon's README](../packages/material/README.md#what-material-adds-to-the-outputs)). Where Web follows Material, the Web output writes Material's `components.css` in place of Tartan's, and `md-sys.css` beside its stylesheet (`webLayer` and `webFiles`). The DTCG output writes `md-sys.tokens.json` and a file for each other mode's differing names beside the theme's tokens (`dtcgFiles`). Its renderer draws web, iOS and Android in studio. The old `sysPath` and `webPath` options fail, naming the line to remove.

`color.text.subtle` is Material's outline, mixed toward on-surface-variant until it reads at 3:1 on each role its contrast lists. `color.text.accent`, `color.text.danger` and `color.focus` alias `color.accent.default`, `color.status.danger.default` and `color.accent-2.default`, since Material colours them primary, error and secondary. `color.scrim` is Material's scrim at its 32% opacity. `font.mono`, the `space.*` scale and `density` are kept.

## The apple base

The addon `@breacan/apple` in `packages/apple` has one part, the `apple` base. It starts from `tartan`, is marked `system: true` and is the default for `ios`. It writes no files. No output of the addon runs on `ios`, so iOS is on only when `breacan.config.ts` names it, such as `platforms: { ios: "theme" }`, or another installed output runs on it, such as React Native's. A project that lists the addon gets Apple's family with no table of its own (see [Design systems](platforms.md#design-systems)). The base carries Apple's design reference as its `guidance`, which a theme with `foundation = "apple"` shows in DESIGN.md under "From Apple HIG".

`packages/apple/mapping.json` is the base's mapping table, with Apple's symbols in each row's `symbols` (`uikit` and `swiftui`), and `packages/apple/src/values.ts` holds the numbers behind it. Apple's colours come from [HIG Color](https://developer.apple.com/design/human-interface-guidelines/color), whose swatch values are the alt text of its images. Its type comes from [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography)'s Large Dynamic Type table and SF Pro's tracking at each size. The 44 pt size comes from [HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility).

Of the 37 required colour roles, 10 are published, 14 are derived, 12 are judged and 1 is kept. Apple names a semantic token for the published ones, and 7 of them are `resolved`. Apple lists no numeric value for these (`systemBackground`, `label`, `separator`, `systemFill`). The system resolves them for the appearance and accessibility settings. The value in the table is our reading of them, as iOS has drawn them, and not checked on a device on iOS 26.

The other 3 (`systemBlue`, `systemRed` and the increased-contrast `systemGray`) are HIG Color's swatches. Of the 17 colour roles Apple has a counterpart for, 10 are published (59%, 7 resolved and 3 numeric). The coverage test holds the count to half. `secondarySystemBackground` has no listed value, so `color.surface.raised` is derived: it takes systemGray6's, which HIG Color lists.

Apple has no status colours of success, warning and info, and no inverse surface and its text. It has no scrim, no tonal container for the tint and for danger, and no focus colour on iOS. Each row says so.

`color.text.subtle` is derived from `tertiaryLabel`, which reads at 1.8:1 on white, mixed toward `label` until it reads at 3:1. `color.text.muted` does the same from `secondaryLabel` (3.4:1) to 4.5:1, and `color.text.accent` and `color.text.danger` start from HIG Color's increased-contrast blue and red. The fills composite `systemFill` and `tertiarySystemFill` over the base surface, since the contrast checks read opaque colours only. `color.on-accent.default` is black, because white on `systemBlue` reads at 3.5:1.

The base's renderer draws iOS in studio (`render` and `draws: ["ios"]`), and no build writes its page. The page draws each component of the spec in `ios-*` HTML and CSS that imitate SwiftUI's controls. Its stylesheet is the core's `stylesheet()` from `breacan/css`.

The base's check, `@breacan/apple/increased-contrast`, holds the theme's roles to Apple's increased-contrast colours in every mode, as HIG Color asks for "an increased contrast option for each variant". It runs where iOS is on and its blend takes colours from Apple. A theme that fails stops `breacan build` before it writes anything, and fails `breacan check` (see [Checks](addons.md#checks)). The old `path` option fails, naming the line to remove.

Each section has the spec's Apple row as data: `data-source` and, for a `published` or `derived` control, `data-source-name`, such as "Segmented control". A `kept` or `none` component draws the spec's design.

It shows the component's states and axes like the web page does, then the 4 screens. They are static specimens: no script, no tab roles, no `aria-pressed` and no dead links. It honours `data-theme` for every mode.

The page draws the theme at iOS's [blend](blend.md). Each value the blend took from Apple appears on the page with its old value, Apple's value and Apple's symbol.

The page follows iOS's accessibility settings through their media queries:

- `prefers-contrast: more` swaps each colour the page took from Apple for its increased-contrast swatch from [HIG Color](https://developer.apple.com/design/human-interface-guidelines/color)'s system colours, and the roles derived from it follow. A colour the theme kept stays. The base's check holds these colours to the contrast floors too.
- The segmented control's bar and the alert are Liquid Glass: a translucent surface that blurs what is behind it ([HIG Materials](https://developer.apple.com/design/human-interface-guidelines/materials)). They turn opaque under `prefers-reduced-transparency: reduce` and `prefers-contrast: more`, and where the browser has no `backdrop-filter`.
- `prefers-reduced-motion: reduce` stops the switch's slide ([HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)).
- Corners are continuous, as SwiftUI's [`RoundedCornerStyle.continuous`](https://developer.apple.com/documentation/swiftui/roundedcornerstyle/continuous), through `corner-shape: squircle` where the browser has it. Elsewhere they are the plain radius.
- Chips are 44 pt tall, iOS's default control size in HIG Accessibility. A segment draws shorter, by eye, as iOS's does, and its hit area reaches 44 pt.


## Design systems

A design system is a base marked `system: true`, such as `material` and `apple`. Its `defaultFor` names the platforms it is the default for: Apple names `ios`, and Material names `android`. Each platform follows one system, which [Blend](blend.md#platforms) describes.

A theme.toml with `[system.<name>.roles]` or `[system.<name>.components]` (in a mode's tables too) declares the system `<name>`, which must be a design system the project has.

An output part may also name the system it needs (`system: "material"` on the part), and a platform names the system it follows. A system whose base has a renderer is resolved when it draws. The core resolves that family even when theme.toml has no table for it. A project that adds the system gets its own values with no setup of its own. The theme can declare several at once, since they are not links of one chain.

The build resolves the theme once for itself and once for each system. The theme's own resolution starts from the base chain it names, as before, and is what `permutations` holds. A system's resolution is its own document. It starts with the system's chain, then adds the theme's chain over it.

That chain leaves out every other design system, so a theme that starts from `material` gets none of Material's values in Apple's family. The theme's tables follow, with that system's own tables applied to it alone. So a system keeps the tokens only it has (`md.sys.*`, Apple's). The theme's and a kit base's values win over what the system fills in for a core role. A table for `apple` never reaches `material`.

A theme that starts from `material` and declares it gets a system resolution identical to its own.

Every family has the theme's own modes: the ones it states, or the ones its base chain declares. A system's base is asked for each by its scheme and nothing else. So a one-mode light theme has one mode in every system's family, whatever modes the base could build. A contrast or scheme failure in a family names the system (`the mode "light" of the system apple does not hold:`), and so does any other error inside one (`in the system apple: Missing token alias ...`).

The resolutions reach an output as `ctx.systems`, by system name, each `{ permutations, mapping, language }`, where `language` is the system's own values with none of the theme's. Every resolution is marked `platform`, the system's name. `mapping` is the system's own mapping table (its `resolved` rows and `symbols` included), for an output that writes the system's own code. Each platform the output runs on reaches it as `ctx.platforms`, with its [blend](blend.md) applied.

The systems are separate documents. A modifier cannot read another's contexts (§4.1.5.1), and a system's values depend on the mode's scheme. A blend and a system's layer stay alias-only over what the mode contexts carry (see [Limits](build.md#limits)). `@breacan/react-native` writes the family of each of iOS and Android that is on to its own file.

A `[tokens]` path that a declared system's base sets is the system's to set. A theme that sets it under `[tokens]` fails, pointing to `[system.<name>.roles]`. A kit base's own tokens stay the theme's to set.

## Who draws a platform

One core function picks the renderer that draws each platform (`drawerOf` in `packages/core/src/platforms.ts`), and a command reads it as `drawer(platform)`. It walks the chain of the system the platform follows, from the system down to `tartan`. It takes the first base whose own renderer names the platform in `draws`, or whose addon has an output renderer that does. Tartan's renderer is the core's own and draws every platform, so no output need be installed for a platform to be drawn. Naming a platform in `draws` never makes it appear: Material's renderer draws every platform, and Apple's draws iOS. The renderer is told the platform it draws and gets that platform's blend, so Tartan's renderer standing in for iOS draws iOS's values. A standalone system, whose chain does not reach Tartan, is drawn by Tartan's renderer when it has none of its own.
