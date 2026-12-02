<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# The Look

A Look says, part by part, whether an output draws the theme in its design language's values or in yours. This page is reference for a project that sets one and for an addon that declares one. Every output that draws the theme in a design language, such as Apple or Material 3, has its own Look.

## Parts

A Look has seven parts. Each part is a switch: it takes the language's values or keeps yours.

| Part | Token groups |
| --- | --- |
| colour | `color`, `state` |
| type | `type`, `font` |
| shape | `corner` |
| spacing | `space`, `size`, `density` |
| motion | `motion` |
| elevation | `elevation` |
| icons | `icon` |

Yours is the output's platform family: your theme's tables, kits and inputs over the language's base (see [Bases and platforms](platforms.md#platforms)). A part set to the language takes the language's own value, even where your theme set its own. The language's value comes from its platform base's own chain, resolved in your theme's modes. None of your tables, kits or other bases reach it.

A part moves whole values. A text style is one value, so the type part takes the language's size, weight, line height, tracking and face together. Your theme can set one field of a style, such as `type.body.tracking`, and the type part still takes the whole style. A token outside every part, such as `md.sys.color.primary` or a component token, follows the token it aliases.

## Presets

Four presets name the common settings.

| Preset | Takes from the language | Keeps yours |
| --- | --- | --- |
| The language's name (`apple`, `material`) | every part | nothing |
| `tinted` | type, shape, spacing, motion, elevation, icons | colour |
| `branded` | spacing, motion, elevation, icons | colour, type, shape |
| `yours` | nothing | every part |

A Look option holds a preset, then each part that differs from it, comma-separated: `"branded, colour=apple"` is Branded with Apple's colour. `breacan look` writes the nearest preset and the fewest parts.

An output with no Look set draws yours: every part keeps your theme's values. That holds for the `apple` output too, unless the project sets its old `dial` (see [the old dial](#the-old-dial)).

## The Look options

| Addon | Option | Language | Output |
| --- | --- | --- | --- |
| `@breacan/apple` | `look` | `apple` | `apple` |
| `@breacan/material` | `sysLook` | `material` | `md-sys` |
| `@breacan/material` | `webLook` | `material` | `material` |
| `@breacan/react-native` | `iosLook` | `apple` | `react-native`, its `ios` theme |
| `@breacan/react-native` | `androidLook` | `material` | `react-native`, its `android` theme |

Options sit in one block per addon, so each Look of an addon has its own key. The Material outputs follow their Looks beyond the tokens:

- Material's colour harmonizes Material's status colours toward your theme's primary, as Material does on Android ([Harmonize colors](https://github.com/material-components/material-components-android/blob/master/docs/theming/Color.md#harmonize-colors), `Blend.harmonize` in material-color-utilities). A status whose harmonized colours would break a contrast rule in a mode keeps Material's own there, and the build warns. Your colour harmonizes nothing: the status colours stay as your theme sets them.
- Material's motion moves each component on the M3 Expressive springs: `md.sys.motion.spring.expressive.default.effects` for a colour change and `md.sys.motion.spring.expressive.fast.spatial` for the switch's thumb (androidx's `ExpressiveMotionTokens.kt`, vendored in `material/material.tokens.json`). Your motion keeps your theme's easing and durations.

The `react-native` output harmonizes nothing and has no springs: its Looks move the tokens only.

## Set a Look

`breacan look` shows each output's Look. `breacan look apple` shows the `apple` output's, part by part.

`breacan look apple colour=apple` sets the colour part to Apple's values. A setting is a preset, `<part>=<language>` or `<part>=yours`, and several apply in order. The command writes the option to `breacan.config.ts` and builds. A build that fails puts the config back. A config that links outside the project is refused before any write. Studio's [Outputs page](studio.md) sets a Look the same way: a preset or a part switch writes the option and builds, and a failed build puts the config back and shows the build's own message. If the config cannot be put back, the error says why the build failed and why the restore did too.

An output with two Looks, such as `react-native`, takes the one whose language a setting names. Give `--language <name>` with a preset such as `tinted`.

## Checks

A bad value fails the build. The error names the output, the option and what a Look can be. A Look the project sets for a platform the theme does not declare also fails; a Look left at its default is skipped there.

The core holds the family with the Look applied to your theme's contrast rules in every mode, with your approved exceptions and required pairs. A Look that breaks one fails the build, naming the pair, the mode and the option. Keep the part that breaks as yours, or set your colours to read on the language's.

## For an addon

An output declares each Look it has in `looks`, from a string option to the platform base it adapts to, such as `looks: { look: "apple" }`. The core reads the option, applies the Look to that platform's family and gives the result in `context.looks[platform]` (see [Addons](addons.md#addons-and-parts)). The result holds the option, its value, each part's switch, the family with the Look applied and each value the Look changed. An output with two Looks for one platform fails when the project loads, since `context.looks` holds one per platform.

## The old dial

`shortcut: an old dial the project sets on the apple output reads while its look is unset. Task 18 of plans/studio-kit-flow.md removes it.` The dial's options are `dial` (`native`, `tinted`, `branded` or `signature`, with no default), `keep` and `take`, which move one part against the level. After the dial, the output holds the changed tokens to the roles' contrast floors, failing with the pair, the mode and the dial. Each level maps to its nearest Look:

| Dial | Nearest Look |
| --- | --- |
| `native` | `apple` |
| `tinted` | `tinted` |
| `branded` | `branded` |
| `signature` | `yours` |

`keep` and `take` become parts set to `yours` or `apple` after the preset. The two differ in two ways. The dial replaced only values the base chain gave and left each value your theme set. Below `signature` it also kept your tint (`color.accent.*`, `color.on-accent.*`, `color.text.accent` and `color.focus`). A Look takes the language's value for its whole part.
