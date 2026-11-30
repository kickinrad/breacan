<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/agent-plugin

The Breacán agent-plugin addon. Its output `agent-plugin` writes one folder that Claude Code and Codex both install. The folder holds `.claude-plugin/plugin.json`. Under `skills/<theme name>/` it holds the skill, with a `references/` folder.

## Install

```sh
bunx breacan add agent-plugin
```

## Usage

That folder holds `components.md` (each component of the spec, with its Material 3 and Apple guidance). It holds `DESIGN.md` (a copy of the design-md output, which the project must have). It also holds the theme's `notes.md` and `theme.toml` when set. The folder's `index.md` lists them.

Options, under `@breacan/agent-plugin` in `breacan.config.ts`:

| Option | Does |
| --- | --- |
| `path` | The plugin's folder, from the project root. Required. |
| `description`, `repository` | The manifest's description (default: builds UI on the theme) and repository URL. |
| `author`, `authorEmail`, `authorUrl` | The manifest's author; the email and URL need `author`. |
| `ownSkill` | `true` when the theme holds its own `skills/<name>/SKILL.md` in the folder; the build then writes none and fails if it is missing. Default `false`, which writes a starter. |
| `notes` | A Markdown file of the theme's own rules, copied into the references. |
| `theme` | The theme file copied into the references. Default `theme.toml`. |

The theme's name must be kebab-case and at most 64 characters.

The references also hold `breacan.rules.json`, the theme's usage rules as data for `breacan lint --rules` (see [Commands and lint](../../docs/commands.md#lint)). It has a `usage` record for each role with `contrast` data, listing the backgrounds it may sit on. It has a `variables` record naming every variable the theme and the component renderer define, and the `emoji-icon` check.

A consumer that holds only the plugin, with no `theme.toml` and no addon, runs `breacan lint --rules <plugin>/skills/<name>/references/breacan.rules.json <paths>`. The generated skill says so. It flags a role's text colour on a background its rule does not list. It also flags a `var()` in a namespace the theme owns that the theme lacks, and an emoji standing in for an icon.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
