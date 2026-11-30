<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/website

Reads a live website into a starting point. Its elected colours are the palette names `site-1` to `site-3`. Every colour, font, radius and space it finds is a `needs-review` primitive under `site`. Run `breacan site` once to keep the values in `design/site.json`; builds read that file and never the network. It needs Chrome.

## Install

```sh
bunx breacan add website
```

## Usage

```ts
import { defineConfig } from "breacan";
import website from "@breacan/website";

export default defineConfig({ addons: [website], options: { "@breacan/website": { url: "https://example.com" } } });
```

See [the reference](../../docs/core.md).

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
