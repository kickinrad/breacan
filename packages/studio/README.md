<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/studio

The preview and editor. `breacan studio` serves a page on 127.0.0.1 that shows a frame for each output with a renderer side by side (web, and Material and Apple when the project has them), each with every shared component, in each mode. Its editor sets palette colours and roles back into `theme.toml`, one line each, then rebuilds and reloads. `--dev <url>` adds a frame of the project's own pages from its dev server.

`breacan init` installs it. In a project made before, add it with `breacan add studio`:

```ts
import { defineConfig } from "breacan";
import studio from "@breacan/studio";

export default defineConfig({ addons: [studio] });
```

See [the core page](../../docs/core.md#studio).
