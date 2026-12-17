<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Commands and lint

The core's command line and its lint rules.

## Commands

`breacan` with no command, or with `--help`, lists the commands of the project's addons, and `breacan <command> --help` lists a command's options. Outside a project both list the core's. A command takes its options as flags, and every prompt has a flag, so a script never waits for an answer. An unknown flag fails and lists the known ones. Each core command's help ends with examples, and a command line it cannot take prints the first of them.

| Command | Does |
| --- | --- |
| `init` | Sets up the current folder, which has no project yet. |
| `add [<addon>]` | Installs an addon and wires it into `breacan.config.ts`. With no addon, lists the index. |
| `build` | Builds every output, writes `breacan.receipt.json` and prints a line for each file it writes, the receipt last. |
| `check` | Fails when a file differs from the receipt, or an addon's check finds a problem (see [Checks](addons.md#checks)). `--json` prints the result as data (see [check --json](commands.md#check---json)). |
| `review` | Lists each problem the check finds with its ways out, and fixes or approves one (see [Review](commands.md#review)). |
| `action [<name>]` | Lists the project's actions, or runs one once a person says yes (see [Action](commands.md#action)). |
| `blend [<platform>] [<change>…]` | Shows each platform's blend, or sets which parts take its design system's values, then builds (see [Blend](blend.md#set-a-blend)). |
| `lint` | Flags hand-typed values, and breaches of a data rules file (see [Lint](commands.md#lint)). |
| `studio` | Serves the local preview and editor (`@breacan/studio`, with `--port`, `--dev` and repeatable `--addon`; see [Studio](studio.md)). |

`breacan init` takes `--name` (default: the folder's name), `--from`, `--foundation`, `--addons` (comma-separated, default `studio,design-md`, or `none`) and `--yes` (take every default). With no terminal to ask on, a prompt takes its default as `--yes` does.

`--from` is what the theme starts from, told apart by its form: a hex that starts with `#`, such as `#3b5bdb`, an image file in the project (`.png`, `.jpg`, `.webp` and the like), an `http` or `https` address, or a kit, either the path to its theme.toml or its package. A colour, an image's first colour or a website's primary colour is the seed the `scheme` base grows the colours from. An image and a website also stay inputs, so their other colours are palette names (`image-1` to `image-3`, `site-1` to `site-3`). A website is read once, by `breacan site`, into `design/site.json`. With no `--from` the theme starts from Tartan's values.

`--foundation` is `tartan` (the default), `material` or `apple`. Init installs and wires that design system's addon and writes `foundation` in theme.toml. A kit brings its own, named by its `foundation` or by the design system its chain starts from. `--from <kit>` takes it by default, and a different `--foundation` fails before anything is installed, since a chain with two design systems fails. Any `--foundation` that is not the kit's fails, `tartan` included. A kit given as a path is read in full before anything is installed, so a package kit it starts from must already be installed. To start from a package kit, give `--from <package>`. The first build after the install is the first to build the path kit's own tables. A kit that is a package is installed in a staging folder, to read it.

Init changes the folder only when it succeeds. It refuses a `notes.md` or `design/site.json` that already exists, and does the install, the page read and the first build in a staging folder first. Only then does it install into the project and write its files. With `design-md` among the addons, init copies its template as `notes.md` and points the output at it, so a person fills in the kit's guidance. Init ends with the next steps, `breacan studio` first, and says that `breacan check` runs the addons' checks, which `build` does not.

It refuses a folder that already holds `theme.toml` or `breacan.config.ts`. It also protects the receipt, the Web output's `tokens.css` and `components.css`, the two DTCG files, and `notes.md` or `design/site.json` when it would write them. It names each one it finds, before it installs anything.

It does not protect `DESIGN.md`: with the `design-md` addon, a `DESIGN.md` already in the folder is replaced. [Issue 310](https://github.com/kickinrad/breacan/issues/310) tracks the fix.

It prints a line for each file it writes, `package.json` and the lockfile included. It installs `breacan` and the addons as dev dependencies with `bun add`, which makes a `package.json` where there is none. It writes `theme.toml` and a `breacan.config.ts` that lists `scheme` (with a seed), `dtcg`, the Web output (`breacan/web`, which writes the stylesheet and `components.css`) and the addons, then builds in a new process, so it needs no more than `breacan check` does.

`breacan add <addon>` takes the short name of an official addon, such as `tailwind` for `@breacan/tailwind`, a community package (`breacan-foo` or `@author/breacan-foo`), or `scheme`, `dtcg` or `web`, which the core ships and need no install. It installs the package with `bun add -d`, imports the addon in `breacan.config.ts` (made if there is none) and lists it in `addons`. It edits the file with magicast, so the rest of the file stays as written. It builds in a new process.

An addon that reads another's outputs names it in `needs` ([Addons](addons.md#helpers)), and `add` wires each one the config lacks before it: `breacan add tailwind` adds the Web output too. `breacan add apple` switches iOS on, writing `platforms: { ios: "theme" }`, when no output runs on iOS and the config does not name it, since Apple's design system draws only iOS. A `platforms` entry the config has stays as it is. Where the config's `platforms` is not a plain object literal written in place, such as a name defined above it, `add` leaves it as it is. It still finishes, and prints the line to write by hand, `ios: "theme"`.

An addon whose outputs run on several platforms, such as `react-native` on iOS and Android, asks one question: use each platform's own design system? Yes installs and wires whichever of Apple, the default system for iOS, and Material 3, for Android, is missing. A platform that already names a `follows` in the config keeps it. No installs neither, so a platform with no system of its own installed follows the foundation (see [Platforms](blend.md#platforms)).

A system whose base the project already has, however it is wired, is not installed again. `--systems` answers yes and `--no-systems` no, and `--yes` takes yes. Without a terminal it takes yes. Both flags together fail.

When the build refuses, such as for a misspelled option, the config goes back as it was, or is removed if `add` made it. `--option name=value` sets an option of the addon, repeated for each; a boolean takes `true` or `false` and a number a number. An option the addon requires and the flags leave out is asked for, and without a terminal it fails naming the flag.

A bare `breacan add` lists the addon index, a line each of name, type and description. It makes no network call, runs in or out of a project, and loads no breacan.config.ts. It reads `src/addon-index.json`, a copy of the repo's `index/` folder (one YAML file per addon, added by pull request; see `index/README.md`).

`bun scripts/addon-index.mjs` fails CI on a stale copy. It also fails on a bad entry (an unknown type, a name that breaks the naming rule, a missing field or a duplicate). `--write` refreshes the copy.

### check --json

`breacan check --json` prints one JSON object, the `CheckReport` type the core exports, and exits 1 when it finds a problem:

```json
{
  "ok": true,
  "problems": [],
  "theme": {
    "name": "tokyo-material",
    "foundation": "material",
    "kits": [{ "file": "design/theme.toml", "name": "tokyo" }],
    "sources": {
      "night": {
        "color.text.default": { "source": "kit", "kit": "design/theme.toml" },
        "color.accent.default": { "source": "theme" },
        "type.body.size": { "source": "theme" }
      }
    }
  }
}
```

| Field | Holds |
| --- | --- |
| `ok` | Whether the check passes. |
| `problems` | Each problem as `{ kind, id, message, … }`, as a command's [`problems()`](addons.md#problems) gives it. |
| `theme.name` | The `name` in theme.toml, or `theme` when it gives none. |
| `theme.foundation` | `"breacan"`, or the design system the theme stands on (see [theme.toml](theme.md#project-files)). |
| `theme.kits` | Each theme the project brings in with `theme`, a kit's, as `{ file, name }`, nearest first: its theme.toml from the project root, and the `name` it gives itself. |
| `platforms` | Each platform that is on, by name, as `{ follows, blend }`: the design system it follows and its [blend](blend.md). A platform switched off with `false` is left out. |
| `theme.sources` | By mode, then by token path, the source of each token and component token in the theme's own family that the foundation did not supply. |

A source names who supplied the value, not who bound the role to it. The check follows each alias and palette name to the last table that writes a value. So a kit that binds `color.text.default` to `ink` gives a source of `theme` when the project sets its own `ink`. A base role that follows `color.accent.default` has the source of the accent.

A source is `{ "source": "theme" }` for a value from the project's own theme.toml or an input, and `{ "source": "kit", "kit": "<file>" }` for one from a kit. A path with no entry is the foundation's. A text style splits into its fields (`type.body.family`, `size`, `weight`, `line-height` and `tracking`), so that each value has one source. A platform family's own values have no entry. A [brand asset](theme.md#brand-assets) has an entry at `assets.<slot>`, the source of the file the mode uses.

`theme` is there whenever theme.toml reads, and `theme.sources` whenever the theme's tables compile, so a failing contrast pair keeps both. A mode whose own tables fail, such as `[modes.dark.roles]` naming no role, has no sources, and the other modes keep theirs. When the build fails before either, its problem says why. A `breacan.config.ts` that does not load prints `{ "ok": false, "problems": [...] }` with its one `build` problem.

## Review

`breacan review` lists every problem `breacan check` finds, each under its `id` with three ways out:

| Way out | Does |
| --- | --- |
| fix | `breacan review --fix <id>` sets the value the problem's fix names in its file, theme.toml unless the fix names another, then builds. |
| edit | Names the key to change by hand or with the agent, or the file the problem names. |
| approve | `breacan review --approve <id> --reason "…"` records the reason under the approval's store key, then builds. |

It exits 1 while any problem is left and prints `nothing to review` when the check passes. Each write goes through the same write-back as studio's editor.

Review fails with a conflict, and writes nothing, if theme.toml changed since it was read before the check. An addon's store file is read once the check names it. It takes no lock, so an edit saved in the instant between that last read and the write is still lost. A theme.toml that does not read stops `--fix` and `--approve` with its build problem, before any write.

The fix keeps the colour's hue and chroma and moves its HCT tone the least that passes. It passes every pair the colour is held to in that mode. When the theme gives the colour as a palette name, the fix changes that palette entry and keeps the name. The listing names every role and derived colour that moves with it.

A drawn component pair that draws its roles' own colours is fixed on the role. Review offers a fix only when the theme, resolved again with it set, loses the problem and gains none in any mode or family.

An approval names a role pair, as `pair:<fg>:<bg>`, and the exception it records holds in every mode and family. So the listing shows every problem the pair clears and the `min` it records: the lowest ratio the pair reads in any of them. A problem's own id is refused, with the pair that covers it.

Only a role pair, or a component pair that draws its roles' own colours, takes an approval. A required pair in `[[contrast.pairs]]` changes its own `min` instead. The exception takes the name of the pair's existing one, or one made from the two roles, such as `text-inverse-on-surface-inverse`. When another pair's exception, a kit's included, has that name, it takes the first free name with `-2`, `-3` and on.

An approval needs a reason, and only a person gives one. With `--yes`, for an agent working alone, `--approve` writes nothing: the approval's state stays as it was, and `breacan check` still fails. `--fix` runs with `--yes`.

An addon check's problem takes the fix and the approval its check gives (see [Checks](addons.md#checks)). Its approval writes the `record` and the reason under its key, in the file the check names, and clears every problem it covers. Before it writes, review follows any link to that file. A link that leads out of the project or onto an output is refused.

An exception in theme.toml with no `why` is pending too (see [Contrast](theme.md#contrast)). Its problems' `approve.state` is `pending`, review shows its pair as pending, and an approval adds the reason to it.

## Action

`breacan action` lists each action the project's addons add, a line each of name, summary and addon. `breacan action <name>` shows the action's summary and asks before it runs it, and prints `ran <name>`, followed by the line the action returned, or `did not run <name>`.

With `--yes`, it runs without asking, for a person who has already said yes. With no terminal to ask on and no `--yes`, it runs nothing and fails, naming the flag. An unknown action fails, naming the ones there are.

## Lint

`breacan lint [<path>…]` flags a value hand-typed in source that the theme defines, one `path:line: rule: value` line per finding, and exits 1 when it finds any. With no path it reads the project root. It reads a file with one of the extensions `.css`, `.scss`, `.yaml`, `.yml`, `.py`, `.js`, `.mjs`, `.ts`, `.jinja`, `.html`, `.kt`, `.kts`, `.astro`, `.tsx`, `.jsx`, `.vue` and `.svelte`, and skips hidden folders, `node_modules` and generated files. The built-in rules are colour, motion, type size, radius, spacing and z-index. A line with `lint: own <why>` and a reason is a deliberate local value and passes.

`breacan lint --rules <file>` adds the rules of a data rules file, and `--rules` repeats. An addon writes such a file so that a project holding only the file, not the theme, lints against the theme's rules. The [coding-agent addons'](addons.md#coding-agents) `breacan.rules.json` is one.

Lint runs in a folder with no `theme.toml` or `breacan.config.ts` too, with the built-in rules and the files given. The file is `{ "rules": [ … ] }`, each record one of three kinds. A record of any other kind fails the load, naming the file and the known kinds. A file from a newer Breacán is never half read. The kinds are:

| Kind | Fields | Flags |
| --- | --- | --- |
| `usage` | `variable`, `on` (variables) | A `color`, `fill`, `stroke` or `caret-color` declaration of `variable` in a CSS block whose last `background` variable is not in `on`. |
| `variables` | `names` (variables, each starting `--`) | A `var(--x)` whose first segment is one the `names` use, when `--x` is not in `names`. |
| `emoji-icon` | none | An emoji in `.html` or `.jinja` as a stand-in for an icon: one drawn as an emoji by default, or a symbol followed by the emoji selector. Text symbols such as ©, ® and ™ pass. |

`usage` and `variables` read `.css`, `.scss`, `.html` and `.jinja` files, and the findings print as `path:line: usage:`, `theme ref:` and `icon:`. Each rule reads the file with its comments blanked, so a `var()` or an emoji inside one is not flagged: `/* */` in `.css` and `.scss`, plus `<!-- -->` in `.html`, and `{# #}` in `.jinja`. A malformed record fails, naming the file and the record's number.

An addon adds rules with a `rules` list on any of its parts: `{ name, extensions?, check(text, file) }`. `check` reads the whole file and returns each value to flag as `{ index, value }`, where `index` is its offset in the text. Without `extensions` a rule reads every linted file. The rules field is the smaller hook. A new part kind would touch kind validation, `parts()` and the help listing, and a rule needs no options of its own.
