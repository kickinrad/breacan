<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Studio

`@breacan/studio`, a default addon `init` installs, adds the command `breacan studio [--port <n>] [--dev <url>]`. It serves a page on 127.0.0.1 (port 4400 by default; `0` picks a free one) and prints its address.

The page has a header, a navigator and the views. The header shows the theme's name, its foundation ("Foundation: Material 3") and the kits it uses by name, the mode switch, and a check badge. The badge counts the problems `breacan check` finds, or says the build fails, and opens the Theme page. Studio's own chrome takes the scheme of the mode the header shows.

The navigator lists six places: Theme, Library, Adaptations, Outputs, Project and Tokens. Each place's link opens its first page. While a place is open, its other pages show under it: Roles and Review under Theme, each adaptation under Adaptations, the addons' panels under Outputs, and the project's own screens, panels and actions under Project. The Library lists its own pages in its panel.

A view's page names its place (`client/navigator.js`). Studio names each design language from `src/names.ts`: Breacán (the `neutral` base), Material 3 and Apple.

The Adaptations place has a page for each design language the project's outputs draw the theme in, such as Material 3 or Apple (`GET /api/adaptations`). The head names the language and marks it Native when the theme stands on it, that is, when its language is in the foundation's chain, kits included. Under it sit the outputs that use the language, each with its Look. The translation table has a section for each part of a Look (Colour, Type, Shape, Spacing, Motion, Elevation, Icons) and a row for each role the language sets. A row gives the theme's value in the header's mode and where it comes from, the language's own value and where that comes from ("From Apple", "Computed" or "Our pick"), and, for each output that has a Look in the language, whether the output takes the language's value or keeps the theme's. Which one an output takes follows its Look: a part set to the language takes the language's value, even where the theme set its own. On a narrow screen a row stacks, each value under its column's name.

The Outputs page lists the project's outputs under Apps, Tools and Agents (`GET /api/outputs`), from each output's `group`; an output with no group lists last, under Other. Each output shows what it is for (`summary`), its snippet with a Copy button (`snippet`), its files, each opening as plain text, and whether they are current: they match the receipt, they differ from it, or no build has written them. It shows each Look it has, as the four presets and a switch for each part, the adaptation it links to, and what it adds: a preview in the Library, panels, checks and actions. Choosing a preset or switching a part calls `POST /api/look`, which writes the option to `breacan.config.ts` and builds, the same as `breacan look` does through the core's `writeLook`. The Library's columns and the Adaptations table follow the build. A Look the build refuses (a contrast pair it breaks) shows the build's own message beside the Look, and the config stays as it was.

The Tokens page lists the core roles and the palette colours in the header's mode, filtered first by kind (Colour, Type, Shape, Space, Motion, Elevation, Icons), then by the sources that kind holds. Each row has the token, its value and one source badge: the theme's name ("This theme" when theme.toml has none), a kit by its name, or the foundation's. The sources come from `breacan check --json` (see [check --json](commands.md#check---json)); a token with no entry is the foundation's. A text style is one row per field, so each value has one source. Two sources with the same name, such as a kit with the theme's own name, read apart, and filter apart. While the theme does not build, the page shows the last good build and says so.

