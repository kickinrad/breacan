<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Addons

How an addon adds parts to the core, how a project adds its own, and which parts the core ships.

## Addons and parts

An addon is `{ name, contract, parts }`, and a project's own may carry more (see [A project's own addon](addons.md#a-projects-own-addon)). `defineAddon` stamps `contract: 2`, and the core refuses an addon written for another contract, naming it. An addon with no `contract` reads as 1.

Each part has a `kind` and a `name`. A part's name is unique across the project's addons, whatever the kind. It is also unique within an addon among parts of one kind. An addon may give a base and an output the same name, as a project addon may for a base and the output that writes from it. Write a part with `defineInput`, `defineBase`, `defineOutput` or `defineCommand` to get its options typed from its schema.

| Kind | Method | Gets | Returns |
| --- | --- | --- | --- |
| `input` | `load` | `options` and the helpers `read`, `log` and `warn` | `{ palette?, tokens? }` |
| `base` | `tokens`, and on a design system optionally `render`, `webLayer`, `webFiles` and `dtcgFiles` | `options`, `scheme`, and the helpers `read`, `log` and `warn`; the others get a system's context | `{ tokens, mapping? }`, `mapping` being its mapping table; the others a page, a stylesheet or files |
| `output` | `write`, and optionally `render` and `panel` | `theme: { name, version?, modes, contrast, pairs, foundation, kits, layers, assets }`, `permutations`, `systems`, `platforms`, `options`, the helpers, `output(name)` and `layer(platform)` | The files to write, as `{ path, content }`, `content` text or bytes; `render` returns an HTML page and `panel` a panel's page |
| `command` | `run` | `root`, `args`, `options`, `build()`, `check()`, `problems()`, `report()`, `tokens()`, `theme()`, `systems()`, `platforms()`, `drawer(platform)`, `mappings()`, `snapshot()`, `outputs()`, `reload()`, `parts(kind)`, `renderers()`, `rules()`, `render(name, platform?)`, `panels()`, `panel(name, mode?)`, `screens()`, `screen(name, mode?)`, `actions()` and `act(name, confirm)` | Nothing; it throws to fail |

An input reads a starting point from outside the theme, such as an image or a live site. Every input of the project runs first, before the bases. Its `palette` is named `#rrggbb` colours that join the theme's `[palette]` beneath its own. A role can name them (`"color.accent.default" = "image-1"`), and the theme's own name wins a clash.

Its `tokens` are a token tree of primitives that join the resolution as a set named after the part, after the bases and before the theme. An input's name cannot be a base's or `theme`.

Any part may also carry `rules`, which `breacan lint` adds to its own (see [Lint](commands.md#lint)), `checks`, which `breacan check` adds to its own (see [Checks](addons.md#checks)), and `actions` (see [Actions](addons.md#actions)). A base's `base` names the base it starts from in turn. A command has a one-line `summary` for `--help`.

An output's `title` is its name as a person reads it, such as "DTCG tokens", which studio shows in place of `name`; with none, studio shows the name. An output's `summary` is one line, in plain words, saying what it is for. Neither holds a line break, and a value that does fails when the project loads, naming the output. An output's `group` (`apps`, `themes` for app themes, `tools` or `agents`) says where studio's Files page lists it; a value outside those four fails when the project loads, naming the output. Both are optional, and an output with no `group` lists under Other.

A file an output writes holds text or bytes (`Uint8Array`), such as a font. Only a text file gets the generated header, and the receipt holds both kinds by their sha256. A `content` that is neither fails the build, naming the output and the file.

A base declares the modes it builds, each with its scheme, as `modes` on the part (`{ light: "light", dark: "dark" }`, or a function of the base's options). It is asked for each mode of the theme by `scheme`. A base reads the scheme. Material builds its dark values for any mode whose scheme is dark.

A base can carry `guidance`, its design rules as Markdown in the format of [`notes.md`](../packages/design-md/README.md#notesmd). Only the foundation's is read.

A base marked `system: true` is a design system, such as Material 3 or Apple. Its `defaultFor` lists the platforms (`web`, `ios`, `android`) it is the default system for: Apple names `ios`, Material names `android`. An output lists the platforms its files run on as `platforms`, and may name the design system it needs as `system`. An output with a renderer lists the platforms the renderer draws as `draws`, which never makes a platform appear (see [Who draws a platform](platforms.md#who-draws-a-platform)).

A design system writes no files of its own, so its base carries what an output would otherwise carry for it. These fields belong to a base marked `system: true`, or to `tartan`, the core's own base. Any other base that has one fails when the project loads, naming the base and the field.

- `render(context)` and `draws` are the system's [renderer](addons.md#renderers) and the platforms it draws, given together. The renderer keeps every rule of an output's, and `context.platform` is always set.
- `webLayer(context)` returns the text of the `components.css` a Web output writes where Web follows the system.
- `webFiles(context)` returns files a Web output writes beside its stylesheet, such as Material's `md-sys.css`. A file named `components.css` fails the build, naming the system, with `components` on or off: that name is the `webLayer`'s.
- `dtcgFiles(context)` returns files a DTCG output writes, such as Material's `md-sys.tokens.json`.

Each hook gets an output's context with its own addon's options, `platform`, the platform it draws or writes for, and `system`, the design system whose family it draws, its resolution in `systems`. `system` is the system `platform` follows where that system's chain holds the hook's base, else the base's own. So a system that extends Material, registered with `base: "material"` and `system: true`, draws its own family through the hooks it inherits. Its `output()` and `layer()` fail, naming the system: an output asks for the hook, and a layer is the hook itself, so either would wait on itself. A file's path is from the asking output's folder; an absolute path, even one inside the project, or one that leaves the folder, fails the build, naming the system. A base's renderer and an output's renderer of one addon cannot share a name.

An output reaches a platform's hooks through `context.layer(platform)`. It returns `{ system, webLayer(), webFiles(), dtcgFiles() }`, where `system` is the system the platform follows. Each call runs the hook of the nearest base in that system's chain that has it, from the system down to `tartan`, and Tartan's after a standalone system's chain. `webLayer()` is Tartan's plain stylesheet when the system has none of its own, and `webFiles()` and `dtcgFiles()` are then empty. It fails for a platform that is off, and for a hook that throws or returns the wrong shape, naming the system. Tartan stays unmarked: it is the root every design system starts from, not a system a theme declares in `[system.<name>]`. Addon contract 2 replaced a base's `platform: true` and an output's `platform` and `looks`; each fails when the project loads, saying what to write.

`systems` holds the resolutions of each design system the theme declares, an output that runs needs or a platform that is on follows, and a system's own when its renderer draws (see [Design systems](platforms.md#design-systems)), by the system's base name. Each is `{ permutations, mapping, language }`, and each resolution is marked with its `platform`, the system's name. `language` is the system's chain alone, resolved in the theme's modes with none of the theme's tables. `permutations` is always the theme's own, without a system.

`platforms` holds each platform the output runs on that is on, by name: `{ follows, blend, parts, permutations, changes }`. `follows` is the system the platform follows and `blend` its [blend](blend.md). `permutations` is the platform's family with the blend applied and held to the theme's contrast rules, and `changes` each value the blend changed. Tartan is Breacán's own design system, and the foundation when the theme names none. A platform that follows Tartan on a theme founded on Tartan has the theme's own permutations; on a theme founded on another system, such as Material 3, it has Tartan's family, the theme's tables over Tartan's base with no other system's values.

An output's `theme.assets` lists the theme's [brand assets](theme.md#brand-assets), each `{ key, path, alt?, tile?, modes? }`, and is empty when there are none. `path` is from the project root, and `modes` gives the path a mode uses in its place, by mode name.

An output's `theme.foundation` is `{ name, guidance? }`, and `theme.kits` lists the kits nearest first, each `{ file, name }`. `theme.layers` lists the same kits in the order their tables lie, each over the ones before. `breacan/guidance` resolves `foundation` and `layers`, with the theme's own notes, into the chain.

Each token also says where its value came from, as `setBy`. Its value is `"theme"` (the theme's tables, a mode's included), `"base"` (the base chain, and the component spec's defaults) or `"input"`. It also has `set`, the name of the set that holds it (`theme`, `theme.<mode>`, a base's, an input's, `comp`).

An alias reports the token it resolves to, not its own set. A base's `color.text.accent` that follows `color.accent.default` is the theme's when the theme set the accent. A platform's blend can still take the system's value over one the theme set ([Blend](blend.md)). A composite value (a typography token) is the origin of the token itself, whatever its fields alias.

A command's `theme()` gives theme.toml's path from the root (`file`), its `foundation`, and the kits it starts from (`kits`), each `{ file, name }`, and the same kits in the order their tables lie (`layers`). It gives the base chain as resolved (`bases`), so `["material", "tartan"]` for a theme on Material. `systemBases` gives each design system's chain by system, so `systemBases.apple` is `["apple", "tartan"]` for that theme. Every list but `layers` runs nearest first. `statesModes` says whether the theme or a kit has `[modes]`. `exceptions` lists the theme's `[contrast.exceptions]` as the kits and theme.toml merge them, each `{ name, fg, bg, min }`. `assets` lists the brand assets, as an output's `theme.assets` does.

A command's `theme()` reads theme.toml and the project's parts and runs no base, so it answers while a base fails.

A command's `systems()` gives what an output's `systems` holds, less the mapping table: each system's permutations and its own values alone (`language`, with none of the theme's), by the system's name. A command's `platforms()` gives each platform that is on, by name, as `{ follows, blend }`, which `breacan check --json` reports too. A command's `drawer(platform)` names the renderer that draws the platform in studio, as [Who draws a platform](platforms.md#who-draws-a-platform) picks it. A command's `mappings()` gives the mapping table of every base in any chain the build loads, by base name, for the default mode. That is the theme's own chain and each system's, a system base's parents included. A base that returns no table has no entry.

To find the table that gives a role its source, walk `bases` or `systemBases` from `theme()`. Both resolve the theme on each call, so they follow an edit to any input, and they fail when it does not hold, as `tokens()` does.

A command's `snapshot()` reads theme.toml and its kits once and gives everything shown from that read, so no part comes from another edit. It gives theme.toml's `file`, its `text`, and the tables it parses to (`parsed.tables`). It also gives `theme`, as `theme()` gives it; `problems`, as `problems()` gives them; `report`, as `report()` gives it, with each platform's `drawer` (the output `drawer(platform)` names), or `undrawn`, why nothing draws it, in that call's words; and `resolved`, the theme resolved. Its check hashes the bytes the theme was parsed from, so neither file is read twice; every other check reads the tree. A part that cannot be had holds `{ error }`, the reason, instead. The inputs and bases tell their lines once, as in a build, and it runs on the same queue as `build()`.

`resolved` holds each mode's `permutations`, and `systems` and `mappings` as `systems()` and `mappings()` give them, from the same read. It is `{ error }` when the theme does not hold.

A command's `outputs()` lists each output part in order. Each entry has its `name`, its `addon`, the `system` it needs, its `platforms` and its own `options` (the keys of its schema, not the rest of its addon's block). It also has the `files` the last build's receipt says it wrote. It reads the receipt and the tree, runs no output, and runs on the same queue as `build()`.

An output the receipt cannot speak for has an `error` and no `files`. The receipt is missing, comes from an older engine, or does not list the output. An output it lists has its `files`. An `error` comes with them when an input or one of its files differs now, so a broken theme still shows what each output wrote. One output's `error` never hides another's `files`.

While the receipt is marked `building`, every output says `a build is running, or the last one stopped partway; run breacan build` in its `error`, with its `files` kept. The files then differ from the receipt for no fault of the person.

A path in the receipt that leaves the project, by its name (`../x`) or by a link on the way, gives that path to no consumer. Neither does one that is not a regular file. The output's `error` names the path and says why, and it is not in `files`. Only regular files are read, so a pipe never holds a read open. A file that cannot be read is named in its output's `error`.

`shortcut: outputs() reads the last good receipt; the header's check badge shows the failure. Upgrade when the Theme page needs per-output build failures.` So an output whose build fails still lists the files of the last build that worked.

A command's `reload()` reads `breacan.config.ts` again, because a process holds the config it started with. The calls after it use the new one. A config that does not load fails it with the config's own error and leaves the context as it was. `context.options` and the parts a command already holds stay as started.

`shortcut: files breacan.config.ts imports are read once; restart studio after editing them. Upgrade when Bun can evict a module.` So a change inside an addon's own file needs a new process.

A command's `report()` gives what [`breacan check --json`](commands.md#check---json) prints: the [problems](addons.md#problems), and the theme's foundation, kits and sources. One run of the inputs serves the check and the sources, so a live input gives the report one theme. The sources come from the compiled theme with no check run, so a theme that fails a contrast pair keeps them.

`theme.modes` lists each mode as `{ name, scheme, media? }`, the default first. `theme.contrast` lists the theme's approved contrast exceptions, each `{ name, fg, bg, min, why, floor, reads, mode, platform? }`, and `theme.pairs` the pairs it requires, its kits' included.

`permutations` lists each resolution of the theme's resolver document, as `{ input, mode, tokens, components }`. `mode` is that resolution's `{ name, scheme, media? }`. A theme with one mode has one resolution, with an empty `input`. Otherwise there is one per mode, the default first, each with `input: { mode }`.

`components` holds the component tokens (`comp.*`, see [Components](components.md)) apart from `tokens`, so an output that draws no components never sees them, and the renderers read them there. Each token has a `path`, `segments`, a `type` and a `value` typed by that type, with every alias resolved. The `breacan/css` export turns a token into CSS: `cssVar(token)` gives `--color-surface-default`, and `cssValue(token)` gives `#fbf7f0`, and `cssTypography(value)` gives a text style's fields as CSS (`fontSize` `16px`, `lineHeight` `1.5`).

An output that writes a stylesheet of its own uses the same export, so there is one serializer. `stylesheet(permutations)` writes a family's mode blocks as the Web output does: `:root` for the default mode, then a `@media` block and a `[data-theme]` pin for the others. `modeStylesheet(modes)` writes the same blocks for custom properties that are not tokens, each mode as `{ mode, declarations }`, a map of name to value. Both take `{ colorScheme: false }` to leave `color-scheme` out, and `{ whole: true }` to repeat every property in every mode block, for a sheet nested in a query over another.

### Problems

A command's `problems()` runs `check()` and returns every problem it found as a list, empty when the check passes. It prints nothing. It waits for a `build()` the command started, and it reads the tree afresh on each call. Each problem is an object, and its `message` is the line `breacan check` prints for it:

| Field | Holds |
| --- | --- |
| `kind` | What failed, as a string. The core's kinds are in the next table. |
| `id` | The name [`breacan review`](commands.md#review) takes: the kind, the check, the place (`<platform>/<mode>` or the mode), the token or file, and the background. The default mode's place is `default`, so a theme that gains `[modes]` keeps its ids. The same problem in the same place has the same id on every run, such as `contrast:role:night:color.text.default:color.surface.default`. |
| `check` | For a pair problem, the check that measured it: `role` (a role's own floor), `required` (a `[[contrast.pairs]]` entry) or `drawn` (a component part). |
| `message` | The line the CLI prints. |
| `token`, `bg` | A pair's foreground and background, or the one token a problem names. |
| `mode`, `platform` | The mode a token problem is in, and the platform when it is in a platform's family. |
| `file` | The file a receipt problem names. |
| `reads`, `needs` | A contrast pair's ratio, rounded down to two places, and the ratio it must reach. |
| `approve` | The approval that clears the problem, when it takes one (see the next table). |
| `fix` | The value that fixes it, as `{ key, value, file?, moves? }`: the key to set in the TOML file `file`, theme.toml when unset. `report()` gives it, and `problems()` leaves it out. |

The core's fix is the nearest passing colour. Its key is a theme.toml key, such as `palette.sand` or `modes.night.roles.color.text.accent`, and its value a hex. A palette fix lists in `moves` each table key and derived colour that names the entry. It is there only when the theme, resolved again with it set, gains no problem. An addon check's fix is its own claim.

`approve` is one object for every check, so studio and review read any approval the same way:

| Field | Holds |
| --- | --- |
| `id` | What `breacan review --approve` takes. |
| `state` | `open` while nothing approves the problem, or what is recorded lowers too little. `pending` while `key` is recorded with no `why`, which approves nothing until a person gives one. |
| `key`, `file` | The store key the reason goes under, in the TOML file `file`, theme.toml when unset. |
| `record` | The values the approval writes under `key` beside the reason. |
| `covers` | The id of every problem the approval clears. |

A contrast pair's approval is the role pair's `[contrast.exceptions.<name>]`. Its `id` is `pair:<fg>:<bg>`. Its `record` is `{ fg, bg, min }`, where `min` is the lowest ratio the pair reads in any mode or family, so it clears the pair everywhere. Its name is the pair's own exception's, or a new one that no other pair's exception has, a kit's included. An addon check's approval clears every problem of its check that names the same store, and its `id` is the first one's.

| Kind | Problem | Names |
| --- | --- | --- |
| `contrast` | A colour pair reads below its floor | `token`, the pair's foreground, and `bg` |
| `opaque` | A colour the contrast checks read has alpha or no hex, so no ratio can be measured | `token`, and `bg` for a pair |
| `scheme` | A mode's colours contradict the scheme it states | `token`, `color.surface.default` |
| `receipt` | The tree no longer matches `breacan.receipt.json` | `file`, the file that differs or the receipt |
| `build` | The build itself fails, such as on a theme.toml error or a config that does not load | Nothing |
| `<addon>/<check>` | An addon's check finds a problem (see [Checks](addons.md#checks)) | What the check gives |

A pair one check measures twice in one place, such as a component part drawn in two variants, is one problem. Two checks of one pair, a role's floor and a required pair, are two. The check reads every mode of every family before it fails, and every file the receipt holds, so the list is whole. A tree is held to the receipt only once the theme builds, so a theme problem comes with no receipt problem.

### Checks

Any part may carry `checks`, each `{ name, run(context) }`. `breacan check` runs every check once the theme holds and the outputs have run, in addon and part order. A check gets the context an output's `write` gets. Its `read(path)` is not a build input, since a check runs on every check and the receipt has nothing to hold. `breacan build` runs no check but a design system's own.

A design system's base (`system: true`) may carry `checks` of its own, such as a contrast check the system's guidelines ask for. Its context's `platforms` holds the blend of each platform the base `draws` that is on. A failing one stops `breacan build` before it writes anything, and fails `breacan check`, each listing its problems as any check's.

`run` returns what it finds, an empty list when it passes. Each finding is `{ message, token?, file?, mode?, platform?, bg?, at?, fix?, approve? }`. The core places it as a problem:

- Its kind is `<addon>/<check>`, such as `app/brand`, and its message is prefixed with the kind.
- The core mints its id, as it does a core problem's, from the kind, the mode, and the token or file. `at`, such as a key or a line, joins the id when a check finds more than one problem in one place, so `app/brand:brand.toml:accent`. A problem with none of these has the bare kind as its id. Two problems of one check with one id fail the check, naming the id. An addon never sets a kind or an id.
- `fix` is `{ key, value, file? }`.
- `approve` is `{ key, file, record? }`. It names its own `file`, since theme.toml holds no addon's table. The core reads `key` there. A `why` under it clears the problem while each `record` entry stored beside it matches the finding's, and `breacan check` prints the approval with its reason. When the facts change, the record no longer matches, and the problem returns as `open`. A key with no `why` makes the approval pending. Problems of one check that name the same store share one approval, which must record the same facts for each.

A finding with a field outside that list fails the check as a `build` problem, naming the check and the field. So does a field of the wrong type, and a `mode` the theme lacks.

A `fix` or `approve` file fails the same way unless it is a TOML file in the project, named with no `..` segment. It cannot be the receipt or a file an output writes, by its name or through a link. A check that throws fails the check the same way, naming it. A check's name is letters, digits and `-`, and unique within its addon.

### Actions

Any part may carry `actions`, each `{ name, summary, run(context) }`: something an addon does when a person asks, such as pushing the theme to a design tool. The core asks before it runs one, showing its `summary`. `run` gets the context a command gets, and may return a line saying what it did, which `breacan action` and studio show. An action's name is letters, digits and `-`, and unique across the project.

A command reaches actions through its context. `actions()` lists `{ name, summary, addon, own? }` and runs none. `act(name, confirm)` calls `confirm(summary)` and runs the action only when it returns `true`, and returns `{ ran: false }`, or `{ ran: true, result? }` with the line the action returned. It fails for an unknown action, naming the ones there are, and for one that throws, naming it. On the command line, [`breacan action`](commands.md#action) asks on the terminal.

`shortcut: an action is the type and the confirm step only, and the core ships none. Upgrade when the first consumer (Penpot push, #229) lands.`

### A project's own addon

A project extends Breacán in the same shape as an npm addon. It writes an addon file, such as `design/addon.ts`, that exports `defineAddon({ name, parts })`, and lists it in `breacan.config.ts`:

```ts
import { defineConfig } from "breacan";
import app from "./design/addon.ts";

export default defineConfig({ addons: [app] });
```

Its parts, checks, actions and options work as any addon's do. It sets `own: true` on the addon, so studio shows its screens, panels and actions under Project. Its output parts may carry a `screen`, `{ title, viewport?, page(context) }`: a page of the app drawn with the theme, which follows every rule of a [panel](addons.md#panels) and may add a size and an anatomy table ([Screens](addons.md#screens)). `screens()` and `screen(name, mode?)` on a command's context list and draw them as `panels()` and `panel()` do, and `panels()`, `screens()` and `actions()` mark an entry `own: true` when the project's own addon supplies it.

A project with nothing to write needs no output. Its own addon may carry `screens`, `panels`, `checks`, `rules` and `actions` on the addon itself, with `parts: []`:

```ts
export default defineAddon({
  name: "my-app", own: true, parts: [],
  screens: [{ name: "home", title: "Home", page: ({ mode }) => ({ html: `<p>${mode.name}</p>` }) }],
  checks: [{ name: "brand", run: () => [] }],
});
```

Each panel there is `{ name, title, page }`, and each screen `{ name, title, viewport?, page }`. `screen(name)` and `panel(name)` find it by its `name`. That name is unique among the project's screens, or panels, an output's included. Its pages and checks get an output's context with every platform that is on. Such an addon adds nothing to `outputs()`. Only an addon with `own: true` carries these itself; any other fails when the project loads and says to put them on a part.

### Renderers

An output may also carry `render(context)`, which returns `{ html, files?, anatomy }`. `html` is the page studio frames for it, and `anatomy` is the page's anatomy table. `files` holds any files the page needs beside it (an icon font, images) as `{ path, content }`. The path is from the page's own folder, not the project root. A page names its faces and ships no font files: studio loads each face the core serves (see [Build](build.md#limits)).

The context is the one `write` gets, built from the project as `build` builds it. Its page therefore matches what the output would write. It gets the output's real `options` and `output(name)`, and each platform's [blend](blend.md) applies in the page as it does in its files. A renderer also gets `platform`, the platform it draws, one its output names in `draws`; `platforms` then holds that platform too, with its blend applied. A renderer whose output names no `draws` gets no `platform`. The contract a page keeps:

- It opens by itself, with its styles inline, and draws static specimens. It has no script, no `tablist`, `tab`, `tabpanel`, `aria-pressed` or dead `href="#"`. A specimen that looks interactive but ignores the keyboard is worse than a picture.
- It honours `data-theme="<mode>"` on its root element for every mode of the theme (`ctx.theme.modes`), so studio shows a mode by setting the attribute. A one-mode theme needs no pin.
- It marks each component's section with `data-component="<name>"`, so studio can find one. A section has no description line under its title. A design system's renderer puts the component's source on the section as data, for studio's badge. `data-source` is the spec's row for that system (`published`, `derived`, `kept` or `none`). `data-source-name` is the system's name for it, and Material adds `data-source-cite`.
- It marks each instance of a component, in the gallery and on the screens, so a click finds its component token. The instance's root element carries three attributes. `instanceMarks(name, props)` in `breacan/components` writes them.
- It returns `anatomy`, with a selector for every part of every component in the spec, so studio can tell which part a click is on.

| Attribute | Holds | Example |
| --- | --- | --- |
| `data-component` | The component's name | `button` |
| `data-variant` | Each axis as `axis=value`, in the spec's axis order, the default included, space-separated; empty for a component with no axes | `emphasis=tonal tone=neutral` |
| `data-state` | The states the instance shows, in the order of `STATES`, space-separated; empty for none | `selected disabled` |

A state that one part carries, such as the selected tab, goes in `data-state` on that part's element, and the instance's own stays empty. A section and its instances both carry `data-component`, and an instance is the one with `data-variant`, so a section is `[data-component]:not([data-variant])`. From the marks, the token path is `comp.<name>`, then each axis value that is not the default, then the part and the states: `comp.button.tonal.root.background`.

`anatomy.<component>.<part>` is a list of `{ selector, pseudo? }`. `selector` finds the element, for `matches()`. A part drawn as a pseudo-element, such as `::placeholder` or a slider's thumb, gives it as `pseudo`, for `getComputedStyle(element, pseudo)`. A click on it reaches the element.

A part has one entry per browser engine when each draws its own pseudo-element (`::-webkit-slider-thumb`, `::-moz-range-thumb`). Every part has an entry that Chromium can show. Chromium paints the slider's fill in the track's gradient, so the fill is found on the input itself.

`anatomySelector(selector)` in `breacan/css` splits a selector at its `::`. `anatomyTable()` in `breacan/web` is Tartan's renderer's table, which Material reuses.

A command reaches renderers through its context. `renderers()` lists their names: each design system's base that has one, `tartan` first, then each output that runs and has one. `parts("base")` and `parts("output")` have each part's `render`. `render(name, platform?)` returns that renderer's page, drawing `platform`, or with none the first platform it draws that is on. Given a platform, it draws an installed output whose own platforms are all off, as `drawer(platform)` may name one. It fails for an unknown name, naming the renderers there are, and `render("web")` says to write `render("tartan")`, since Tartan draws Web now. It fails for an output with no renderer, for a platform that is off, and for one the renderer does not draw. A system's renderer that draws no platform that is on fails too, naming the system.

`render(name)` fails for a renderer that returns a bare string, naming the output. It fails for an anatomy table with no selector for a part, or with `::` in a selector, naming the output, the component and the part. It fails for a page with a component that no instance marks, or with an instance that lacks `data-variant` or `data-state`, naming the output and the component.

Tartan's renderer, on the core's `tartan` base, draws every platform (see [Components](components.md)). The design-system addons add theirs.

### Panels

An output may carry `panel: { title, page(context) }`: a page of its own. Studio shows it under Project, and only for a [project's own addon](addons.md#a-projects-own-addon). `title` names its entry there. It is a field of the part, so studio lists panels without running them, and a panel that throws still has its entry. `page` returns `{ html, files? }`, a renderer's page without the anatomy table, since a panel has no components to click. A command has no panel.

The context is the one `write` gets, and `mode` besides: the theme's `ThemeMode`, with its `name` and `scheme`. Studio takes it from `?mode=<name>` on the panel's address, so a panel draws that mode itself, whatever it does with `data-theme`. Keep `files` the same in every mode: this is the author's rule, which the core does not check. Studio requests a file by a relative path, which carries no mode, so only `html` can vary by mode.

A panel reads and draws. It never writes files, and it never edits theme.toml. It calls its own writer code directly, since `output(name)` for the panel's own output fails with "a panel cannot ask for its own output".

Studio draws a panel in a frame with `sandbox` and no `allow-same-origin` or `allow-scripts`, so the frame has an opaque origin. Studio also sends it a CSP that allows no connection. The page runs no script, as a renderer's page does not.

It takes fonts and images from `files` or inline, each at a relative path. That path may start with one `./` but has no other `.` or `..` segment, no empty segment and no backslash, and studio refuses it otherwise. The page cannot call studio's own address, so it cannot call the edit API.

A command reaches panels through its context. `panels()` lists `{ name, title }` for each output with a panel and runs none. A panel with no `title` or `page` fails when the project loads, naming the addon and the output, so one bad panel never hides its siblings.

`panel(name, mode?)` returns that output's page for the mode named, the theme's default mode when omitted. It fails for an unknown output, and for one with no panel, naming the ones that have. It fails for a mode the theme lacks, naming its modes. It fails for a panel that throws, naming the output and giving its message. `render` and `panel` fail for a page that is not an object with a string `html`, naming the output, and for `files` that are not a list of `{ path, content }`.

### Screens

A screen is a page of the project's own app drawn with the theme. It is an output's `screen`, or an entry in the `screens` of a [project's own addon](addons.md#a-projects-own-addon). It follows every rule of a [panel](addons.md#panels), and adds two things. It may name the size it is drawn at, and it may return an anatomy table, so a click on one of its parts opens studio's inspector.

`viewport` names the size, in CSS px. It is one of `VIEWPORTS` by name, or `{ width, height }`, each a positive number:

| `viewport` | Width × height |
| --- | --- |
| `"phone"` | 390 × 844 |
| `"tablet"` | 820 × 1180 |
| `"desktop"` | 1280 × 800 |
| `"tv"` | 1280 × 720, 16:9 |
| `{ width: 1080, height: 1920 }` | As given |

A screen with no `viewport` is drawn at the size Preview's Size choice picks. Any other value, such as `"watch"`, `{ width: 0, height: 720 }` or `{ width: 1280 }`, fails when the project loads, naming the addon and the screen. A panel with a `viewport` fails the same way, since only a screen has a size.

```ts
export default defineAddon({
  name: "my-app", own: true, parts: [],
  screens: [{
    name: "living-room", title: "Living room", viewport: "tv",
    page: ({ mode }) => ({
      html: `<article class="tile" data-component="card" data-variant="" data-state=""><h3 class="tile-title">Lights</h3></article>`,
      anatomy: { card: { root: [{ selector: ".tile" }], headline: [{ selector: ".tile-title" }] } },
    }),
  }],
});
```

`page` returns `{ html, files?, anatomy? }` (`ScreenPage`). `anatomy` is optional. When a screen gives it, it follows a [renderer's](addons.md#renderers) rules for each component it names. It names only components of the spec and parts of each, each part with at least one `{ selector, pseudo? }`. The page marks an instance of each component it names with `data-component`, `data-variant` and `data-state`, as a renderer's page does. Unlike a renderer's table, it need not name every component or every part: a screen draws what it draws. Keep `anatomy` the same in every mode, as `files` is.

`screens()` lists `{ name, title, own?, viewport? }` for each screen and runs none, so studio knows each one's size before it draws. `screen(name, mode?)` returns its page, `anatomy` included, and fails as `panel()` does. It also fails for an anatomy table that breaks these rules, naming the screen and the component, part or mark at fault.

For HTML and CSS screens built on the Web output, `webScreen` from `breacan/web` wraps the boilerplate:

```ts
import { resolve } from "node:path";
import { defineAddon } from "breacan";
import { webScreen } from "breacan/web";

export default defineAddon({
  name: "my-app", own: true, parts: [],
  screens: [
    webScreen({
      name: "home", title: "Home", viewport: "desktop",
      root: resolve(import.meta.dirname, ".."),
      html: "design/screens/home.html",
      css: ["design/screens/shared.css", "design/screens/home.css"],
      assets: { mark: "mark.svg" },
    }),
  ],
});
```

`webScreen` links the Web output's stylesheets in cascade order: `fonts.css` when present, the theme stylesheet, system web stylesheets such as `md-sys.css`, and `components.css`. It reads local `html` and `css` files through `context.read()`, so studio reloads the screen live on edits. It also extracts the anatomy table from `data-component` marks via `anatomyTable()`, merged with any `anatomy` override.

`html` may also be a function of `PanelContext`, and `files` adds extra served files. `assets` (`true` or a `{ [key]: path }` map) serves brand assets from `context.theme.assets` via `context.readBytes()`, including mode-specific files and assets from a kit package. It replaces `{{<key>.src}}`, `{{<key>.alt}}`, `{{asset.<key>.src}}` and `{{asset.<key>.alt}}` in HTML and CSS. Set `root` (such as `resolve(import.meta.dirname, "..")`) so relative paths resolve against the addon's project when loaded with `breacan studio --addon`.

### Helpers

A base and an output both get three helpers:

- `read(path)` reads a file from the project root and records it as a build input, so `breacan check` holds it.
- `log(message)` prints a line to stdout, prefixed with the part's name.
- `warn(message)` prints a line to stderr, prefixed with `warning:` and the part's name. The build goes on.

An output's `output(name)` returns the files another output writes, as it wrote them: before the generated header and before the build checks their paths. Each output runs once however many ask for it. It fails for an output the project lacks, and for two outputs that ask for each other. An output whose platforms are all switched off counts as lacking. `output(name, { ifPresent: true })` gives no files for a lacking output instead.

An output that reads the Web output's files takes them by role through `readWeb` from `breacan/web`, never by their place in `output("web")`:

```ts
readWeb(context: { output }, when: { by: string; ifPresent?: boolean }): Promise<{ stylesheet: OutputFile; components?: OutputFile; system: OutputFile[] } | undefined>
```

`readWeb(context, { by: "tailwind" })` gives the stylesheet, and `components.css` as `components` unless the config sets `components: false`. `system` is the web files of the design system Web follows, from its `webFiles` hook, in the order Web writes them, such as Material's `md-sys.css`; it is empty for Tartan. The font files are not among them. It confirms the project's output named `web` is `breacan/web`'s, and fails naming `by` when it is another output of that name. A project without the Web output, or with Web switched off, fails saying to add it, with the import and the `addons` line. With `ifPresent: true` it gives `undefined` there instead. Tailwind reads the stylesheet through it, and Claude Design all three.

An addon's `needs` lists the addons whose outputs it reads, each as `breacan add` takes it, such as `needs: ["web"]` for Tailwind. `breacan add` wires each one the config lacks before the addon. It follows `needs` one level: it wires the needs of the addon it adds, and not the needs of those, so an addon whose need has needs of its own lists them too. A `needs` that is not a list of names fails when the project loads, naming the addon.

### Options

All parts of one addon share the addon's options block. The core checks the block against the union of the parts' schemas. Each option in a schema is `{ type, description, default?, required? }`, where `type` is `string`, `number` or `boolean`.

A value of the wrong type fails, naming the addon and the option. So does an option no part declares, and that failure lists the known ones. So does a required option left unset or a block for an addon the project lacks.

A part's `removed` maps an option it no longer takes to what to write instead, and a config that sets one fails with that message. The message is a string, or a function of the addon's whole block as the config gives it and `{ addons }`, the names of the addons the config's `addons` lists, in its order, so it can name the exact line to write. The list leaves out `breacan`, the core's built-ins, which every project has. A function must take any value the config can give, such as `1n`. One that throws, or gives no text, still fails naming the addon and the option, with its own error beside it and what it threw as the error's `cause`.

### Reserved names

The verbs `init`, `add`, `build`, `check`, `review`, `action`, `blend` and `lint` belong to the core. `studio` belongs to `@breacan/studio`. A command part of another addon with one of these names fails.

### The built-ins

The built-ins are the `tartan` base (Tartan, the built-in design system) and the core's commands. The `tartan` base gives every core role a value, light or dark by the scheme it is asked for. The core forces no output on a project: the stylesheet is the Web output's (`breacan/web`, below), and a project that leaves it out writes no CSS file. The `breacan` options block takes no option. The ones the core's old `css` output took there fail with the line to write: `css: false` says to leave `breacan/web` out of `addons`, or, with `web` listed, to keep it, since it writes the stylesheet now beside `components.css`. `path` and `fonts` give the `web` block to write in their place; a `path` whose file is `components.css` gets `components: false` in it, so the stylesheet keeps its file.

### Colour helpers

`breacan/color` exports the colour helpers an addon needs, over `#rrggbb` strings: `contrast`, `luminance`, `mix`, `bestOn`, `textSafe`, `stateLayer`, `hsl`, `rgb`, `srgb` (a hex as a DTCG colour value) and `byPath`.

`breacan` exports `paletteOf(permutations, mode)`, a mode's palette colours by name. They are the theme's mode of that name. A theme with no such mode gives the default mode's entries named `<mode>-<colour>`, the prefix dropped. The `template`, `obsidian` and `mealie` addons read each mode's colours through it.

### Addons the core ships

Three addons live in the core and a project lists them, as it lists any addon: `import scheme from "breacan/scheme"`, `import dtcg from "breacan/dtcg"` and `import web from "breacan/web"`. `breacan init` lists `web` and `dtcg`, and `breacan add web` adds `web` to a project without it.

- `scheme` is a base that starts from `tartan`. Its options are `seed`, `file` and `dark`. `seed` is a hex that Material's tonal-spot scheme grows the four colour roles from. `file` is a Base16, Base24 or iTerm2 scheme file; give it or a seed. `dark`, with a seed, makes the dark scheme. A file also writes `scheme.palette.base00` to `base17` and `scheme.ansi.0` to `15`.
- `dtcg` is an output with the option `path`, default `ports/tokens`. It writes `<name>.tokens.json`, the resolved tokens as DTCG 2025.10, and `<name>.resolver.json`, a resolver over it. `<name>` is the theme's name, unless a file of the system Web follows already has a name the theme's would take, such as a theme named `md-sys` beside Material's `md-sys.tokens.json`. Then the system's files keep their names, the theme's take `<name>-kit`, and the build warns, naming both. The bytes match the 0.x dtcg output's for the same tokens. Where Web is on, it also writes the DTCG files of the system Web follows, from its `dtcgFiles` hook, such as Material's `md-sys.tokens.json`. Where Web is off it writes none, and a hook that throws stops the build.
- `web` is the **Web** output, on the `web` platform. Its options are `path`, the folder its files go in (default `src/styles`); `stylesheet`, a file in it (default `tokens.css`); `fonts`, a folder in it (default `fonts`); and `components` (default `true`). It writes the stylesheet first: every token of Web's family as a custom property, with Web's blend applied, the default mode on `:root` and a `@media` block and a `[data-theme]` pin for each other mode. Another output reads it through `readWeb` (above). Each text style is one `font` shorthand, `--type-body`, with its tracking beside it as `--type-body-tracking`, since the shorthand cannot carry letter-spacing; `cssFont("type.body")` in `breacan/css` writes the two declarations that set a style on an element. Next come the font files, in `fonts` (see [Build](build.md#limits)). Then comes `components.css`, the web layer of the system Web follows (see [Components](components.md)), which `components: false` leaves out. Last come that system's own web files, from its `webFiles` hook. A `stylesheet` that names no file, or two of its files at one path, fails naming the option.

Two inputs ship as separate packages. `@breacan/image` takes `file` and gives the palette names `image-1` to `image-3`. `@breacan/website` takes `url` and `snapshot` (default `design/site.json`), gives `site-1` to `site-3` and the `site.*` primitives, and adds the command `breacan site`. An addon's options are keyed by its package name, such as `options: { "@breacan/image": { file: "logo.png" } }`.

Two outputs ship as separate packages, each with the option `path`:

- `@breacan/tailwind` writes Tailwind v4 theme variables in two blocks (default `src/styles/tailwind.css`) and names the Web output's stylesheet in its header, so it needs `web` in `addons` (`needs: ["web"]`, which `breacan add tailwind` wires). A colour keeps its runtime name, `--color-surface-default`, which is already Tailwind's, and holds the value in `@theme`. A variable that named itself would loop. The utility reads the same variable the stylesheet overrides per mode and per `[data-theme]` pin. Every other role points at the runtime variable in `@theme inline`: `--radius-control: var(--corner-control)`, `--spacing-*`, `--font-sans` (the body face), `--ease-*`, and the default transition's duration and timing. Inline makes the utility read `var(--corner-control)` itself, so a nested `[data-theme]` reaches it; a plain `@theme` would resolve the pointer once, at the root. `--font-display` and `--font-mono` hold their values, being named as their runtime variables are. A text style is written out as `--text-<role>` with its `--line-height`, `--letter-spacing` and `--font-weight`, since the runtime variable is one shorthand, so it does not change with a mode. Breakpoints and shadows stay Tailwind's. A test compiles the file with Tailwind's own compiler and reads each utility's rule.
- `@breacan/react-native` writes typed TypeScript into a folder (default `ports/react-native`; a path that names a `.ts` file fails). It runs on iOS and Android, and each one that is on gets its file, `tokens.ios.ts` or `tokens.android.ts`. Both export `tokens` and `textStyles`, by mode. A file holds the family of the [design system](platforms.md#design-systems) its platform follows, or of the foundation, with the platform's [blend](blend.md) applied. So a system's own tokens, such as `md.sys.*`, are only in the file of a platform that follows it. Dimensions become points (a rem is 16), durations milliseconds, families their first face, and a unitless line height a number, in points. Shadows, typography and `md.comp.*` tokens stay out of `tokens`; the `type.*` roles become `textStyles`.

### Coding agents

Three outputs for coding agents ship as separate packages, one per agent, each in the Agents group: `@breacan/claude` (**Claude**), `@breacan/codex` (**Codex**) and `@breacan/agy` (**AGY**). Each writes one plugin folder, its option `path`, that the agent installs:

| Agent | Manifest | Also |
| --- | --- | --- |
| Claude | `.claude-plugin/plugin.json` | the theme as a Claude Design System ([its README](../packages/claude/README.md#claude-design)) |
| Codex | `.codex-plugin/plugin.json` | `"skills": "./skills/"`, and the version `paths.version` names |
| AGY | `.antigravity-plugin/plugin.json` | the version `paths.version` names |

Beside the manifest is the theme's skill, `skills/<theme name>/SKILL.md`, with a `references/` folder. It holds `components.md` (each component of the spec, with its Material 3 and Apple guidance) and `DESIGN.md` (the design-md output's file, so each needs `design-md`, which `breacan add` wires). When the foundation gives reference text, such as Material 3 or Apple, `foundation.md` holds it. It also holds `breacan.rules.json`, the theme's `notes.md` when set, and a copy of `theme.toml`, and `index.md` lists them all. The shared code is `pluginFiles` in `breacan/agents`.

Agents that share a folder share its skill. Claude writes it if listed, else Codex, else AGY, whatever the order in `addons`. Each writes its own manifest, so no file is written twice. Two that would write the skill differently, such as with different `notes`, fail, naming the files that differ; give them the same options, or each its own `path`. Agents in separate folders each write the whole skill.

Each takes the same options, under its own package name:

| Option | Does |
| --- | --- |
| `path` | The plugin's folder, from the project root. Required. |
| `description`, `repository` | The manifest's description (default: builds UI on the theme) and repository URL. |
| `author`, `authorEmail`, `authorUrl` | The manifest's author; the email and URL need `author`. |
| `ownSkill` | `true` when the theme holds its own `skills/<name>/SKILL.md` in the folder; the build then writes none and fails if it is missing. Default `false`, which writes a starter. |
| `notes` | A Markdown file of the theme's own rules, copied into the references, and Claude Design's README. |
| `theme` | The theme file copied into the references. Default `theme.toml`. |

The theme's name must be kebab-case, at most 64 characters, with at least one letter.

`breacan.rules.json` holds the theme's usage rules as data for `breacan lint --rules` (see [Commands and lint](commands.md#lint)). It has a `usage` record for each role with `contrast` data, listing the backgrounds it may sit on. It has a `variables` record naming every variable the theme and the component renderer define, and the `emoji-icon` check. A consumer that holds only the plugin, with no `theme.toml` and no addon, runs `breacan lint --rules <plugin>/skills/<name>/references/breacan.rules.json <paths>`, as the generated skill says.
