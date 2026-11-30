<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/template

Writes your own template files with the palette filled in, for apps Breacán has no output for, such as terminal and editor themes.

## Install

```sh
bunx breacan add template
```

## Usage

```ts
import template from "@breacan/template";
export default defineConfig({ addons: [template], options: { "@breacan/template": { from: "templates", to: "ports" } } });
```

Each file under `from` is written to the same path under `to`. A `{{<mode>.<colour>}}` slot becomes the palette entry named `<mode>-<colour>` as `#rrggbb`, and `{{name}}` becomes the theme's name. Every other byte stays.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
