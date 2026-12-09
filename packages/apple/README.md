<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/apple

The Breacán apple addon is Apple's Human Interface Guidelines as a design system. It gives a theme Apple's values, draws the component spec as iOS controls in studio, and holds the theme to Apple's increased-contrast colours. It has one part, the `apple` base, and writes no files. List it in `breacan.config.ts` with `addons: [apple]`.

## Install

```sh
bunx breacan add apple
```

## Usage

```ts
import apple from "@breacan/apple";
import { defineConfig } from "breacan";

export default defineConfig({
  addons: [apple],
  platforms: { ios: "tinted" },
});
```

No output of the addon runs on iOS, so iOS is on only when the config names it, as here, or another installed output runs on it, such as React Native's. Without either, studio shows no iOS column and Apple's check does not run.

## The base

Set `foundation = "apple"` in `theme.toml` to stand on Apple's values. The base starts from `tartan`, Tartan's base, and builds a light and a dark mode. It carries Apple's design reference as guidance, which DESIGN.md shows under "From Apple".

`mapping.json` is its mapping table: one row per core role with its source, Apple's UIKit and SwiftUI symbol (`UIColor.systemFill`, `Color(.systemFill)`), a citation and a note. A row is one of:

- **published:** Apple names the token for the role, and the value is Apple's own where HIG Color lists one. These are the system colours and grays on [HIG Color](https://developer.apple.com/design/human-interface-guidelines/color), and the Dynamic Type styles on [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography). SF Pro, SF Mono, SF Symbols and the 44 pt control size are on [HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility). The semantic backgrounds, `label`, `separator` and the fills are `resolved`: the UIKit docs name them and list no value. `secondarySystemBackground` has none either, so `color.surface.raised` is derived from systemGray6's swatch.
- **derived:** computed from published values. Apple's translucent fills (`systemFill`) are composited over the base surface, since a translucent fill cannot be held to a text ratio. `secondaryLabel` and `tertiaryLabel` read at 3.4:1 and 1.8:1 on white, below the floors for muted and subtle text. So `color.text.muted` and `color.text.subtle` mix them toward `label` until they meet 4.5:1 and 3:1. The same goes for `color.text.accent` and `color.text.danger`, and white on `systemBlue` reads at 3.5:1, so `color.on-accent.default` is black.
- **judged:** a value we chose where Apple has none. These are the success, warning and info colours (HIG Color's green, orange and cyan) and the corner scale.
- **kept:** no value of its own, so the role keeps `tartan`'s: spacing, motion, elevation, the state opacities and the scrim.

Apple publishes 10 of the 17 colour roles it has a counterpart for (59%). Three come from HIG Color's swatches, and seven are named without a listed value.

A row marked `resolved: true` is one of those. Apple names `systemBackground`, `label`, `separator` or `systemFill` and the system resolves it. So the value in the table is our reading of it, unverified on a device on iOS 26. A native output emits the symbol instead.

It has none for the status colours of success, warning and info. It has none for an inverse surface, a scrim, a tonal container, or a focus colour on iOS. Each of those rows says so.

`bun test` in this package prints the counts.

## The renderer and the check

The base's renderer draws, for studio, every component and screen of the core's spec as iOS controls. No build writes its page. The controls are a Button, a TextField, a Picker in menu style, a Toggle in switch style and a Slider. They also include a segmented control for tabs, a GroupBox for a card, a list row, an Alert and a ProgressView. The renderer reads the spec's Apple row for each component:

- `published` and `derived` components draw Apple's control. Its name is in the section's `data-source-name`, such as "Segmented control".
- `kept` and `none` components (the chip and the banner) draw the spec's design.

iOS has no checkbox or radio button, so the checkbox is a selection circle and the radio a list row with a checkmark. Tabs are a static specimen of a segmented control, without tab roles. In the page's anatomy table, the raised segment is the tabs' active indicator and the row's checkmark is the radio's. The page's styles come from the core's `stylesheet()` in `breacan/css`, with each mode again under `prefers-contrast: more` at Apple's increased-contrast colours.

HIG Color asks for "an increased contrast option for each variant" ([System colors](https://developer.apple.com/design/human-interface-guidelines/color)). So the base's check, `@breacan/apple/increased-contrast`, holds the theme's roles to Apple's increased-contrast colours in every mode, where iOS is on and its blend takes colours from Apple. A theme that fails stops `breacan build` before it writes anything, and fails `breacan check`. With iOS off, or following another system, the check does not run.

The addon takes no options. An old `path` fails the build, naming the line to remove and `platforms: { ios: "theme" }`, which switches iOS on for studio where no output runs there. `breacan add apple` writes that line when the project has no iOS output and the config does not name iOS.

## iOS's blend

The `apple` base is the default design system for iOS. iOS's [blend](../../docs/blend.md), under `platforms` in `breacan.config.ts`, says part by part whether the iOS rendering takes Apple's values or keeps the theme's. An old `look`, `dial`, `keep` or `take` option fails the build and says what to set instead. `breacan blend ios colour=apple` sets one part from the command line. Each value the blend took from Apple appears on the page with Apple's symbol.

A theme that sets `color.accent.default` should set `color.on-accent.default` too. Apple's on-accent is the black that reads on its own blue.

[The core's reference](../../docs/platforms.md#the-apple-base) describes the base and its limits.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
