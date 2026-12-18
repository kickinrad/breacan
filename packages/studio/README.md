<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/studio

The preview and editor. `breacan studio` serves a page on 127.0.0.1 that opens on a specimen of the theme: its foundation, colours, palette, type, corners, spacing, live components and guidance. It has four places: Theme, Components, Screens and Files (plus Project when the project adds panels or actions). Components shows each component across the platforms that are on; Screens shows the project's own screens and kit templates, with side-by-side comparison. The toolbar picks columns, both modes, size, states and variants, and the inspector, and the address keeps each choice. A click on a part opens the inspector, which names its token, role, value and origin.

## Install

```sh
bunx breacan add studio
```

## Usage

The inspector, the Theme page's palette and Tokens set roles and palette colours back into `theme.toml`, one line each, then rebuild and reload. `--dev <url>` adds a frame of the project's own pages from its dev server.

`breacan init` installs it. In a project made before, add it with `breacan add studio`:

```ts
import { defineConfig } from "breacan";
import studio from "@breacan/studio";

export default defineConfig({ addons: [studio] });
```

See [the core page](../../docs/studio.md).

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
