<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Glossary

Each term has one meaning in Breacán's docs and code. A name in brackets is an old name that the term replaces. If you meet one in an old issue or a kit, read it as the term.

## The pieces

| Term | Meaning | Old names |
| --- | --- | --- |
| core | The `breacan` package: the engine and the command line. | engine, binary |
| addon | An npm package that adds parts to the core. | module, target |
| built-in | A part inside the core. | |
| default addon | An addon `breacan init` installs: `studio` and `design-md`. | preset |
| optional addon | Any other addon, installed with `breacan add`. | |
| index | The list of addons that `breacan add` prints. | registry |

## What a theme is made of

| Term | Meaning | Old names |
| --- | --- | --- |
| theme | What you bring: your colours, type and shapes, written in `theme.toml`. Tokyo Material stands on Material 3 and brings the Tokyo Mono theme. `theme = ` in theme.toml names the themes a theme brings in. See [Kits](theme.md#kits). | look; base (for a kit) |
| palette | A theme's named raw colours. | |
| brand asset | An image that carries a theme's identity, such as its logo or a texture, in a named slot. See [theme.toml](theme.md#brand-assets). | |
| role | A neutral name for a job, such as `color.text.muted`. See [theme.toml](theme.md#roles). | contract role; `md.sys.*` in the core |
| foundation | The design system a theme is built on: Tartan unless the theme names another, such as Material 3 or Apple HIG. Its values fill what the theme leaves out. A kit is never a foundation. See [theme.toml](theme.md#project-files). | built on |
| Tartan | Breacán's built-in design system: a value for every role, its colours after GitHub Primer's. A theme that names no other foundation stands on it, and `theme.toml` calls it `"tartan"`. | Default, `breacan`, `neutral` |
| source | Who supplied a value, following aliases to the table that writes it: the theme (the project's own theme.toml or an input it runs), a kit, or the foundation. | |
| base | The addon part that supplies one design system's values, such as `tartan` for Tartan or `material` for Material 3. Each base starts from another, and `tartan` roots every chain. A theme.toml names a base only through `foundation`. | extends, include, builtin |
| design system | A full set of values and rules a theme can stand on: Tartan, Material 3, Apple HIG or another published system. Tartan is built in. Each other one comes as an addon, whose base is marked `system: true`. A platform follows one. See [Design systems](platforms.md#design-systems). | design language, platform base |
| kit | The design system you make with Breacán: your theme on its foundation. Other projects can use it. | |
| guidance | The design rules a foundation, each kit and the theme give, read in that order: a base's `guidance` field, then each `notes.md`. See [DESIGN.md](../packages/design-md/README.md#notesmd). | |
| input | A part that reads a starting point, such as a seed colour or a website. | |
| mode | A variant that a media query selects, such as night and day. | media, scheme, variant, context |
| platform | Where an app runs: Web (`web`), iOS (`ios`) or Android (`android`). One is on when you add an output that runs on it, or name it in `breacan.config.ts`. See [Blend](blend.md#platforms). | adaptation |
| blend | How much of its design system one platform mixes over the theme, in four stops: theme, branded, tinted, then the system's name. Seven parts fine-tune it. See [Blend](blend.md). | setting; Look |
| `platforms` map | The `platforms` entry in `breacan.config.ts`. It holds each platform's blend, switches a platform off, or names the system it follows. | |
| `[system.<name>]` | The theme.toml table that declares the design system `<name>` and holds the values used in that system's family. See [Design systems](platforms.md#design-systems). | `[platform.<name>]` |

## Components and screens

| Term | Meaning | Old names |
| --- | --- | --- |
| component token | A part of a component and the role it uses, such as `comp.button.root.corner`. See [Components](components.md). | specimen |
| screen | Components composed into a view. | page, example |
| anatomy | A component's parts, such as a slider's track, fill and thumb. A renderer's anatomy table says where each part is in its page. See [Renderers](addons.md#renderers). | parts table |

## Outputs and checks

| Term | Meaning | Old names |
| --- | --- | --- |
| output | A part for one thing Breacán writes for, such as CSS, Tailwind, React Native or DTCG tokens. It may only draw a preview, as Apple's does. Studio shows each by its own name ([Files](studio.md)). | target |
| extension | An addon on npm, or a project's own addon file, with the same shape: an output or project adds previews, panels, checks and actions. See [Addons](addons.md#addons-and-parts). | plugin (that word means a Claude Code plugin) |
| renderer | The part of an output that draws a page for studio. | |
| studio | The preview and editor, from the `studio` addon. See [Studio](studio.md). | playground, edit, dev |
| receipt | `breacan.receipt.json`, the digest of every file a build wrote. `breacan check` holds the tree to it. See [The build](build.md). | |
| contrast floor | The least contrast ratio a pair of roles must keep. See [theme.toml](theme.md#contrast). | |
| review | The step that lists every failed check with three ways out: fix, edit and approve. See [Review](commands.md#review). | |
| approval | A person's reason, recorded under a store key, that clears a problem. A contrast pair's is an exception. See [Problems](addons.md#problems). | |
| check | A test `breacan check` runs. An addon adds its own, whose problems have the kind `<addon>/<check>`. See [Checks](addons.md#checks). | |
| action | Something an addon does when a person asks, such as a push to a design tool. It asks before it runs. See [Actions](addons.md#actions). | |
| exception | An approved `[contrast.exceptions]` entry that lowers one pair's floor, with a reason. One with no reason is pending and lowers nothing. | |
| fill order | How a role gets its value: published first, then derived, then kept from the base. See [theme.toml](theme.md#fill-order-and-mapping-tables). | |
| mapping table | A table that says which role fills which of a design system's names, with the page that backs it. | |
| served face | A face the core ships as files (Cascadia Code, Google Sans Flex, Roboto Flex, Inter, PT Mono, Material Symbols Outlined), read from the project's @fontsource package. Any other face is the viewer's own. | [Build](build.md#limits) |

## Commands

`init`, `add`, `build`, `check`, `review`, `action`, `blend` and `lint` belong to the core, and `studio` to its addon. See [Commands and lint](commands.md). The commands `new`, `edit`, `audit`, `dev` and `--check` are retired, and so is the engine's old binary name.

## theme.toml sections

`foundation`, `theme`, `[palette]`, `[modes]` (was media), `[roles]`, `[fonts]` (was faces), `[tokens]`, `[derived]`, `[contrast]` and `[system.<name>]` (was `[platform.<name>]`). The mealie addon takes what `[mealie]` held as options. [theme.toml](theme.md) describes each.
