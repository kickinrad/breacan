<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/studio

The preview and editor. `breacan studio` serves a page on 127.0.0.1 that opens on a specimen of the theme: its foundation, colours, palette, type, corners, spacing, live components and guidance. It has three places: Theme, Preview and Files. Preview shows the chosen screen or component in a column for each platform that is on: Web, iOS and Android. Its compare bar picks the columns, both modes, the size and the states and variants, and the address keeps each choice. A click on a part opens the inspector, which names its token, role, value and origin.

## Install

```sh
bunx breacan add studio
```

## Usage

The inspector, the Theme page's palette and All values set roles and palette colours back into `theme.toml`, one line each, then rebuild and reload. `--dev <url>` adds a frame of the project's own pages from its dev server.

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
