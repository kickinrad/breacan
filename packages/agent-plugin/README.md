<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/agent-plugin

The Breacán agent-plugin addon. Its output `agent-plugin` writes one folder for coding agents. Under `skills/<theme name>/` the folder holds the skill, with a `references/` folder. Beside it are a manifest for each agent the config names and the theme as a Claude Design System.

## Install

```sh
bunx breacan add agent-plugin
```

## Usage

The `references/` folder holds `components.md` (each component of the spec, with its Material 3 and Apple guidance). It holds `DESIGN.md` (a copy of the design-md output, which the project must have). When the foundation gives reference text, such as Material 3 or Apple, `foundation.md` holds it. It also holds the theme's `notes.md` and `theme.toml` when set. The folder's `index.md` lists them.

### Agents

Claude is always on, and covers Claude Code and Claude Design. Set `codex` or `agy` to add the others. The build looks for no installed agent.

| Agent | Manifest |
| --- | --- |
| Claude | `.claude-plugin/plugin.json` |
| Codex | `.codex-plugin/plugin.json` |
| AGY | `.antigravity-plugin/plugin.json` |

Codex's and AGY's manifests also have the version that `paths.version` names.

### Claude Design

`claude-design/project/` holds the files of a Claude Design System artifact; publish that folder to the artifact. It has `tokens.json` (the artifact type's list-shaped tokens), `tokens.css` (the same values) and `components/bundle.css` (the theme's stylesheet and the web renderer's component CSS). It also has a README, a `Cover`, and a `components/<Name>/preview.html` and `README.md` for each component of the spec. It reads the Web output's stylesheet. With `platforms: { web: false }`, or no `breacan/web` in `addons`, the build writes the rest of the folder and no Claude Design files.

Options, under `@breacan/agent-plugin` in `breacan.config.ts`:

| Option | Does |
| --- | --- |
| `path` | The plugin's folder, from the project root. Required. |
| `description`, `repository` | The manifest's description (default: builds UI on the theme) and repository URL. |
| `author`, `authorEmail`, `authorUrl` | The manifest's author; the email and URL need `author`. |
| `codex`, `agy` | `true` writes that agent's manifest too. Default `false`. |
| `ownSkill` | `true` when the theme holds its own `skills/<name>/SKILL.md` in the folder; the build then writes none and fails if it is missing. Default `false`, which writes a starter. |
| `notes` | A Markdown file of the theme's own rules, copied into the references and used as Claude Design's README. |
| `theme` | The theme file copied into the references. Default `theme.toml`. |

The theme's name must be kebab-case, at most 64 characters, with at least one letter.

The references also hold `breacan.rules.json`, the theme's usage rules as data for `breacan lint --rules` (see [Commands and lint](../../docs/commands.md#lint)). It has a `usage` record for each role with `contrast` data, listing the backgrounds it may sit on. It has a `variables` record naming every variable the theme and the component renderer define, and the `emoji-icon` check.

A consumer that holds only the plugin, with no `theme.toml` and no addon, runs `breacan lint --rules <plugin>/skills/<name>/references/breacan.rules.json <paths>`. The generated skill says so. It flags a role's text colour on a background its rule does not list. It also flags a `var()` in a namespace the theme owns that the theme lacks, and an emoji standing in for an icon.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
