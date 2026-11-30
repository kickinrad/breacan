<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/design-md

The Breacán design-md addon, a default addon `breacan init` installs. Its output `design-md` writes the theme as a [DESIGN.md](https://github.com/google-labs-code/design.md): front matter with the core's colour, type, corner and spacing roles by name, a component for each colour pair the component spec draws, and a body that states the usage rules. The file passes `design.md lint` with no errors or warnings.

`breacan add design-md` installs it. Options, under `@breacan/design-md` in `breacan.config.ts`:

| Option | Does |
| --- | --- |
| `path` | The file to write, from the project root. Default `DESIGN.md`. |
| `body` | A Markdown file whose text replaces the generated body. The build reads it, so a change to it fails `breacan check` until you rebuild. |

The file is generated whole, so a hand-written body lives in the `body` file, not in `DESIGN.md`. The generated header is a YAML comment inside the front matter, since a DESIGN.md reader needs the front matter on line 1. The fill of `color.accent.default` is named `primary`, the colour the format asks for.

Its panel shows the generated `DESIGN.md` in studio, with the colours of the mode the header shows.
