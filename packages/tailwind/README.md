<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/tailwind

Writes a Tailwind v4 theme over the project's CSS variables. A utility reads a variable, so it follows whatever the stylesheet (the Web output's, from `breacan/web`) sets that variable to.

## Install

```sh
bunx breacan add tailwind
```

## Usage

```ts
import { defineConfig } from "breacan";
import tailwind from "@breacan/tailwind";

export default defineConfig({ addons: [tailwind], options: { "@breacan/tailwind": { path: "src/styles/tailwind.css" } } });
```

Then load the file after `@import "tailwindcss"` and the Web output's stylesheet, so list `breacan/web` in `addons` too. `path` defaults to `src/styles/tailwind.css`. See [the reference](../../docs/core.md).

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
