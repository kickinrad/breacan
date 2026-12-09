# @breacan/material

The Breacán material addon: Material 3 as a design system. It has one part, the `material` base, and writes no file of its own. Where Web follows Material, the Web and DTCG outputs write Material's files.

## Install

```sh
bunx breacan add material
```

## Usage

```ts
// breacan.config.ts
import material from "@breacan/material";
import { defineConfig } from "breacan";
import dtcg from "breacan/dtcg";
import web from "breacan/web";

export default defineConfig({ addons: [web, dtcg, material] });
```

```toml
# theme.toml
foundation = "material"
```

`breacan add material` adds the addon and sets the foundation; `breacan init` already lists the Web and DTCG outputs. Material's tokens come from Google's androidx Compose files (Apache-2.0, The Android Open Source Project), carried in `material.tokens.json`.

## The `material` base

It starts from `tartan`, Tartan's base, and gives every core role Material 3's baseline value, light or dark by the mode's scheme. `mapping.json` is its mapping table: a row per core role with its source (published, derived, judged or kept), its Material token, a citation and a note. [The core's reference](../../docs/platforms.md#the-material-base) describes it.

The base is a design system (`system: true`) and the default for Android, so a theme sets Material-only roles under `[system.material.roles]`. It also sets every `md.sys.color.*` role, and the component tokens Material publishes for the core's component spec.

### Guidance

The base carries Material's reference as its `guidance`: where each value lives and how to cite it. A Material foundation's `DESIGN.md` shows it under "From Material 3".

### Component tokens

`components.json` maps a component token of the core's spec to the vendored androidx token that holds Material's value for it, such as `comp.switch.track.width` to `md.comp.switch.track-width` (52px). A shape or elevation that a core role carries (`md.comp.button-small.container-shape-round` is `corner.full`) aliases that role; any other is Material's length. Only lengths are published: Material's colours reach the components through the roles. A theme's `[components]` still overrides each one.

Material publishes 13 of the spec's 15 components (the core's coverage table says which). Banner has no Material component, so it publishes nothing and the renderer draws the spec's own design.

## What Material adds to the outputs

The base gives the files a platform that follows Material gets, and the outputs that write there write them. Web follows Material on a Material foundation, or with `follows: "material"` under `platforms` in `breacan.config.ts`. Elsewhere Material adds nothing, and no web file holds a `--md-sys-*` name.

| Output | File | What it holds |
| --- | --- | --- |
| Web (`breacan/web`) | `components.css` | The components as Material 3, in place of Tartan's |
| Web (`breacan/web`) | `md-sys.css` | The `--md-sys-*` custom properties Material's web components read, and the harmonized status colours |
| DTCG (`breacan/dtcg`) | `md-sys.tokens.json`, and one file per other mode | The `md.sys.*` names as DTCG 2025.10 tokens |

Each file goes in its output's folder: `components.css` and `md-sys.css` beside the Web stylesheet, and `md-sys.tokens.json` beside the theme's DTCG tokens. The addon takes no options. The old `sysPath` and `webPath` fail the build, naming the line to remove, and `sysLook` and `webLook` say to set Web's blend instead.

A page that links the Web output's files alone draws Material's components: the stylesheet, `md-sys.css`, `components.css` and the fonts. Load `md-sys.css` and `components.css` after the stylesheet, so they win.

Every file draws at Web's [blend](../../docs/blend.md), set under `platforms`: `platforms: { web: "branded" }` on a Material foundation, or `platforms: { web: { follows: "material", blend: "branded" } }` on another. A theme's own roles win in each part the blend keeps as the theme's.

### The md.sys names

`md-sys.css` and `md-sys.tokens.json` hold the `md.sys.*` names Material consumers read, as the 0.x CLI wrote them, aliased to the core's roles.

The colours come with the base: the Web and DTCG outputs write every `md.sys.color.*` role, and the ones a core role carries follow it. The exception is the error roles (`error`, `on-error`, `error-container`, `on-error-container`): the md.sys files write them in each mode, harmonized when Web's blend takes Material's colour.

