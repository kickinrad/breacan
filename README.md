<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Breacán

Breacán builds one theme (your colours, type and shapes, written in `theme.toml`) into files for your app: CSS, a Tailwind theme, React Native files, `DESIGN.md` and more.

## Install

You need [Bun](https://bun.sh). The packages are not on npm yet. Until they are, serve them from a clone of this repo: run `mise run setup`, then `mise run local-registry`, and leave it running. It prints a `registry:` address. In a second terminal, run `export BUN_CONFIG_REGISTRY=<that address>`, then the commands below.

## Usage

Start a theme in an empty folder and open it:

```sh
mkdir my-theme && cd my-theme
bunx breacan init --yes
bunx breacan studio
```

`init` writes the files you edit:

- `theme.toml`: your theme.
- `breacan.config.ts`: the addons the project uses, and their options.
- `notes.md`: your design rules, in words.

It also builds the files your app reads. They are `src/styles/tokens.css`, `ports/web/components.css`, `DESIGN.md`, and two [DTCG](https://www.designtokens.org) token files in `ports/tokens/`. `breacan.receipt.json` records each built file. Without `--yes`, `init` asks for a name, a starting point such as a colour, and the addons.

`studio` prints a local address to open in a browser, and runs until you press Ctrl-C. Its Preview shows your theme on a web page, and you can edit the theme there.

### Add React Native

Stop `studio`, then add the output:

```sh
bunx breacan add react-native --yes
bunx breacan studio
```

You get `ports/react-native/tokens.ios.ts` for iOS and `ports/react-native/tokens.android.ts` for Android, and Preview adds a column for each. `--yes` also installs the Apple and Material addons, so iOS follows Apple's design system and Android follows Material's. Use `--no-systems` instead to install neither.

### Next

- After you edit `theme.toml` by hand, run `bunx breacan build`. `bunx breacan check` fails when a file no longer matches.
- Add another output, such as Tailwind: `bunx breacan add tailwind`. `bunx breacan add` lists the addons.
- Set how far a platform follows its design system in [Settings](docs/settings.md).
- Learn what each word means in the [glossary](docs/glossary.md).
- Read how `theme.toml` works in the [reference](docs/core.md).
- Build apps on a kit with the [breacan plugin](plugins/breacan/README.md) for Claude Code and Codex.

The name is said BRAK-awn, Irish for tartan. Breacán reads and writes [DTCG 2025.10](https://www.designtokens.org) design tokens, so other token tools read what it writes.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
