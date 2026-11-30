<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/claude-design

The Breacán claude-design addon. Its output `claude-design` writes the theme as the files of a Claude Design System artifact under `<path>/project/`; publish that folder to the artifact. It writes `tokens.json` (the artifact type's list-shaped tokens), `tokens.css` (the same values), `components/bundle.css` (the theme's stylesheet and the web renderer's component CSS). It also writes a README, a `Cover`, and a `components/<Name>/preview.html` and `README.md` for each component of the component spec.

## Install

```sh
bunx breacan add claude-design
```

## Usage

The previews are drawn by the web renderer on the theme's roles; each README links the component's Material 3 and Apple guidance.

Options, under `@breacan/claude-design` in `breacan.config.ts`:

| Option | Does |
| --- | --- |
| `path` | The folder to write, from the project root. Default `ports/claude-design`. |
| `notes` | A Markdown file of the theme's own rules; without its title it is the README. The build reads it. |

The artifact's index (`project/design-system.json`) is the publisher's, so the addon does not write it. It shows one theme until the core has modes.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
