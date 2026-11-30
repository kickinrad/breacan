<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/apple

The Breacán apple addon gives a theme Apple's values and draws the component spec as iOS controls. It has two parts: the `apple` base and the `apple` output. List it in `breacan.config.ts` with `addons: [apple]`.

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
  options: { "@breacan/apple": { dial: "tinted" } },
});
```

## The base

Set `base = "apple"` in `theme.toml` to start from Apple's values. The base starts from `neutral` and builds a light and a dark mode.

`mapping.json` is its mapping table: one row per core role with its source, Apple's UIKit and SwiftUI symbol (`UIColor.systemFill`, `Color(.systemFill)`), a citation and a note. A row is one of:

- **published:** Apple names the token for the role, and the value is Apple's own where HIG Color lists one. These are the system colours and grays on [HIG Color](https://developer.apple.com/design/human-interface-guidelines/color), and the Dynamic Type styles on [HIG Typography](https://developer.apple.com/design/human-interface-guidelines/typography). SF Pro, SF Mono, SF Symbols and the 44 pt control size are on [HIG Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility). The semantic backgrounds, `label`, `separator` and the fills are `resolved`: the UIKit docs name them and list no value. `secondarySystemBackground` has none either, so `color.surface.raised` is derived from systemGray6's swatch.
- **derived:** computed from published values. Apple's translucent fills (`systemFill`) are composited over the base surface, since a translucent fill cannot be held to a text ratio. `secondaryLabel` and `tertiaryLabel` read at 3.4:1 and 1.8:1 on white, below the floors for muted and subtle text. So `color.text.muted` and `color.text.subtle` mix them toward `label` until they meet 4.5:1 and 3:1. The same goes for `color.text.accent` and `color.text.danger`, and white on `systemBlue` reads at 3.5:1, so `color.on-accent.default` is black.
- **judged:** a value we chose where Apple has none. These are the success, warning and info colours (HIG Color's green, orange and cyan) and the corner scale.
- **kept:** no value of its own, so the role keeps `neutral`'s: spacing, motion, elevation, the state opacities and the scrim.

Apple publishes 10 of the 17 colour roles it has a counterpart for (59%). Three come from HIG Color's swatches, and seven are named without a listed value.

A row marked `resolved: true` is one of those. Apple names `systemBackground`, `label`, `separator` or `systemFill` and the system resolves it. So the value in the table is our reading of it, unverified on a device on iOS 26. A native output emits the symbol instead.

It has none for the status colours of success, warning and info. It has none for an inverse surface, a scrim, a tonal container, or a focus colour on iOS. Each of those rows says so.

`bun test` in this package prints the counts.

## The `apple` output

The `apple` output writes `ports/apple/index.html` and renders the same page for studio. It is a page that draws every component and screen of the core's spec as iOS controls. The controls are a Button, a TextField, a Picker in menu style, a Toggle in switch style and a Slider. They also include a segmented control for tabs, a GroupBox for a card, a list row, an Alert and a ProgressView. It reads the spec's Apple row for each component:

- `published` and `derived` components draw Apple's control. A derived one says which, such as "Derived from Apple's Segmented control".
- `kept` and `none` components (the chip and the banner) draw the spec's design, under a "No native control" marker.

iOS has no checkbox or radio button, so the checkbox is a selection circle and the radio a list row with a checkmark. Tabs are a static specimen of a segmented control, without tab roles. In the page's anatomy table, the raised segment is the tabs' active indicator and the row's checkmark is the radio's. The renderer's exports are `renderComponent`, `renderScreen`, `page` and `CSS`.

## The dial

The `dial` option says how much of the theme's look the iOS rendering keeps, foundation by foundation. The foundations are colour, type, shape, spacing, motion, elevation and icons.

| Level | Keeps from the theme |
| --- | --- |
| `native` (default) | nothing |
| `tinted` | colour |
| `branded` | colour, type and shape |
| `signature` | everything |

`keep` and `take` take comma-separated foundations and move them against the level: `keep: "shape"` keeps the base chain's corners at `native`, and `take: "type"` takes Apple's type at `signature`. The dial replaces only a value the base chain gave. A value the theme or an input set stays. Each replacement appears on the page with Apple's symbol. Below `signature` the tint (`color.accent.*`, `color.on-accent.*`, `color.text.accent` and `color.focus`) is left as the theme has it.

A bad level, a misspelled foundation or one in both lists fails the build and names its option. So does a tint that cannot read on the Apple surfaces the dial brings in. The build names the role pair, the mode and the dial.

A theme that sets `color.accent.default` should set `color.on-accent.default` too. Apple's on-accent is the black that reads on its own blue.

[The core's reference](../../docs/platforms.md#the-apple-base-and-output) describes both parts and their limits.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
