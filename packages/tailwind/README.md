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
import web from "breacan/web";
import tailwind from "@breacan/tailwind";

export default defineConfig({ addons: [web, tailwind], options: { "@breacan/tailwind": { path: "src/styles/tailwind.css" } } });
```

Tailwind's utilities read the variables of the Web output's stylesheet, so the project lists `breacan/web` too; `breacan add tailwind` adds it when the project lacks it. Load the file after `@import "tailwindcss"` and that stylesheet. `path` defaults to `src/styles/tailwind.css`. See [the reference](../../docs/core.md).

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
