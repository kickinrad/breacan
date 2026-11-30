<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Studio

`@breacan/studio`, a default addon `init` installs, adds the command `breacan studio [--port <n>] [--dev <url>]`. It serves a page on 127.0.0.1 (port 4400 by default; `0` picks a free one) and prints its address.

The page has a header, a navigator and the views. The header shows the theme's name, its base chain as `theme().bases` gives it (`material ← neutral` for a theme on Material), the mode switch, and a check badge. The badge counts the problems `breacan check` finds, or says the build fails, and opens the Theme page. The navigator lists the screens and components of the spec, the Theme page, the Palette page and the Panels page.

A screen or a component opens in the compare row. It holds a frame for each output that has a renderer (see [Renderers](addons.md#renderers)), side by side, in the config's order. The frames are `web` from `breacan/web`, `material` from `@breacan/material` and `apple` from `@breacan/apple` when the project lists those addons.

Each frame shows only the chosen screen's section (`data-screen`) or component's section (`data-component` with no `data-variant`), at its top, and the frames scroll together. A frame whose page has no such section says so in its caption. A tab above the row switches to one platform's whole page, scrolled to the choice. Below 48rem wide, the row opens on the first platform's tab, since frames side by side do not fit.

Each frame is the page the core's `render(name)` returns, drawn from theme.toml as it is now. It is served at `/frame/<output>/`, with the page's own files beside it at `/frame/<output>/<path>`.

A renderer that fails gets a frame that shows its message, and the other frames still draw. While theme.toml does not build, each frame keeps the last page it drew, and a note above the row says so. A project with no renderer gets a line that says to add one.

The mode switch pins every frame to one of the theme's modes, through `data-theme` on the frame's root. `--dev <url>` adds a tab with the project's own pages from its dev server. That frame is another origin, so the mode switch does not reach it.

The address's hash holds the view, the tab, the mode and the inspected part, so a copied link opens the same view. An example is `#view=component&name=slider&tab=material&mode=night`. A link with no view, or one studio does not have, opens the first screen in the compare row. At 390 px wide the navigator, the frame and the inspector stack, and every control stays on screen.

An addon's panel opens under Panels, listed by its title. It draws in a frame with `sandbox` and no `allow-same-origin` or `allow-scripts`. The frame has an opaque origin, so the panel cannot call the edit API. It draws the mode the header shows. Studio serves it at `/panel/<output>/?mode=<mode>`, with its files at `/panel/<output>/<path>`, apart from the frames' `/frame/` paths.

Each panel draws in its own worker, so a slow panel never holds up another. A panel that throws shows its message, and one that takes over 10 s is ended and says so. A panel file's path must be relative. It may start with one `./` but has no other `.` or `..` segment, no empty segment and no backslash. A panel that names another fails with its reason. Studio keeps each drawn panel for its mode until a build, or a change to theme.toml, its kits or the config, replaces it. The other panels still draw. design-md's panel shows the `DESIGN.md` for the mode, rendered, with its front matter as tables, and mealie's shows Mealie's theme on a sample recipe page.

Each view is a folder in `packages/studio/src/views/`, which studio lists at start, so a new view changes no other file. It may hold `server.ts` (its share of the state and its routes), `client.js` (its part of the page) and `style.css`. The comments in `server.ts` and `client/main.js` give each file's shape. The compare view's `onFrameLoad` hands another view each frame's page as it loads.

The inspector is the column beside the compare row and the platform tabs. A click on a part in any frame opens it, matched against the renderer's anatomy table (see [Renderers](addons.md#renderers)) and the instance's `data-variant` and `data-state`. When one spot holds several parts, such as a slider's track, fill and thumb, the inspector lists them to pick from.

For the keyboard, a skip link after the navigator leads to the list of the chosen component's parts, and Enter on one opens it. Enter on a focused part in a frame opens that part. Esc in a changed field puts its value back, and otherwise closes the inspector.

The hash's `part` is the part's component token path without `comp.` and the property. On the button's page that is `part=outlined.danger.root`; on a screen it names the component too, as in `part=text-field.input`.

For each property the part sets, the inspector names its component token, such as `comp.button.root.background`. It names the role the token uses, such as `color.accent.default`, or says the spec sets the value. It gives the value in the chosen mode. It says where that value was set: theme.toml, a kit, a base, an input or the spec. It also gives the part's contrast pair, its ratio, the ratio its role needs, and whether it passes.

The values are the inspected frame's: the platform tab's, else the frame last clicked. A platform's frame reads them from that platform's resolution (`platforms()`). The source comes from that frame's base chain, through `mappings()`. It is the first base that publishes, derives or judges the role, or else the nearest that keeps it. When a frame draws a role with another value than its resolution gives, as Apple's dial can, the inspector names both.

A theme's `[contrast.exceptions]` entry for that pair lowers the floor, as the build's check does, and the inspector names the exception.

A role that `[roles]` takes (a colour, a length or a number) has an edit field. The field says first which table the edit writes, such as `[modes.night.roles]`. It names the modes that read that table and how many parts of the spec use the role, each variant's part counted once. Reset removes the theme's value from that table, so the inherited one returns.

The frames mark the inspected part with a solid outline. A dashed one marks each other part that draws the role being edited, in its own variant and state. A line in the inspector says what each outline means.

An edit that does not build, such as one that breaks a contrast floor, keeps the refused value in the field, marked invalid. The reason shows once, by the field: this part's failing pair first, and the build's other lines folded behind "and N more". An edit studio does not answer, or cannot reach, says its outcome is unknown and offers to read the theme again.

The Palette page groups the palette colours by what their roles colour: accents, status colours, neutrals, on colours, and those no role uses. Each colour names the roles that use it in each mode, and the modes an edit of it reaches. Below them, the page sets each role `[roles]` takes. A refused edit's reason shows below the scope line.

Every edit, from the inspector or the Palette page, is in the chosen mode: the theme's plain tables for the default mode, or `[modes.<mode>.palette]` and `[modes.<mode>.roles]` for another; a theme with no `[modes]` of its own has one set of tables for every mode. A role set back to "From the base" loses its line. Each edit changes one line of theme.toml (`packages/studio/src/toml-edit.ts`): a key already set keeps its spelling and comment, and a new key joins its own table in the spelling the table uses, or a new table beside its kin. Then studio builds, as `breacan build` does, and every open page reloads its frames. An edit whose build fails puts theme.toml back as it was and shows the build's message. A change to theme.toml on disk also rebuilds and reloads; one that does not build, or a file that cannot be read, shows why and writes nothing, and the page shows that problem until a build succeeds, a page opened later included. When a build after an edit fails but theme.toml changed on disk meanwhile, studio leaves the file as it is and builds it in turn. An edit that cannot reach the server, or a page that loses it, says so in the status line.

The server answers only to `127.0.0.1` and `localhost` on its port, so a DNS-rebinding page can neither read the theme nor edit it, and it takes an edit only as JSON from its own origin.
