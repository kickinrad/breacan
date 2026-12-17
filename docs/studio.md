<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Studio

`@breacan/studio`, a default addon `init` installs, adds the command `breacan studio [--port <n>] [--dev <url>] [--addon <path>]`. It serves a page on 127.0.0.1 (port 4400 by default; `0` picks a free one) and prints its address.

The page has a header, a navigator and the views. The header shows the theme's name, its foundation ("Foundation: Material 3", or "Foundation: Tartan" on the built-in one) and the kits it uses by name, the mode switch, and a check badge. The badge shows only when something fails. It counts the problems `breacan check` finds, or says the build fails when the check stops at the build, and opens the review panel on the place that shows (see [Review](#review)). Studio's own chrome takes the scheme of the mode the header shows.

The navigator lists three places: Theme, Preview and Files. A fourth, Project, shows only when the project's own addon adds a screen, a panel or an action. Each place's link opens its first page. While a place is open, its other pages show under it: Tokens under Theme, and the project's own screens, panels and actions under Project. Preview lists its own pages in its panel.

A view's page names its place (`client/navigator.js`). Studio names each design system from `src/names.ts`: Tartan, Material 3, Apple HIG, Fluent 2, and another by its own name.

The Files page has a card for each of the project's outputs that writes a file (`GET /api/files`). An output the last build ran and that wrote nothing has no card, unless it has an error or is out of date. The cards sit in four groups, from each output's `group`: Your apps, App themes, Tools and Agents. An output with no group lists last, under Other. A card holds no controls. It shows the output's name, what it is for (`summary`), and whether its files match the receipt, differ from it, or are not built yet.

Under that sit the output's files, each opening as plain text. The files at the top of the folder they share come first, then the nested ones, each level in path order. Past five, the rest fold. On the Web card, the files in the Web output's fonts folder (its `path` and `fonts` options) fold apart, behind one closed "N font files" line. They stay unfolded when that folder also holds the stylesheets, as with `fonts: "."`. Each file of an app names its platform: the one its path names, such as `tokens.ios.ts`, else each platform that is on that the output runs on.

Tokens, under Theme, lists the core roles and the palette colours in the header's mode (`GET /api/tokens`). It filters first by kind (Colour, Type, Shape, Space, Motion, Elevation, Icons), then by the sources that kind holds. Each row has the value's name, the value and one source badge: the theme's name ("This theme" when theme.toml has none), a kit by its name, or the foundation's. A text style is one row per field, so each value has one source. While the theme does not build, the rows are the last good build's, with a line that says so.

