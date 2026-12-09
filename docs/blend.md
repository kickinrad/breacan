<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Blend

Each platform a project builds for has one blend. The blend says how much of its design system mixes over the theme: part by part, whether the platform draws the theme in the system's values or in the theme's own. This page is reference for a project that sets one and for an addon that reads one.

## Platforms

The platforms are `web`, `ios` and `android`. A platform is on when an installed output runs on it or `breacan.config.ts` names it. The Web output (`breacan/web`) runs on `web`, and `@breacan/react-native`'s on `ios` and `android`. A design system such as `@breacan/apple` has no output, so it switches no platform on: a project with Apple and no other iOS output names iOS, `platforms: { ios: "theme" }`. To switch on a platform no output runs on, name it: `platforms: { ios: "theme", android: "theme" }`. Studio then previews it, and no file is written for it.

A platform follows a design system (see [Design systems](platforms.md#design-systems)). Tartan is Breacán's own, always installed, and the foundation when the theme names none. A platform follows its default system when that is installed: Apple for `ios`, Material 3 for `android`. Otherwise it follows the theme's foundation. `web` has no default system, so it follows the foundation.

Any platform can follow any installed system by name, Tartan included. On a theme founded on Material 3, `{ follows: "tartan" }` gives that platform Tartan's values under your theme, with none of Material's.

`breacan.config.ts` sets the platforms in one map, `platforms`, a plain object. Each value is one of these:

| Value | Means |
| --- | --- |
| a blend, such as `"branded"` | The platform follows its system at that blend. |
| `false` | The platform is off. Its outputs leave it out, and an output with no platform on does not run. |
| `{ follows, blend }` | The platform follows the system `follows`, by its name, such as `"material"`, at `blend`. |

```ts
export default defineConfig({
  addons: [web, apple, material, reactNative],
  platforms: { web: { follows: "material", blend: "branded" }, ios: "tinted", android: false },
});
```

A platform an output runs on is on at `theme` when the map leaves it out. `breacan check --json` reports each platform that is on and the system it follows (see [check --json](commands.md#check---json)).

## Parts

A blend has seven parts. Each part is a switch: it takes the system's values or keeps the theme's.

| Part | Token groups |
| --- | --- |
| colour | `color`, `state` |
| type | `type`, `font` |
| shape | `corner` |
| spacing | `space`, `size`, `density` |
| motion | `motion` |
| elevation | `elevation` |
| icons | `icon` |

The theme is the platform's family: your theme's tables, kits and inputs over the system's base. A part set to the system takes the system's own value, even where your theme set its own. The system's value comes from its base's own chain, resolved in your theme's modes. None of your tables, kits or other bases reach it. Following Tartan, it comes from Tartan's own values.

A part moves whole values. A text style is one value, so the type part takes the system's size, weight, line height, tracking and face together. Your theme can set one field of a style, such as `type.body.tracking`, and the type part still takes the whole style. A token outside every part, such as `md.sys.color.primary` or a component token, follows the token it aliases.

## Presets

Four presets name the common blends.

| Preset | Takes from the system | Keeps the theme's |
| --- | --- | --- |
| The system's name (`apple`, `material`) | every part | nothing |
| `tinted` | type, shape, spacing, motion, elevation, icons | colour |
| `branded` | spacing, motion, elevation, icons | colour, type, shape |
| `theme` | nothing | every part |

A blend is a preset, then each part that differs from it, comma-separated: `"branded, colour=apple"` is Branded with Apple's colour. `breacan blend` writes the nearest preset and the fewest parts. At `theme`, the platform draws the theme as it is.

Material's own files (`components.css` and `md-sys.css` from the Web output, `md-sys.tokens.json` from the DTCG output) are written only where Web follows Material, and follow Web's blend beyond the tokens:

- Material's colour harmonizes Material's status colours toward your theme's primary, as Material does on Android ([Harmonize colors](https://github.com/material-components/material-components-android/blob/master/docs/theming/Color.md#harmonize-colors), `Blend.harmonize` in material-color-utilities). A status whose harmonized colours would break a contrast rule in a mode keeps Material's own there, and the build warns. Your colour harmonizes nothing: the status colours stay as your theme sets them.
- Material's motion moves each component on the M3 Expressive springs: `md.sys.motion.spring.expressive.default.effects` for a colour change and `md.sys.motion.spring.expressive.fast.spatial` for the switch's thumb (androidx's `ExpressiveMotionTokens.kt`, vendored in `material/material.tokens.json`). Your motion keeps your theme's easing and durations.

The `react-native` output harmonizes nothing and has no springs: its blends move the tokens only.

## Set a blend

`breacan blend` shows each platform that is on, the system it follows and its blend. `breacan blend ios` shows iOS's, part by part.

`breacan blend ios colour=apple` sets iOS's colour part to Apple's values. A change is a preset, `<part>=<system>` or `<part>=theme`, and several apply in order. The command writes the blend under `platforms` in `breacan.config.ts`, keeps the system the platform follows, and builds. A build that fails puts the config back, and a config that links outside the project is refused before any write. It edits `platforms` only as a plain object literal with plain keys in the config's default export. A spread, a computed key or a name could hold the entry, so it refuses those before writing and names the line to set by hand.

## Checks

A bad value fails the build, naming the platform and what a blend can be. Two more entries fail by name: a platform that is not `web`, `ios` or `android`, and a `follows` that names no design system here.

The core holds each platform's family, with its blend applied, to your theme's contrast rules in every mode. Your approved exceptions and required pairs count. A blend that breaks one fails the build, naming the pair, the mode and the platform. Set the part that breaks to theme, or set your colours to read on the system's.

An older release set these per output, as `look` on `@breacan/apple`, `webLook` and `sysLook` on `@breacan/material`, and `iosLook` and `androidLook` on `@breacan/react-native`. Each fails the build now and says what to write under `platforms`. The blend was once called a setting: a `platforms` entry with the key `setting` fails and gives the line to write with `blend`, and `breacan look` fails and names the `breacan blend` command to run.

## For an addon

An output lists the platforms it runs on as `platforms`. The core applies each platform's blend once per build and gives the result in `context.platforms`, by platform (see [Addons](addons.md#addons-and-parts)). An entry has the system the platform follows (`follows`) and its blend (`blend`). It also has each part's switch (`parts`), the family with the blend applied (`permutations`), and each value the blend changed (`changes`).
