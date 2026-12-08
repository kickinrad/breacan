<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# The core

The package `breacan` in `packages/core` builds `theme.toml` into files through addons. These pages are reference for addon authors and for anyone reading the core. New to Breacán? Start with the [README](../README.md). The [glossary](glossary.md) defines each term once.

| Page | Holds |
| --- | --- |
| [theme.toml](theme.md) | The project's files and tables, the roles, fill order and contrast. |
| [Commands and lint](commands.md) | `init`, `add`, `build`, `check`, `review`, `action`, `look`, `lint`, and the lint rules. |
| [Addons](addons.md) | The shape of an addon and its parts, renderers, helpers and the addons the core ships. |
| [Design systems](platforms.md) | The Material and Apple bases, a theme's `[system.<name>]` tables, and who draws each platform. |
| [Settings](settings.md) | The platforms, the design system each follows, and which parts of each take the system's values. |
| [Components](components.md) | Component tokens, screens and the web renderer. |
| [Studio](studio.md) | The preview and editor. |
| [The build](build.md) | What a build does, the receipt and the core's limits. |
| [The Material addon](material.md) | How Material's tokens are vendored and checked. |
| [The golden harness](golden.md) | The frozen kit outputs a change is held to. |
| [Install from the preview](preview.md) | The rolling prerelease of every package, for projects that install before npm has them. |
