# Breacán

Breacán is a command-line tool that turns one design look into ready-to-use files for every platform.

You describe a look once: a few seed colours, a colour scheme, a website or a full set of design tokens. Breacán fills in what you leave out from a neutral base, such as type, spacing, shape, motion and icons. It then writes CSS, a Tailwind theme, a React Native module, `DESIGN.md`, an agent plugin and more. It checks every colour pair for contrast on the way. Use it to keep a website, a phone app and an AI agent on one look without copying values between them by hand.

Its input and output are [DTCG 2025.10](https://www.designtokens.org) design tokens, the W3C community group's standard format, so other token tools read what it writes. The name is said BRAK-awn, Irish for tartan.

## Install

Breacán is an npm package. In an empty folder:

```sh
bunx breacan init --seed "#3b5bdb" --yes
breacan build
breacan check
```

`init` writes `theme.toml`, installs the `studio` and `design-md` addons and builds. To put `breacan` on your PATH, use [mise](https://mise.jdx.dev): `mise use npm:breacan bun`.

## Commands

| Command | Does |
| --- | --- |
| `breacan init` | Sets up the current folder. |
| `breacan add [<addon>]` | Installs an addon and wires it into `breacan.config.ts`. With no addon, lists the index. |
| `breacan build` | Builds every output and writes `breacan.receipt.json`. |
| `breacan check` | Fails when a file differs from the receipt. |
| `breacan lint [--rules <file>] <path>…` | Fails on app code that hand-types a value the theme defines. |
| `breacan studio` | With the `studio` addon: previews the theme on each platform and edits `theme.toml`. |

## Reference

- [The core](docs/core.md): project files, roles, addons, components, platforms, lint and the build.
- [The material addon](docs/material.md) and [the golden harness](docs/golden.md).

The [breacan plugin](plugins/breacan/README.md) gives Claude Code and Codex skills to make a kit and to build apps on one.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). There is nothing to sign.

## License

Apache-2.0, copyright William Tierney. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
