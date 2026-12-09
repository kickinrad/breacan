<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/codex

The Breacán Codex addon. Its output `codex` writes a Codex plugin for the theme: `.codex-plugin/plugin.json` in the plugin folder, and the theme's skill and its references beside it. Studio's Files page lists it as **Codex**, under Agents.

## Install

```sh
bunx breacan add codex --option path=plugins/<theme name>
```

It needs the `design-md` addon, which `breacan add` wires when the config lacks it.

## Usage

The plugin folder, the skill, its references and the options are the same for every coding-agent addon: see [Coding agents](../../docs/addons.md#coding-agents). Options go under `"@breacan/codex"` in `breacan.config.ts`. Codex's manifest names its skills folder (`"skills": "./skills/"`) and has the version that `paths.version` names. In a shared plugin folder, Claude writes the skill if listed, else Codex, else AGY, whatever the order in `addons`. Each writes its own manifest.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
