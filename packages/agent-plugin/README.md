<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/agent-plugin

The Breacán agent-plugin addon. Its output `agent-plugin` writes one folder that Claude Code and Codex both install: `.claude-plugin/plugin.json`, and under `skills/<theme name>/` the skill with a `references/` folder holding `components.md` (each component of the spec, with its Material 3 and Apple guidance), `DESIGN.md` (a copy of the design-md output, which the project must have), the theme's `notes.md` and `theme.toml` when set, and `index.md`, which lists them.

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

The addon also carries the usage rules as a lint rule: `breacan lint` flags a role's text colour, in a CSS block, on a background its `contrast` data in the core's roles does not list, such as `--color-on-accent-default` on `--color-surface-default`. A rule's `on` list is the role's `contrast.on`; the rule reads `.css`, `.scss`, `.html` and `.jinja` files.
