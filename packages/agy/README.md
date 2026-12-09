<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/agy

The Breacán AGY addon. Its output `agy` writes an Antigravity plugin for the theme: `.antigravity-plugin/plugin.json` in the plugin folder, and the theme's skill and its references beside it. Studio's Files page lists it as **AGY**, under Agents.

## Install

```sh
bunx breacan add agy --option path=plugins/<theme name>
```

It needs the `design-md` addon, which `breacan add` wires when the config lacks it.

## Usage

The plugin folder, the skill, its references and the options are the same for every coding-agent addon: see [Coding agents](../../docs/addons.md#coding-agents). Options go under `"@breacan/agy"` in `breacan.config.ts`. AGY's manifest has the version that `paths.version` names. Beside Claude or Codex in the same folder, the first of them writes the skill and AGY its manifest alone.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
