<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/react-native

Writes the theme's values as one typed TypeScript file for React Native and Expo. It holds `tokens` and `textStyles` by mode, and `themes` by platform and mode when a resolution has a `platform` input (the core builds none yet). Dimensions are points, durations are milliseconds.

## Install

```sh
bunx breacan add react-native
```

## Usage

```ts
import { defineConfig } from "breacan";
import reactNative from "@breacan/react-native";

export default defineConfig({ addons: [reactNative], options: { "@breacan/react-native": { path: "ports/react-native/tokens.ts" } } });
```

`path` defaults to `ports/react-native/tokens.ts` and must end in `.ts`. See [the reference](../../docs/core.md).

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