The Library opens on the first component. A panel beside the navigator lists the spec's components and screens, and each output's own previews, such as Material's elevation levels. A preview is a section of a renderer's page with an `id` that marks no component or screen, named by its heading. The panel filters by source: All, Shared (the spec's own), an output that adds previews, or Project, which lists the project's own screens once the Project place adds them. Below 48rem two selects stand in for the panel: one for the source and one for the page.

The compare bar above the frames picks four things:

- **Columns:** the theme, each adaptation and Project live. There is one column per output that has a renderer (see [Renderers](addons.md#renderers)), in the config's order. The column of an output that serves no platform reads the theme's name, since it draws the theme with no platform applied. Each other column reads its design language's name, such as "Material 3". One column always stays ticked. An output's own preview shows in its column alone, and the bar says the others lack it.
- **Both modes:** a frame per mode in each column. The header's switch picks the one mode otherwise. A theme with one mode offers no choice.
- **Size:** Phone (390 px wide), Tablet (820 px) or Desktop (1280 px). Each frame draws at that width, scaled to fit its column down to half. Past that the columns stack as rows.
- **States and variants:** for a component, a chip group for each variant axis (such as emphasis and tone) and one for its states. With no chip pressed, the frames show every case the renderers' galleries draw (`data-case`). A chip narrows them to the cases with that value, and All clears them. Below 48rem the chips fold away.

The frames are `web` from `breacan/web`, `material` from `@breacan/material` and `apple` from `@breacan/apple` when the project lists those addons. Each frame shows only the chosen screen's section (`data-screen`), component's section (`data-component` with no `data-variant`) or preview, at its top, and the frames scroll together. A frame whose page has no such section says so in its column's caption.

A component's caption shows a source badge, such as "From Material 3 · Radio button". It comes from the frame's section (`data-source`, `data-source-name`, `data-source-cite`) and links to the spec when the section cites it. Below 48rem wide, the panel, the bar and the columns stack.

Each frame is the page the core's `render(name)` returns, drawn from theme.toml as it is now. It is served at `/frame/<output>/`, with the page's own files beside it at `/frame/<output>/<path>`. Studio loads each face the page's stylesheets name that it ships (Google Sans Flex, Roboto Flex, Inter and Material Symbols Outlined), with its files at `/frame/<output>/fonts/`. The Apple frame draws in SF Pro on an Apple device and in Inter elsewhere.

An output that fails to draw gets a frame that shows its message ("NAME could not be drawn"), and the other frames still draw. Its group stays in the panel with a not-drawn note above any previews it drew before, and studio's log gives the cause. While theme.toml does not build, each frame keeps the last page it drew, and a note above the frames says so. A project with no output that draws a preview gets a line that says to add one.

The mode pins each frame to one of the theme's modes, through `data-theme` on the frame's root. `--dev <url>` adds the Project live column, with the project's own pages from its dev server, off until ticked. That frame is another origin, so it shows its page as it is, and the mode does not reach it.

The address's hash holds the view, the name and the inspected part. It also holds every choice the Library makes, so a reload or a copied link opens the same view. An example is `#view=component&name=switch&cols=web,material&mode=day&modes=all&size=tablet&show=selected&from=shared`. A choice left at its default stays out of the hash.

A link with no view, or one studio does not have, opens the Theme page. A link with a column, size or source studio lacks says so and shows the rest. At 390 px wide the navigator, the Library and the inspector stack, and every control stays on screen.

An addon's panel opens under Outputs, listed by its title. A panel of the project's own addon (see [A project's own addon](addons.md#a-projects-own-addon)) opens under Project instead. It draws in a frame with `sandbox` and no `allow-same-origin` or `allow-scripts`. The frame has an opaque origin, so the panel cannot call the edit API. It draws the mode the header shows. Studio serves it at `/panel/<output>/?mode=<mode>`, with its files at `/panel/<output>/<path>`, apart from the frames' `/frame/` paths.

Each panel draws in its own worker, so a slow panel never holds up another. A panel that throws shows its message, and one that takes over 10 s is ended and says so. The other panels still draw. Studio keeps each drawn panel for its mode. A build, or a change to theme.toml, its kits or the config, replaces it.

A panel file's path must be relative. It may start with one `./` but has no other `.` or `..` segment, no empty segment and no backslash. A panel that names another fails with its reason. design-md's panel shows the `DESIGN.md` for the mode, rendered, with its front matter as tables. mealie's shows Mealie's theme on a sample recipe page.

Studio opens on the Theme page, a specimen of the theme from `GET /api/theme`. A fact that cannot be read says why beside the others. The head shows the theme's name in its display face, its foundation and kits, and the check's verdict.

Colour roles draws each mode on its own surface, side by side. Each role shows a sample of its colour with the text that reads on it, its name and its value. A line counts who set the roles: the theme's, each kit's, and the foundation's, from the sources in the `report` of the snapshot the frames show (`snapshot()`). A role links to its field on the Roles page.

The palette shows each colour in every mode side by side, grouped by what its roles colour: accents, status colours, surfaces and text, on colours, and those no role uses. Each names its source. Picking one opens its editor in the mode the header shows, which names the modes an edit reaches and how many roles it colours. A refused edit's reason shows in that editor. A form below the palette adds a colour in that mode. It refuses a name the palette has and a missing hex before it sends anything.

Type draws each text style in its own face, size, weight and tracking, with the style's job as its sample. Studio loads the faces it ships, from `/fonts.css` and `/fonts/<file>`. Corners and Spacing draw each size. Live components draws the button, switch and text field, each with its source badge. They draw in the frame of the output that draws the theme on its foundation, or else the theme as it is.

Guidance shows the kit's design rules from `notes.md` beside theme.toml, or beside the nearest kit's, as headings, paragraphs and lists.

Check, under the head when there are problems, lists each problem `breacan check` finds. It holds the outputs to the receipt afresh whenever the page asks, so an output edited by hand shows without a build. A request reads neither theme.toml nor a kit. Studio watches theme.toml, each kit it names and `breacan.config.ts`, and a change to one is read once, before the next request answers. A kit named by a package that is not installed shows once installed after the next watched change or a restart. A contrast problem is one folded row per role. It folds the surfaces the role fails on, with the ratio it needs, and each mode and platform it fails in, with that place's own ratio.

A row also names the component parts the role reaches, each linking to the inspector. The role links to the Roles page, with its field focused. The build's own message shows once, as one line.

Studio reads `breacan.config.ts` again when that file changes. So the badge counts what `breacan check` prints, and a config that does not load is the problem it shows.

`shortcut: files breacan.config.ts imports are read once; restart studio after editing them. Upgrade when Bun can evict a module.`

A hand edit to an output shows once, in Check. Studio rebuilds when theme.toml changes, so the line does not tell the reader to run the build. A Rebuild button builds again over the files, so an edit made by hand to one is lost. `POST /api/rebuild` answers only a page this server serves.

`GET /file/<path>` opens a file an output wrote, as plain text. Only a file the receipt lists opens, and only a regular file inside the project, by its real path. A link that leads out of the project opens nothing.

Studio opens on a theme that does not build. That covers a missed contrast floor, a theme.toml that does not parse and a base that is missing. The frames say that no build has drawn yet, and the Theme page gives the reason in place of the specimen. The modes come from theme.toml. The first build that works draws the frames.

Each view is a folder in `packages/studio/src/views/`, which studio lists at start, so a new view changes no other file. It may hold `server.ts` (its share of the state and its routes), `client.js` (its part of the page) and `style.css`. The comments in `server.ts` and `client/main.js` give each file's shape. The Library view's `onFrameLoad` hands another view each frame's page as it loads.

The inspector is the column beside the Library's frames. A click on a part in any frame opens it, matched against the renderer's anatomy table (see [Renderers](addons.md#renderers)) and the instance's `data-variant` and `data-state`. When one spot holds several parts, such as a slider's track, fill and thumb, the inspector lists them to pick from.

For the keyboard, a skip link after the navigator leads to the list of the chosen component's parts, and Enter on one opens it. Enter on a focused part in a frame opens that part. Esc in a changed field puts its value back, and otherwise closes the inspector.

The hash's `part` is the part's component token path without `comp.` and the property. On the button's page that is `part=outlined.danger.root`; on a screen it names the component too, as in `part=text-field.input`.

For each property the part sets, the inspector names its component token, such as `comp.button.root.background`. It names the role the token uses, such as `color.accent.default`, or says the spec sets the value. It gives the value in the chosen mode. It says who set that value: the theme's name (theme.toml or an input), a kit, a design language by name, or the component's default. It also gives the part's contrast pair, its ratio, the ratio its role needs, and whether it passes.

The values are the inspected frame's: the frame last clicked while its column shows, else the first column's. A platform's frame reads them from that platform's resolution (the snapshot's `resolved.platforms`). The source comes from that frame's chain, through `resolved.mappings`: the first base that publishes, derives or judges the role, or else the nearest that keeps it. It reads "From Material 3", "Computed" or "Our pick". When a frame draws a role with another value than its resolution gives, as an output's [Look](look.md) can, the inspector names both.

A theme's `[contrast.exceptions]` entry for that pair lowers the floor, as the build's check does, and the inspector names the exception.

A role that `[roles]` takes (a colour, a length or a number) has an edit field. The field says first the modes an edit reaches and how many parts of the spec use the role, each variant's part counted once. Reset removes the theme's value, so the inherited one returns.

The frames mark the inspected part with a solid outline. A dashed one marks each other part that draws the role being edited, in its own variant and state. A line in the inspector says what each outline means.

An edit that does not build, such as one that breaks a contrast floor, keeps the refused value in the field, marked invalid. The reason shows once, by the field: this part's failing pair first, and the build's other lines folded behind "and N more". An edit studio does not answer, or cannot reach, says its outcome is unknown and offers to read the theme again.

The Roles page sets each role `[roles]` takes, in folded groups, and says which modes an edit reaches. A refused edit's reason shows below that line.

Every edit, from the inspector, the palette or the Roles page, is in the chosen mode. It writes the theme's plain tables for the default mode, or `[modes.<mode>.palette]` and `[modes.<mode>.roles]` for another. A theme with no `[modes]` of its own has one set of tables for every mode. A role set back to "As it starts" loses its line.

Each edit changes one line of theme.toml (`packages/core/src/toml-edit.ts`, which `breacan review` shares). A key already set keeps its spelling and comment. A new key joins its own table in the spelling the table uses, or a new table beside its kin. Studio writes the new text to a file beside theme.toml's real path, with its mode, and renames it over the old one, so a crash never leaves theme.toml half written. A symlinked theme.toml stays a link. Then studio builds, as `breacan build` does, and every open page reloads its frames. An edit whose build fails puts theme.toml back as it was and shows the build's message. A Look change's build that runs past two minutes is stopped and fails the same way, saying so, so a stuck addon cannot hold later edits (`BREACAN_BUILD_TIMEOUT` sets the seconds).

A change to theme.toml on disk also rebuilds and reloads. One that does not build, or a file that cannot be read, shows why and writes nothing. The problem stays on screen until a build succeeds, in a page opened later too. If an edit's build fails after theme.toml changed on disk, studio leaves the file as it is and builds it in turn. An edit that cannot reach the server, or a page that loses it, says so in the status line.

The server answers only to `127.0.0.1` and `localhost` on its port, so a DNS-rebinding page can neither read the theme nor edit it. It takes an edit only as JSON from its own origin.

## Review

Review, under Theme, lists every problem `breacan check` finds, the core's and each addon's check (its kind reads as the check and its addon, such as "Brand · app"). Each problem shows Fix, Edit and Approve, and one it lacks shows disabled with its reason, such as "No automatic fix". Fix sets the value the problem names. Edit goes to the Roles page for a colour, and names the file for any other problem. Approve takes a reason a person types, and writes it through the same core path as [`breacan review`](commands.md#review). An approval with no reason is never sent, and studio never answers for the person. An approval recorded with no reason yet shows as pending until one is given. Fix and Approve rebuild, and the list redraws only when the problems change, so a reason being typed stays.

`GET /api/review` gives the problems with their fixes and approvals, and `POST /api/review` takes `{ fix: <id> }` or `{ approve: <id>, reason }`. Both come from the studio page only.

## Project

A project's own addon (`own: true`, see [A project's own addon](addons.md#a-projects-own-addon)) shows under Project. Its screens (`screen`) and panels (`panel`) draw in a sandboxed frame in the mode the header shows, at `/screen/<output>/` and `/panel/<output>/`, as a panel is served. Its checks show in Review.

Actions lists every action the project's addons add, with its summary. Running one opens a dialog that asks the action's question. The dialog is a step in the page: it stops other websites and replayed requests, using a single-use token that `POST /api/ask` issues and `POST /api/act` spends. It does not stop a program on your computer. Any program running as you can run an action, as it can with `breacan action --yes`. The line the action returns shows under it.