The md.sys files also hold the rest of `md.sys`: the type scale, shape, motion (with each spring's `easing` and `settle` for CSS), state and elevation. A name a core role carries takes the role's value. So `--md-sys-shape-corner-small` is `var(--corner-control)` and `--md-sys-typescale-body-large-size` follows `type.body`. Any other holds Material's value.

`md-sys.css` reads the variables of the Web stylesheet beside it. In the DTCG file a name a core role carries refers to it. A curly reference stands for a whole role (`{corner.control}`). A JSON Pointer `$ref` stands for one field of a type style (`#/type/body/$value/fontSize`). The roles are in the same file, so every reference resolves inside it. A line height stays a value, since the role holds a ratio and Material a length.

`md-sys.tokens.json` holds the default mode. Each other mode's file, such as `md-sys.night.tokens.json` for a mode named `night`, holds the names whose values differ there, as the DTCG output writes its own modes.

`docs/material.md` lists every `--md-sys-*` value that differs from the 0.x output for the tokyo-material kit, with the reason.

### Material's components.css

It is the core's web layer for the component spec, since the base publishes Material's values for those tokens, with one Material layer over it for what a token cannot say. Each rule cites the Material 3 token or page it follows. The layer covers the pressed shape morph of a button, the filter chip's check, and the checkbox and radio halos. It also covers the outlined field's notched label and 2px focus border, and the primary tab's rounded indicator.

A raised part, such as a card, draws Material's two shadows for its height. The key shadow is `md.sys.color.shadow` at 30%, and the ambient one at 15%. They are exact at each level, `md.sys.elevation.level0` to `level5`, and straight between two levels.

Where Web's blend takes Material's motion, transitions take M3 Expressive's springs. A colour change takes the default effects spring, and the switch's thumb the fast spatial one. Under `prefers-reduced-motion: reduce` every change lands at once, and the thumb drops its overshoot.

The layer sets no colour of its own. It reads the core's role variables and `--md-sys-color-shadow`, so the contrast the build holds the roles to holds here too. `components.css` sets `--md-sys-color-shadow` from the Material family in each mode, so the shadows draw beside a theme on any base.

### Harmonized status colours

Where Web's blend takes Material's colour, Material's files harmonize Material's status colours to the theme's primary, as Material does on Android. Where it keeps your colour, nothing is harmonized. The Web stylesheet keeps the theme's colours, so `md-sys.css` also sets each status colour, and every token harmonizing moves, in each mode, and every Material file draws the same red. The Web output writes `md-sys.css` whether or not it writes `components.css`, so `components: false` changes no colour.

The status colours are danger, success, warning and info, and their on-colours. Each turns its hue toward the primary's by half the gap, at most 15°, at the same tone (`Blend.harmonize` in material-color-utilities).

Harmonizing is polish, so it never fails a theme that passes. The harmonized colours are held to the build's contrast rules (`problemsIn` in the core). If a status's harmonized colours would break a pair in a mode, it keeps Material's own there. The build warns, naming the pair. Material has no names for success, warning and info, so the md.sys files hold none of them.

## The renderer

The base's renderer draws the component spec as Material 3 in HTML and CSS, for studio, which draws web, iOS and Android with it where they follow Material. No build writes its page. It draws the platform it is asked for at that platform's blend, and a platform that follows another system in Material's own values. The core resolves Material's family for it (the theme's resolutions over Material's own base), even when the theme starts from another base.

The page has static specimens, every mode pinned by `data-theme`, a `data-component` on each section, and the web renderer's anatomy table and instance marks. Its styles are `md-sys.css`'s and `components.css`'s, inline, with `components.css` whole in a style element of its own (`data-file="components.css"`). A last section, `#elevation`, shows Material's six elevation levels side by side.

Each component's section has its row in the spec's coverage table as data: `data-source`, `data-source-name` and `data-source-cite`, its Material 3 page. `published` means Material has it. `derived` means Material builds it from its pieces, the select from a text field and a menu. `kept` means Material has none, so the spec's design is drawn in Material's tokens.

In studio the frame loads its faces and draws each icon as a Material Symbols glyph. `@breacan/material/render` exports `renderComponent`, `renderScreen`, `componentCss` and `page`.

## Limits

[docs/material.md](../../docs/material.md) lists what the addon does not do yet.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
