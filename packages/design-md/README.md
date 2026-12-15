<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/design-md

The Breacán design-md addon is a default addon that `breacan init` installs. Its output `design-md` writes the theme as a [DESIGN.md](https://github.com/google-labs-code/design.md). The front matter holds the core's colour, type, corner and spacing roles by name. It also holds a component for each colour pair that the spec draws. The tokens live only there; the body is the kit's guidance.

## Install

```sh
bunx breacan add design-md
```

## Usage

The body is the theme's [guidance](../../docs/glossary.md). The foundation's comes first, in a section named for its design system, such as "From Material 3". Then each section holds each kit's `notes.md` (beside its theme.toml, the farthest kit first) and then the theme's own. The sections are Character, Colour use, Type, Layout, Shape, Components, Motion, Writing, and Do and Don't. Breacán adds only the rules it derives from the theme. Colour use gets a table of the colours that pass contrast on each fill, and Do and Don't gets the rules about tokens. The file passes `design.md lint` with no errors or warnings.

`breacan add design-md` installs it. Options, under `@breacan/design-md` in `breacan.config.ts`:

| Option | Does |
| --- | --- |
| `path` | The file to write, from the project root. Default `DESIGN.md`. |
| `notes` | The theme's own notes, a Markdown file such as `notes.md`, from the project root. With none, and no guidance from the foundation or a kit, the body holds only the derived rules. The build reads it, so a change to it fails `breacan check` until you rebuild. |

A theme with [brand assets](../../docs/theme.md#brand-assets) also gets a Brand assets section, which lists each slot's files from the project's root.

### notes.md

[`template/notes.md`](template/notes.md) is the file to start from. Each `## ` heading is one of the nine sections, and the build fails on any other heading, naming it. The title and HTML comments are left out, and so is a section left empty. Text before the first section stays at the top of the body. A draft that no person has reviewed starts with this line, which the person deletes once they have checked it:

```markdown
> Not reviewed: an agent drafted this guidance, and no person has checked it yet.
```

The breacan plugin's `make-kit` skill drafts the guidance to the same sections. The `claude`, `codex` and `agy` addons take the same file as its `notes` option.

The file is generated whole, so guidance goes in `notes.md`, not in `DESIGN.md`. The generated header is a YAML comment inside the front matter, since a DESIGN.md reader needs the front matter on line 1. The fill of `color.accent.default` is named `primary`, the colour the format asks for.

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
