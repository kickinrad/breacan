<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/obsidian

Writes a CSS snippet per mode for the [Minimal](https://github.com/kepano/obsidian-minimal) theme: `<path>-<mode>.css`.

## Install

```sh
bunx breacan add obsidian
```

## Usage

Each option names the palette colour that fills one of Minimal's slots; `path` and `font` are also required. A mode's colour is the palette entry named `<mode>-<colour>`, and the modes are `night` and `day` unless the `dark` and `light` options say otherwise. Hues the project does not name (`orange`, `yellow`, `green`, `cyan`) leave their slot out.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
