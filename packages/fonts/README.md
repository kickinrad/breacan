<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/fonts

Ships the font files for the faces the theme names, with their `@font-face` rules. An app then draws in the theme's faces with nothing fetched from elsewhere. The faces come from their @fontsource packages, all OFL-1.1: Google Sans Flex, Roboto Flex (which also stands in for Roboto), Inter and Material Symbols Outlined.

## Install

```sh
bunx breacan add fonts
```

## Usage

```ts
import { defineConfig } from "breacan";
import fonts from "@breacan/fonts";

export default defineConfig({ addons: [fonts] });
```

The build writes `src/styles/fonts/fonts.css`, the font files in `files/`, and each font's OFL notice in `licenses/`. Load the stylesheet beside the `css` output's: from `src/styles`, `@import "./fonts/fonts.css";`. `path` sets the folder. A face the addon does not ship is the viewer's own, and the build warns about it. See [Build](../../docs/build.md#limits).

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. The fonts are OFL-1.1, from their own packages. See [LICENSE](../../LICENSE).
