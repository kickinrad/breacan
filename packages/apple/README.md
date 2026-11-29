<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/apple

The Breacán apple addon gives a theme Apple's values and draws the component spec as iOS controls. It has two parts: the `apple` base and the `ios` output. List it in `breacan.config.ts` with `addons: [apple]`.

```ts
import apple from "@breacan/apple";
import { defineConfig } from "breacan";

export default defineConfig({
  addons: [apple],
  options: { "@breacan/apple": { dial: "tinted" } },
});
```

## The base

Set `base = "apple"` in `theme.toml` to start from Apple's values. The base starts from `neutral` and builds a light and a dark mode.

`mapping.json` is its mapping table: one row per core role with its source, Apple's UIKit and SwiftUI symbol (`UIColor.systemFill`, `Color(.systemFill)`), a citation and a note. A row is one of:

- **published:** Apple's own value. These are the system colours and grays on [HIG Color](https://developer.apple.com/design/human-interface-guidelines/color), the Dynamic Type styles on [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography), SF Pro, SF Mono, SF Symbols and the 44 pt control size on [HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility). The semantic backgrounds, `label` and `separator` are the system's resolved colours, which the UIKit docs name and do not list.
- **derived:** computed from published values. Apple's translucent fills (`systemFill`) are composited over the base surface, since a translucent fill cannot be held to a text ratio. `secondaryLabel` and `tertiaryLabel` read at 3.4:1 and 1.8:1 on white, below the floors for muted and subtle text, so `color.text.muted` and `color.text.subtle` mix them toward `label` until they meet 4.5:1 and 3:1. The same goes for `color.text.accent` and `color.text.danger`, and white on `systemBlue` reads at 3.5:1, so `color.on-accent.default` is black.
- **judged:** a value we chose where Apple has none: the success, warning and info colours (HIG Color's green, orange and cyan) and the corner scale.
- **kept:** no value of its own, so the role keeps `neutral`'s: spacing, motion, elevation, the state opacities and the scrim.

Apple publishes 9 of the 17 colour roles it has a counterpart for (53%). It has none for the status colours of success, warning and info, an inverse surface, a scrim, a tonal container, or a focus colour on iOS, and each of those rows says so. `bun test` in this package prints the counts.

## The `ios` output

The `ios` output writes `ports/apple/index.html`, a page that draws every component and screen of the core's spec as iOS controls: a Button, a TextField, a Picker in menu style, a Toggle in switch style, a Slider, a segmented control for tabs, a GroupBox for a card, a list row, an Alert and a ProgressView. It reads the spec's Apple row for each component:

- `published` and `derived` components draw Apple's control. A derived one says which, such as "Derived from Apple's Segmented control".
- `kept` and `none` components (the chip and the banner) draw the spec's design, under a "No native control" marker.

iOS has no checkbox or radio button, so the checkbox is a selection circle and the radio a list row with a checkmark. The renderer's exports are `renderComponent`, `renderScreen`, `page` and `CSS`, for studio to draw the same page.

## The dial

The `dial` option says how much of the theme's look the iOS rendering keeps, foundation by foundation. The foundations are colour, type, shape, spacing, motion, elevation and icons.

| Level | Keeps from the theme |
| --- | --- |
| `native` (default) | nothing |
| `tinted` | colour |
| `branded` | colour, type and shape |
| `signature` | everything |

`keep` and `take` take comma-separated foundations and move them against the level: `keep: "shape"` keeps the theme's corners at `native`, and `take: "type"` takes Apple's type at `signature`. Below `signature` the tint (`color.accent.*`, `color.on-accent.*`, `color.text.accent` and `color.focus`) stays the theme's even where Apple's colours are taken, so Apple's controls carry the brand's tint. A bad level, a misspelled foundation or one in both lists fails the build and names its option. So does a tint that cannot read on Apple's surfaces: the build names the role pair, the mode and the dial.

[The core's reference](../../docs/core.md#the-apple-base-and-output) describes both parts and their limits.