The sources come from `breacan check --json` (see [check --json](commands.md#check---json)); a value with no entry is the foundation's. Two sources with the same name, such as a kit with the theme's own name, read apart, and filter apart.

A row the editor can change, each role `[roles]` takes (a colour, a length or a number), has Edit. It opens the role's control under the row, with a line on which modes an edit reaches. A colour picks a palette colour, a hex of its own, or "As it starts"; a length or a number takes a value, and an empty field gives the value back. A change goes to `POST /api/edit`, and the new value fills the row once the build is done. A refused edit's reason shows under the control.

Preview opens on the first component. It shows one column for each [platform](glossary.md) that is on: Web, iOS and Android, from the snapshot's `report.platforms`. A platform that is off, with `false` under `platforms` in `breacan.config.ts`, has no column. Each column draws in its device, in CSS alone: a browser window for Web and a phone for iOS and Android.

Above each column sit the system the platform follows, by name, and its [blend](blend.md). A platform that follows Tartan shows "Tartan" and has no blend. Otherwise the blend has four stops: Theme, Branded, Tinted, then the system's own name, such as Apple HIG. It stays folded while it is at Theme. A stop writes `platforms` in `breacan.config.ts` through the core's `writeBlend`, as `breacan blend` does, then builds, and every frame draws again. A refused change says why under the stops, and the config stays as it was. Fine-tune opens the seven parts, each a switch between the theme and the system. See the values opens the side-by-side table in the header's mode: for each role the system sets, the theme's value, the system's value, where it comes from, and which one the platform takes. Studio adds no way to turn a platform on or off, or to pick the system it follows; the config holds both (`POST /api/blend` takes `{ platform, changes }`, and `GET /api/blend?platform=<platform>` gives the table).

A panel beside the navigator lists the spec's components and screens, and each column's own previews, such as Material's elevation levels. A preview is a section of a column's page with an `id` that marks no component or screen, named by its heading. The panel filters by source: All, Shared (the spec's own), a column that adds previews, or Project, which lists the project's own screens once the Project place adds them. Below 48rem two selects stand in for the panel: one for the source and one for the page.

The compare bar above the frames picks four things:

- **Columns:** each platform that is on, by name, each of the project's own screens, by its title, and Project live. One column always stays ticked. A column's own preview shows in that column alone, and the bar says the others lack it.
- **Both modes:** a frame per mode in each column. The header's switch picks the one mode otherwise. A theme with one mode offers no choice.
- **Size:** Phone (390 px wide), Tablet (820 px) or Desktop (1280 px), for the browser. A phone's frame always draws at 390 px. Each frame draws at its width, scaled to fit its column down to half. Past that the columns stack as rows.
- **States and variants:** for a component, a chip group for each variant axis (such as emphasis and tone) and one for its states. With no chip pressed, the frames show every case the renderers' galleries draw (`data-case`). A chip narrows them to the cases with that value, and All clears them. Below 48rem the chips fold away.

A column draws with the renderer the core's `drawer(platform)` picks (see [Renderers](addons.md#renderers)): the one of the system the platform follows, such as `apple` from `@breacan/apple` for iOS, else Tartan's, the core's own, on that system's values. Each frame shows only the chosen screen's section (`data-screen`), component's section (`data-component` with no `data-variant`) or preview, at its top, and the frames scroll together. A frame whose page has no such section says so in its column's caption.

A component's caption shows a source badge, such as "From Material 3 · Radio button". It comes from the frame's section (`data-source`, `data-source-name`, `data-source-cite`) and links to the spec when the section cites it. Below 48rem wide, the panel, the bar and the columns stack.

Each frame is the page the core's `render(name, platform)` returns, drawn from theme.toml as it is now with that platform's values. It is served at `/platform/<platform>/`, with the page's own files beside it at `/platform/<platform>/<path>`. The Theme page's live components draw an output's page with no platform, at `/frame/<output>/`. Studio loads each face the page's stylesheets name that it ships (Google Sans Flex, Roboto Flex, Inter and Material Symbols Outlined), with its files beside the page under `fonts/`. The Apple frame draws in SF Pro on an Apple device and in Inter elsewhere.

A column that fails to draw gets a frame that shows its message ("iOS could not be drawn"), and the other frames still draw. Its group stays in the panel with a not-drawn note above any previews it drew before, and studio's log gives the cause. While theme.toml does not build, each frame keeps the last page it drew, and a note above the frames says so. A project with no platform on gets a line that says to add what it builds with, such as breacan/web.

A screen of the project's own addon (see [Screens](addons.md#screens)) is a column too, so a 16:9 television screen can sit beside a desktop one, or beside Web, iOS and Android. It starts unticked while a platform is on; with none on, the screens show. Its caption gives its size, such as "TV, 1280 × 720". It draws its whole page at the size its `viewport` names, in a device to match: a phone, a tablet, a television on a stand, or a browser window for a desktop or a size given in px. It keeps its shape, scaled down to fit its column both ways, so it never makes the columns stack. A screen with no `viewport` draws as Web does, at the Size chosen. The column is `screen:<name>` in the address's `cols`, and studio draws it from `/screen/<name>/?mode=<mode>`.

A screen's frame has `sandbox` with `allow-same-origin` alone, and its page comes with a CSP to match (`sandbox allow-same-origin`). It runs no script and sends no form, so it cannot call the edit API, but studio can read its page. When the screen returns an anatomy table, a click on a part it marks opens the inspector, as in a renderer's frame.

The mode pins each frame to one of the theme's modes, through `data-theme` on the frame's root. A screen draws the mode itself, from its address. `--dev <url>` adds the Project live column, with the project's own pages from its dev server, off until ticked. That frame is another origin, so it shows its page as it is, and the mode does not reach it.

`--addon <path>` (repeatable) loads one or more external addon modules for that studio session only, without editing `breacan.config.ts`. A kit author can preview a consumer app's screens alongside the kit (`breacan studio --addon ../my-app/design/addon.ts`) without coupling the kit to the app. A missing path, bad default export, or contract mismatch fails before the server starts, naming the path. Files read by those screens through `context.read()` or `context.readBytes()` are watched live, so edits redraw the screen without a restart.

The address's hash holds the view, the name and the inspected part. It also holds every choice Preview makes, and `review=open` while the review panel shows, so a reload or a copied link opens the same view. An example is `#view=component&name=switch&cols=web,ios&mode=day&modes=all&size=tablet&show=selected&from=shared`. A choice left at its default stays out of the hash.

A link with no view, or one studio does not have, opens the Theme page. A link with a column, size or source studio lacks says so and shows the rest. At 390 px wide the navigator, Preview and the inspector stack, and every control stays on screen.

A panel of the project's own addon (see [A project's own addon](addons.md#a-projects-own-addon)) opens under Project, listed by its title; another addon's panel shows nowhere in studio. A panel draws in a frame with `sandbox` and no `allow-same-origin` or `allow-scripts`. The frame has an opaque origin, so the panel cannot call the edit API. It draws the mode the header shows. Studio serves it at `/panel/<output>/?mode=<mode>`, with its files at `/panel/<output>/<path>`, apart from the frames' `/frame/` paths.

Each panel draws in its own worker, so a slow panel never holds up another. A panel that throws shows its message, and one that takes over 10 s is ended and says so. The other panels still draw. Studio keeps each drawn panel for its mode. A build, or a change to theme.toml, its kits or the config, replaces it.

A panel file's path must be relative. It may start with one `./` but has no other `.` or `..` segment, no empty segment and no backslash. A panel that names another fails with its reason.

Studio opens on the Theme page, a specimen of the theme from `GET /api/theme`. A fact that cannot be read says why beside the others. The head shows the theme's name in its display face, its foundation and kits, and the check's verdict.

Colour roles draws each mode on its own surface, side by side. Each role shows a sample of its colour with the text that reads on it, its name and its value. A line counts who set the roles: the theme's, each kit's, and the foundation's, from the sources `report()` gives. A role links to its row of Tokens, with its control open.

The palette shows each colour in every mode side by side, grouped by what its roles colour: accents, status colours, surfaces and text, on colours, and those no role uses. Each names its source. Picking one opens its editor in the mode the header shows, which names the modes an edit reaches and how many roles it colours. A refused edit's reason shows in that editor. A form below the palette adds a colour in that mode. It refuses a name the palette has and a missing hex before it sends anything.

Brand assets shows when the theme has [brand assets](theme.md#brand-assets), and is hidden when it has none. It draws them on the surface of the mode the header shows, each in the file that mode uses. A tile repeats to fill its box. Each has its slot's name in words, its text and who supplied it. `GET /asset/<slot>?mode=<mode>` serves one image. It serves the files of the build the page shows. A file that has gone since, or has become a symlink, is refused.\n\nType draws each text style in its own face, size, weight and tracking, with the style's job as its sample. Studio loads the faces it ships, from `/fonts.css` and `/fonts/<file>`. Corners and Spacing draw each size. Live components draws the button, switch and text field, each with its source badge. They draw in the frame of the output that draws the theme on its foundation, or else the theme as it is.

Guidance shows the [guidance chain](glossary.md) as headings, paragraphs and lists: the foundation's, then each kit's `notes.md`, then the one beside theme.toml. A heading outside [the sections](../packages/design-md/README.md#notesmd) shows as an error.

Check, under the head when there are problems, lists each problem `breacan check` finds. It reads them afresh whenever the page asks, so a file edited by hand shows without a build. A contrast problem is one folded row per role. It folds the surfaces the role fails on, with the ratio it needs, and each mode and platform it fails in, with that place's own ratio.

A row also names the component parts the role reaches, each linking to the inspector. The role links to its row of Tokens, with its field focused. The build's own message shows once, as one line.

Studio reads `breacan.config.ts` again when that file changes. So the badge counts what `breacan check` prints, and a config that does not load is the problem it shows.

`shortcut: files breacan.config.ts imports are read once; restart studio after editing them. Upgrade when Bun can evict a module.`

A hand edit to an output shows once, in Check. Studio rebuilds when theme.toml changes, so the line does not tell the reader to run the build. A Rebuild button builds again over the files, so an edit made by hand to one is lost. `POST /api/rebuild` answers only a page this server serves.

`GET /file/<path>` opens a file an output wrote, as plain text. Only a file the receipt lists opens, and only a regular file inside the project, by its real path. A link that leads out of the project opens nothing.

Studio opens on a theme that does not build. That covers a missed contrast floor, a theme.toml that does not parse and a base that is missing. The frames say that no build has drawn yet, and the Theme page gives the reason in place of the specimen. The modes come from theme.toml. The first build that works draws the frames.

Each view is a folder in `packages/studio/src/views/`, listed by name in `packages/studio/src/server.ts`. It holds `server.ts` (its share of the state and its routes), `client.js` (its part of the page) and `style.css`. The comments in `server.ts` and `client/main.js` give each file's shape. Preview's view (`views/library/`) has `onFrameLoad`, which hands another view each frame's page as it loads.

The inspector is the column beside Preview's frames. A click on a part in any frame opens it, matched against the renderer's anatomy table (see [Renderers](addons.md#renderers)), or a screen's own, and the instance's `data-variant` and `data-state`. When one spot holds several parts, such as a slider's track, fill and thumb, the inspector lists them to pick from.

For the keyboard, a skip link after the navigator leads to the list of the chosen component's parts, and Enter on one opens it. Enter on a focused part in a frame opens that part. Esc in a changed field puts its value back, and otherwise closes the inspector.

The hash's `part` is the part's component token path without `comp.` and the property. On the button's page that is `part=outlined.danger.root`; on a screen it names the component too, as in `part=text-field.input`.

For each property the part sets, the inspector names its component token, such as `comp.button.root.background`. It names the role the token uses, such as `color.accent.default`, or says the spec sets the value. It gives the value in the chosen mode. It says who set that value: the theme's name (theme.toml or an input), a kit, a design system by name, or the component's default. It also gives the part's contrast pair, its ratio, the ratio its role needs, and whether it passes.

The values are the inspected frame's: the frame last clicked while its column shows, else the first column's. A frame whose output names a design system, such as `apple`, reads them from that system's resolution (the snapshot's `resolved.systems`). Any other frame, `web` and a project's own screen included, reads them from the theme's own. The source comes from that frame's chain, through `resolved.mappings`: the first base that publishes, derives or judges the role, or else the nearest that keeps it. It reads "From Material 3", "Computed" or "Our pick". When a frame draws a role with another value than its resolution gives, as a platform's [blend](blend.md) can, the inspector names both.

A theme's `[contrast.exceptions]` entry for that pair lowers the floor, as the build's check does, and the inspector names the exception.

A role that `[roles]` takes (a colour, a length or a number) has an edit field. The field says first the modes an edit reaches and how many parts of the spec use the role, each variant's part counted once. Reset removes the theme's value, so the inherited one returns.

The frames mark the inspected part with a solid outline. A dashed one marks each other part that draws the role being edited, in its own variant and state. A line in the inspector says what each outline means.

An edit that does not build, such as one that breaks a contrast floor, keeps the refused value in the field, marked invalid. The reason shows once, by the field: this part's failing pair first, and the build's other lines folded behind "and N more". An edit studio does not answer, or cannot reach, says its outcome is unknown and offers to read the theme again.

Every edit, from the inspector, the palette or Tokens, is in the chosen mode. It writes the theme's plain tables for the default mode, or `[modes.<mode>.palette]` and `[modes.<mode>.roles]` for another. A theme with no `[modes]` of its own has one set of tables for every mode. A role set back to "As it starts" loses its line.

Each edit changes one line of theme.toml (`packages/core/src/toml-edit.ts`, which `breacan review` shares). A key already set keeps its spelling and comment. A new key joins its own table in the spelling the table uses, or a new table beside its kin. Studio writes the new text to a file beside theme.toml's real path, with its mode, and renames it over the old one, so a crash never leaves theme.toml half written. A symlinked theme.toml stays a link. Then studio builds, as `breacan build` does, and every open page reloads its frames. An edit whose build fails puts theme.toml back as it was and shows the build's message. A blend change's build that runs past two minutes is stopped and fails the same way, saying so, so a stuck addon cannot hold later edits (`BREACAN_BUILD_TIMEOUT` sets the seconds).

A change to theme.toml on disk also rebuilds and reloads. A panel or screen also redraws, with no build, when a file it read through `read()` changes, such as a screen's own HTML or CSS. One that does not build, or a file that cannot be read, shows why and writes nothing. The problem stays on screen until a build succeeds, in a page opened later too. If an edit's build fails after theme.toml changed on disk, studio leaves the file as it is and builds it in turn. An edit that cannot reach the server, or a page that loses it, says so in the status line.

The server answers only to `127.0.0.1` and `localhost` on its port, so a DNS-rebinding page can neither read the theme nor edit it. It takes an edit only as JSON from its own origin.

## Review

Review is a panel at the side of any place. The header's check badge opens it, and shows only when something fails; Close shuts it. It lists every problem `breacan check` finds, the core's and each addon's check (its kind reads as the check and its addon, such as "Brand · app"). Each problem shows Fix, Edit and Approve, and one it lacks shows disabled with its reason, such as "No automatic fix". Fix sets the value the problem names. Edit goes to the role's row of Tokens, and names the file for any other problem. Approve takes a reason a person types, and writes it through the same core path as [`breacan review`](commands.md#review). An approval with no reason is never sent, and studio never answers for the person. An approval recorded with no reason yet shows as pending until one is given. Fix and Approve rebuild, and the list redraws only when the problems change, so a reason being typed stays.

`GET /api/review` gives the problems with their fixes and approvals, and `POST /api/review` takes `{ fix: <id> }` or `{ approve: <id>, reason }`. Both come from the studio page only.

## Project

A project's own addon (`own: true`, see [A project's own addon](addons.md#a-projects-own-addon)) shows under Project. Its screens (`screen`) and panels (`panel`) draw in a sandboxed frame in the mode the header shows, at `/screen/<output>/` and `/panel/<output>/`, as a panel is served. Here a screen's frame has no `allow-same-origin`, so it keeps an opaque origin. Its screens are also columns in Preview, at their own sizes. Its checks show in Review.

Actions lists every action the project's addons add, with its summary. Running one opens a dialog that asks the action's question. The dialog is a step in the page: it stops other websites and replayed requests, using a single-use token that `POST /api/ask` issues and `POST /api/act` spends. It does not stop a program on your computer. Any program running as you can run an action, as it can with `breacan action --yes`. The line the action returns shows under it.
