<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Breacán

Breacán turns one design look, written once in `theme.toml`, into ready-to-use files for every platform: CSS, a Tailwind theme, a React Native module, `DESIGN.md` and more.

## Install

You need [Bun](https://bun.sh). In an empty folder, run:

```sh
bunx breacan init
```

`init` asks for a name, what to start from (a colour such as `#3b5bdb`, an image, a website or a kit; leave it empty to start from the neutral look) and the addons to install. Press Enter, or run `bunx breacan init --yes`, to take each default: the folder's name, nothing to start from, and the `studio` and `design-md` addons.

It writes `theme.toml`, which holds your decisions, and `breacan.config.ts`, which lists the addons. Then it builds: CSS in `src/styles/`, DTCG tokens in `ports/tokens/`, `DESIGN.md`, and `breacan.receipt.json`, the record of every file written.

Until the packages are on npm, add them to a project from the [preview release](docs/preview.md) instead.

## Usage

Preview the theme on each platform and edit its colours:

```sh
bunx breacan studio
```

It prints a local address, such as `http://127.0.0.1:4400/`, to open in a browser, and runs until you press Ctrl-C.

Check that every file still matches the receipt:

```sh
bunx breacan check
```

It prints nothing and exits 0 when every file matches. After you edit `theme.toml` by hand, run `bunx breacan build` to write the files again.

## Next

- Add an output, such as Tailwind: `bunx breacan add tailwind`. Run `bunx breacan add` to list them all.
- Learn what each word means in the [glossary](docs/glossary.md).
- Read how `theme.toml` works in the [reference](docs/core.md).
- Build apps on a kit with the [breacan plugin](plugins/breacan/README.md) for Claude Code and Codex.

The name is said BRAK-awn, Irish for tartan. Breacán reads and writes [DTCG 2025.10](https://www.designtokens.org) design tokens, so other token tools read what it writes.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
