<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Studio

`@breacan/studio`, a default addon `init` installs, adds the command `breacan studio [--port <n>] [--dev <url>]`. It serves a page on 127.0.0.1 (port 4400 by default; `0` picks a free one) and prints its address.

The page shows a frame side by side for each output of the project that has a renderer (see [Renderers](addons.md#renderers)), in the config's order: `web` from `breacan/web`, `material-web` from `@breacan/material` and `apple` from `@breacan/apple` when the project lists those addons. Each frame is the page the core's `render(name)` returns, drawn from theme.toml as it is now, at `/frame/<output>/`, with the page's own files beside it at `/frame/<output>/<path>`. A renderer that fails gets a frame that shows its message, and the other frames still draw. A project with no renderer gets a line that says to add one. A mode switch pins every frame to one of the theme's modes, through `data-theme` on the frame's root. `--dev <url>` adds a frame of the project's own pages from its dev server; that frame is another origin, so the mode switch does not reach it.

The editor beside the frames sets palette colours and the roles `[roles]` takes (colours, lengths and numbers), in the chosen mode: the theme's plain tables for the default mode, or `[modes.<mode>.palette]` and `[modes.<mode>.roles]` for another; a theme with no `[modes]` of its own has one set of tables for every mode. A role set back to "From the base" loses its line. Each edit changes one line of theme.toml (`packages/studio/src/toml-edit.ts`): a key already set keeps its spelling and comment, and a new key joins its own table in the spelling the table uses, or a new table beside its kin. Then studio builds, as `breacan build` does, and every open page reloads its frames. An edit whose build fails puts theme.toml back as it was and shows the build's message. A change to theme.toml on disk also rebuilds and reloads; one that does not build, or a file that cannot be read, shows why and writes nothing, and the page shows that problem until a build succeeds, a page opened later included. When a build after an edit fails but theme.toml changed on disk meanwhile, studio leaves the file as it is and builds it in turn. An edit that cannot reach the server, or a page that loses it, says so in the status line.

The server answers only to `127.0.0.1` and `localhost` on its port, so a DNS-rebinding page can neither read the theme nor edit it, and it takes an edit only as JSON from its own origin.
