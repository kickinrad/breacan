<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# The build

What a build does, and the limits the core holds on purpose.

## Build and check

`breacan build` compiles the theme over its base chain into a [DTCG 2025.10 resolver document](https://www.designtokens.org/tr/2025.10/resolver/). Each base is one set, root first, then each input's tokens, and the theme's palette and roles are the last set, named `theme`. The core resolves that document and runs every output part.

Before it writes anything, the build checks every output path. It fails, naming the outputs, on a path outside the project root, an input of the build, the receipt, or a path two outputs write. Each output's text files get the generated header, and the build writes the files and `breacan.receipt.json`.

The receipt's `contrast` lists the theme's approved contrast exceptions, when it has any. The receipt's `writers` lists every output that ran, and each file in its `outputs` names the output that wrote it. A receipt from an older engine has neither, and `breacan check` still reads it.

Before it writes any output the build marks the receipt `building`, keeping the rest of it, and its last write is the receipt without the mark. `breacan check` fails on a marked receipt, saying a build is running or the last one stopped partway. It does not call a half-written file a hand edit. The next build goes on and clears the mark. The receipt is written to a file of its own and renamed, so a reader never sees half of it.

The same check follows links. A build fails on a path that leads outside the root through a link. That covers a folder on the way and the file itself, even a link to a file that is not there yet. It fails on a path that is not a regular file too. So a build never writes outside the project and never waits on a pipe.

`shortcut: two builds at once in one project can leave a tree check calls hand-edited; run breacan build again. Upgrade when studio and a terminal build need to run together.`

The build removes a file inside the project that the last receipt lists as an output but this build no longer writes. It does so once it has written the rest, and prints `removed <path>`. So a stylesheet that `css: false` drops does not stay behind for the check to pass. A file edited since the last build stops the build before it writes anything, naming the file.

`breacan check` builds in memory and holds the tree to the receipt. It uses the receipt code in `packages/core/src/receipt.mjs`, so an output edited by hand fails, naming the file.

## Limits

- `init` cannot know the files a default addon writes until it is installed, so it checks only the core's own outputs for a collision. The build refuses a path an input holds, but it replaces an existing file that is neither.
- `add` and `init` call `bun add`, so they need Bun on the PATH, and the registry bun is set to. A failed `add` leaves the package installed and in `package.json`, since only the config is put back.
- `add` takes one addon at a time. `breacan add --option x=y` with no addon fails naming one; only a bare `add` lists the index. The index holds an entry for each `@breacan/*` package, so a stub with no parts yet (`parts: []`) is listed although it is private and cannot be installed. The entry is the plan's record of it until its task publishes it. A listed name is not proof it is on npm.
- `add` and `init` read the addon's default export. An addon that exports its parts another way is wired by hand.
- magicast edits `export default defineConfig({ ... })` or a plain object. Another shape fails with the import line to add by hand, and its answer to `some` on an array is wrong, so `add` spreads the array first.
- A bare `bunx breacan` runs a `breacan` on the PATH first, such as an older install. `bunx breacan@latest` always asks the registry.
- `scripts/local-registry.mjs` is the way to try the packages before they are on npm. It runs Verdaccio, publishes every workspace package to it from its packed tarball, and proxies the rest to npm. It runs bun with a temporary HOME, no inherited registry, scope or token, and a `@breacan` scope set to its own URL. It refuses to publish unless `bun publish --dry-run` names localhost or 127.0.0.1. A package with an entry point is published as it is. Until a package has one, it is published as an addon with no parts. So `init` and `add` wire it, and it builds nothing. Now the stub is `@breacan/design-md` (no `DESIGN.md`).
- An input cannot make roles by itself: it gives palette names and primitives, and a theme points roles at them.
- An input reads text through `read`. A binary file such as an image goes through `read` only to record it as a build input, then through `Bun.file`.
- `@breacan/website` reads the page with `breacan site`, not on build, so a build never touches the network. It needs Chrome, from `$CHROME`, the PATH or Playwright's download, and it keeps `design/site.json`, which the receipt holds. Its `site.brand` and `site.plain` fonts are primitives, since `[roles]` takes no font value yet.
- Every resolution is held to what the roles and the drawn components need, in every mode. That covers each role's `contrast` pairs (roles.ts) and each colour pair the component spec draws. Either the roles or a component token may be to blame. The first failing mode fails the build, naming the mode, the pair and the ratio. A hand-set role that reads badly on a base's other roles therefore fails. Set the roles it reads on too, or start from a base whose scheme matches (neutral and Material build light and dark).
- Part names cannot hold a `.`, so the sets made for modes (`<base>.<mode>`, `theme.<mode>`) cannot meet a part's.
- A base cannot return its own modes' tokens. It declares its mode names and schemes, and the build asks for each mode's tokens by name and scheme.
- `[roles]` and `[platform.<name>.roles]` take colours, lengths, numbers, faces and the fields of a text style. `[fonts]` sets the `font.*` roles and `icon.set`. The `motion.*` and `elevation.*` roles come from bases; `[tokens]` sets a kit's own tokens, not these roles.
- shortcut: a `[derived]` rule reads a role only where the theme's own tables set it, since the build derives before it resolves. Resolve twice when a kit needs to derive from a base's value.
- shortcut: a kit's tables merge into the theme's set, so the resolver document has no set of the kit's own. A token cannot say which kit set it. Give each kit a set when an output needs that provenance.
- A kit's `base` continues the chain, so a theme on a kit that starts from `neutral` has `neutral` as its own family's root. It reaches a platform base through the platform's family, as `[platform.material.roles]` or the `md-sys` output asks for it.
- `[derived]` has no `tone` rule.
- A `[derived]` rule reads another mode's role only through an alias entry, such as `inverse = "<role>"` overridden in `[modes.<mode>.derived]`: `<mode>.<name>` names a colour.
- shortcut: an exception applies in every mode. Add a `mode` key when a kit needs one only in a mode.
- `[fonts]` holds faces and the icon set's name, without font files or URLs. `@breacan/fonts` ships the font files: Google Sans Flex, Roboto Flex, Inter and Material Symbols Outlined, all OFL-1.1, from their @fontsource packages. Roboto Flex also stands in for Roboto. Any other face is the viewer's own.
- The `fonts` output writes the files and `@font-face` rules for each face the theme names, beside the `css` output's stylesheet. Studio's frames load each face their stylesheets name through the same module. A frame whose icon set is Material Symbols Outlined draws its icons as that font's glyphs.
- shortcut: the written `web`, `material` and `apple` pages load no face, and their icons are plain strokes. Each page is one inlined file with nothing beside it, so no font file loads with it. Upgrade when a written page ships files beside it, such as the `fonts` output's.
- The mapping check does not hold a row's `cite`, `token` or `value` to the base's tokens. The material coverage test holds the cites and tokens, for that base alone.
- Modes are the document's one modifier, `mode` (§4.1.5). The dial and a platform's layer are alias-only over values the mode contexts carry. The [resolver spec](https://www.designtokens.org/tr/2025.10/resolver/) bars a modifier from referencing another modifier, even one of its own contexts (§4.1.5.1). They are built as sets whose tokens alias the mode's, with no second modifier that reads a mode's values. A platform is a document of its own (see [Platforms](platforms.md#platforms)), so a platform layer never references the mode modifier.
- `render(name)` resolves the project again on every call, and throws on any contrast failure, so studio cannot frame a theme while it is being fixed.
- A platform family is keyed by the theme's mode names, which are one modifier's contexts. When contrast becomes a second orthogonal modifier (Apple's increased contrast, Material's medium and high), the families will have a resolution per pair. An output reading `permutations[i].mode` will then need to read the contrast too.
- Contrast, as a second orthogonal modifier (Apple's increased contrast, Material's medium and high), is not built. It would be a modifier of its own whose contexts layer values over each mode. A document with two modifiers has one resolution per pair (§4.1.5.4).
- The core reads only the resolver documents it writes: references to its own sets with inline sources.
- The receipt holds `theme.toml`, `breacan.config.ts` and each file a base reads. It does not hold an addon's own files, so an addon upgrade that changes no output passes `check`.
- `scheme` makes one variant. A file gives its own, and a seed builds the dark scheme when the mode's scheme is dark or the option `dark` is set. It declares one mode, `default`, light, so a theme on a dark file states `scheme = "dark"` in `[modes]`; nothing checks that it matches the file. It sets four roles and returns no mapping table, so every other role is kept from `neutral`.
- `dtcg` writes the default mode and a file of what each other mode changes, with the modes as the resolver's modifier. Its platform files are written by the platform addons. `css` writes the default mode as `:root` with its `color-scheme`, each other mode as a `@media` block of its query on `:root:not([data-theme])`, and each mode as a `[data-theme="<mode>"]` block that pins it on any element. A block holds every token that differs between modes, as that mode resolves it, and resets (`initial`) one that mode lacks and another has. So when two queries match at once, the later mode wins whole, not a mix. A theme with one mode writes only `:root`.
- `@breacan/tailwind` and `@breacan/react-native` build the roles the core has. Their goldens in `tests/kits/golden/new/` are the neutral roles, each with its reason in `MOVES` in `tests/golden.ts`. React Native writes every mode the theme has, and `themes` for the platforms the theme declares. A mode's colours reach Tailwind through the stylesheet's variables, which the `css` output writes for every mode.
- `@terrazzo/plugin-tailwind` (2.11) was tried first and not used. It needs `@terrazzo/cli`, the parser and the css plugin beside it, and a template file with an `@tz` rule. It also needs a Tailwind-shaped theme map that we would generate anyway. It writes the css plugin's values (`rgb(30.98% 35.69% 57.25%)`, not `#fbf8ff`) and its own header, so no byte of it matches the golden. Its query matched none of the seed fixture's tokens with the file or the resolver as input, and the cause was not found. Revisit it when the studio needs Terrazzo anyway.
- `ctx.log` and `ctx.warn` print straight to the console, so `breacan check` prints them too. An output that logs is noisy on every check.
- `ctx.output` returns another output's files before their path check, so it can hand back a path the build then refuses for the other output. The path check runs after every output has run, so a file any output read is an input.
- `@breacan/material` has a copy of the vendored tokens (`packages/material/material.tokens.json`, written by `scripts/vendor-m3.mjs`). Its base sets Material's platform roles for colour only; the `md-sys` output writes the other `md.sys.*` names (docs/material.md).
- The status seeds (`#1a7f37`, `#9a6700`, `#0969da`) and most neutral values are our judgment, marked `judged`. The neutral colours follow GitHub Primer's light theme. Its dark values (the scheme `dark`) follow Primer's dark theme. The danger red is lightened so it reads on the greys a kit's surface may be.
- shortcut: `elevation.*` is a height and `state.*` a state-layer opacity, which are Material's models. Revisit both when the Apple or Fluent base needs shadows or another state model.
- shortcut: `type.title` sits above `type.heading` in size, as a page title over a section heading. Revisit the order when a platform base's scale disagrees, such as Apple's title and headline.
- shortcut: a platform's resolution puts the platform base's chain under the theme's. So a kit base cannot override the platform base's own tokens, only the core roles it fills in. Revisit when a kit sets another platform's own tokens by base rather than by `[platform.<name>.*]`.
- `color.surface.sunken` is Material's `surface-dim`, which equals `surface` in the dark scheme, so a dark sunken well has no step of its own.
- The `css` output writes every resolved token, the palette included.
- An output's file content is text. Binary files arrive with the Material addon.
- Lint reads each file whole, so it flags a value split across lines but not one built from parts in a template literal. After `href=` or in `url(`, a `#abc` is a reference. An unquoted one before a `{` is a selector, but a quoted selector such as `querySelector("#abc")` is flagged. It checks no theme values: it flags the shape of a hand-typed value, not whether the theme defines that exact value.
- A data rules file's `usage` rule reads a CSS block on its own, so it misses a background set by another rule or a class. The `variables` rule flags a namespace's name that the consumer meant as its own, unless the line says `lint: own <why>`.
- `breacan lint` runs from the project root, so a path is relative to the root, not the folder it was typed in.
- shortcut: a state token exists only for a property the spec's state overrides, so a kit cannot set `comp.tabs.tab.selected.type` until the spec does. Widen the matrix to every property per state when a kit asks.
- A variant and a state combine only through aliasing. A state's token in another combination follows the default combination's, and the spec cannot set it apart (#202).
- The select's `picker` and `option` parts draw only where `appearance: base-select` works (Chromium 135 and later). Elsewhere the browser's own picker shows, and the page's own `picker-icon` takes its place. The page cannot show an open picker.
- The slider's `fill` reads `--value`, which the markup sets inline; a page that moves the slider by script sets it too. Firefox draws the fill natively.
- Hover, pressed and focus show through `.is-hover`, `.is-pressed` and `.is-focus` classes as well as the real pseudo-classes, so a static page can show them. The slider shows no hover or pressed layer.
- The web renderer's checkmark and switch travel are geometry the structure computes from the tokens. The focus ring's 2px width and offset are fixed.
- The `dtcg` output writes `tokens` only, so a kit's published DTCG files hold no component decisions yet.
- The contrast checks read opaque colours only, and they fail on one they cannot read. A role or a drawn component colour with alpha (a scrim over text, say) cannot be held to a ratio. A theme that sets one where a pair is checked fails and names it. Computing a ratio over a stated background would lift this.
- The dial is applied in the `apple` output, over each mode's resolved tokens, not as resolver sets. The dial stays alias-only over the mode contexts, as the Limit above has it. A theme's `[platform.apple]` table reaches the platform family and not the dial; the `dtcg` output writes no platform file of what the dial changes.
- The Apple renderer reads the core roles and no component tokens, so `[components]` and `[platform.apple.components]` do not reach the iOS controls. Its control sizes (a 56 pt row, a 51 by 31 switch, a 28 pt slider thumb, a 4 pt track) imitate iOS by eye. Apple publishes the 44 pt default control size and no other control geometry. The switch and slider thumbs are white in both schemes, as iOS draws them.
- The Apple renderer draws tabs as a static specimen of a segmented control, with no tab roles and no tabindex. The WAI-ARIA tabs keyboard pattern (arrow keys, Home and End, roving focus) is not built.
- The renderer's glyphs are plain strokes. SF Symbols is Apple's licensed set and cannot ship in a page.
- SF Pro's licence does not allow it on the web, so the Apple frame's face stack puts Inter after `-apple-system`. An Apple device draws SF Pro, and any other draws Inter.
- Apple's values for the semantic backgrounds, `label`, `separator` and the translucent fills are the system's resolved colours as iOS has drawn them. The UIKit docs name each colour and list no values. They are not checked against a device on iOS 26. The system colours and grays are HIG Color's swatches.
- A theme that sets `color.accent.default` must set `color.on-accent.default` too, and `color.text.accent` on a theme that sets the accent's text itself. The core resolves Apple's family for every project that lists the addon. Apple's on-accent is the black that reads on its own blue. A brand accent it cannot read on fails the build naming the platform.
- `type.heading` is Title 3 in its emphasized (semibold) weight and `type.label` is Headline, so Apple's headline is the same size as its body. The order of `type.title` over `type.heading` holds (28 pt over 20 pt).
- The corner scale (10, 12, 14 pt) is judged: Apple publishes no corner radii. Spacing, motion, elevation and the state opacities are kept from `neutral` for the same reason.
- Apple's `success`, `warning` and `info` colours are HIG Color's green, orange and cyan, our pairing of them with those jobs.
- The core ships its TypeScript source and runs on Bun only. Its sources use the `Bun` global, so a typecheck needs Bun's type definitions.
- Studio writes a mode's edit to `[modes.<mode>.<table>]` whenever the theme or its kit states its modes. After the build it checks that the edited mode reads the new value, comparing values as values (`.5rem` is `0.5rem`). Otherwise it puts theme.toml back and says so.
- Studio edits a value written on one line as a string or a number. One written as an inline table or a list fails and names the key. A theme.toml that already holds `[modes.<mode>]` as an inline table cannot take a new table for that mode.
- Studio adds a new role to `[roles]` (or `[modes.<mode>.roles]`). A theme.toml that writes its roles as sub-tables, such as `[roles.color]`, cannot take a new key there. The edit fails as invalid TOML, names the role, and writes nothing. Editing a role already set in a sub-table works.
- Studio edits palette colours and the colour, length and number roles. Text styles, platform roles, component tokens, modes and fonts are edited in theme.toml by hand until the editor grows them.
- shortcut: each studio edit is saved and built at once, with no unsaved preview or undo, since theme.toml is in version control. Add a draft step when a kit wants to try values without writing them.
- `obsidian` and `mealie` take each colour they use as an option, since the core has only the neutral roles. The full role set brings them back to roles, and `[mealie]` and the Minimal slots then read the role table.
- `template` lists `from` once per build. A template added after the last build is not an input until it is built, and `breacan check` then fails for the file it would write.
- The version in each generated header comes from a `VERSION` file at the project root, and a project with none leaves it out. `theme.toml` has no version key.
