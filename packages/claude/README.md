<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/claude

The Breacán Claude addon. Its output `claude` writes a Claude Code plugin for the theme: `.claude-plugin/plugin.json` in the plugin folder, the theme's skill and its references beside it, and the theme as a Claude Design System. Studio's Files page lists it as **Claude**, under Agents.

## Install

```sh
bunx breacan add claude --option path=plugins/<theme name>
```

It needs the `design-md` addon, which `breacan add` wires when the config lacks it.

## Usage

The plugin folder, the skill, its references and the options are the same for every coding-agent addon: see [Coding agents](../../docs/addons.md#coding-agents). Options go under `"@breacan/claude"` in `breacan.config.ts`. Claude's manifest has no version. In a shared plugin folder, Claude writes the skill if listed, else Codex, else AGY, whatever the order in `addons`. Each writes its own manifest.

### Claude Design

`claude-design/project/` holds the files of a Claude Design System artifact; publish that folder to the artifact. It has `tokens.json` (the artifact type's list-shaped tokens), `tokens.css` (the same values) and `components/bundle.css`. The bundle is the Web output's files as it writes them, byte for byte: the stylesheet, `components.css`, and the stylesheets among the web files of the system Web follows; a system file that is not CSS stays out. So a theme whose Web follows Material 3 bundles Material's `components.css` and `md-sys.css`. The folder also has a README (the `notes` file, without its title, when set), a `Cover`, and a `components/<Name>/preview.html` and `README.md` for each component of the spec.

With `platforms: { web: false }`, or no `breacan/web` in `addons`, the build writes the plugin and no Claude Design files. With `components: false` in the `web` options, the build fails: the bundle needs `components.css`.

The theme's name needs at least one letter, which the bundle's script takes as its namespace.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
