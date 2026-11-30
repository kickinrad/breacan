# @breacan/material

The Breacán material addon: Material 3 for a theme. It has a base, two outputs and a renderer.

```ts
// breacan.config.ts
import material from "@breacan/material";
import { defineConfig } from "breacan";

export default defineConfig({ addons: [material] });
```

```toml
# theme.toml
base = "material"
```

`breacan add material` does both. Material's tokens come from Google's androidx Compose files (Apache-2.0, The Android Open Source Project), carried in `material.tokens.json`.

## The `material` base

It starts from `neutral` and gives every core role Material 3's baseline value, light or dark by the mode's scheme. `mapping.json` is its mapping table: a row per core role with its source (published, derived, judged or kept), its Material token, a citation and a note. [The core's reference](../../docs/platforms.md#the-material-base) describes it.

The base is a platform base (`platform: true`), so a theme sets Material-only roles under `[platform.material.roles]`. It also sets every `md.sys.color.*` role, and the component tokens Material publishes for the core's component spec. A theme sets a Material-only colour under `[platform.material.roles]`.

### Component tokens

`components.json` maps a component token of the core's spec to the vendored androidx token that holds Material's value for it, such as `comp.switch.track.width` to `md.comp.switch.track-width` (52px). A shape or elevation that a core role carries (`md.comp.button-small.container-shape-round` is `corner.full`) aliases that role; any other is Material's length. Only lengths are published: Material's colours reach the components through the roles. A theme's `[components]` still overrides each one.

Material publishes 13 of the spec's 15 components (the core's coverage table says which). Banner has no Material component, so it publishes nothing and the renderer draws the spec's own design.

## The `md-sys` output

It writes the `md.sys.*` names Material consumers read, as the 0.x CLI wrote them, aliased to the core's roles.

| Option | Default | Folder it writes |
| --- | --- | --- |
| `sysPath` | `ports/md-sys` | `md-sys.css` (`--md-sys-*`) and `md-sys.tokens.json` (`md.sys.*`, DTCG 2025.10) |

The colours come with the base: the css and dtcg outputs write every `md.sys.color.*` role, and the ones a core role carries follow it. `md-sys` writes the rest of `md.sys`: the type scale, shape, motion (with each spring's `easing` and `settle` for CSS), state and elevation. A name a core role carries takes the role's value, so `--md-sys-shape-corner-small` is `var(--corner-control)` and `--md-sys-typescale-body-large-size` follows `type.body`; any other holds Material's value. The css file needs the css output's variables, which every build writes. In the DTCG file a name a core role carries refers to it: a curly reference for a whole role (`{corner.control}`), a JSON Pointer `$ref` for one field of a type style (`#/type/body/$value/fontSize`). The roles are in the same file, so every reference resolves inside it; any other holds Material's value. A line height stays a value, since the role holds a ratio and Material a length.

It holds one value per name, so it fails, naming the name and the mode, when a role that carries an `md.sys` name differs between modes.

`docs/material.md` lists every `--md-sys-*` value that differs from the 0.x output for the tokyo-material kit, with the reason.

## The `material` output and the renderer

| Option | Default | Files |
| --- | --- | --- |
| `webPath` | `ports/material` | `components.css` and `index.html` |

Both outputs name the `material` platform, so the core resolves Material's family for them (the theme's resolutions over Material's own base) even when the theme starts from another base, and a theme's own roles still win. The renderer draws the component spec as Material 3 in HTML and CSS, for studio; the output's `render` is the page it writes as `index.html`, with static specimens, every mode pinned by `data-theme`, a `data-component` on each section, and the web renderer's anatomy table and instance marks. It reuses the core's web renderer for the markup and the token rules, since the base publishes Material's values for those tokens. It adds one stylesheet layer for what a token cannot say, each rule citing the Material 3 token or page it follows: the pressed shape morph of a button, the filter chip's check, the checkbox and radio halos, the outlined field's notched label and 2px focus border, and the primary tab's rounded indicator. The layer sets no colour of its own: it reads the core's role variables, so the contrast the build holds the roles to holds here too.

The page marks each component with its row in the spec's coverage table: `published` (Material has it), `derived` (Material builds it from its pieces, the select from a text field and a menu) or `kept` (Material has none, so the spec's design is drawn in Material's tokens). Studio imports `@breacan/material/render` for `renderComponent`, `renderScreen`, `componentCss` and `page`.

## Limits

[docs/material.md](../../docs/material.md) lists what the addon does not do yet.
