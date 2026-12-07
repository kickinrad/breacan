<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/react-native

Writes the theme's values for React Native and Expo as typed TypeScript: `tokens.ios.ts` and `tokens.android.ts`, one for each platform that is on. Both export `tokens` and `textStyles` by mode. [Metro picks the file for the phone](https://reactnative.dev/docs/platform-specific-code#platform-specific-extensions) when you import `./tokens`. For TypeScript to resolve that import, set `moduleSuffixes` (such as `[".ios", ".android", ""]`) in your app's `tsconfig.json`. Dimensions are points, durations are milliseconds.

## Install

```sh
bunx breacan add react-native
```

## Usage

```ts
import { defineConfig } from "breacan";
import reactNative from "@breacan/react-native";

export default defineConfig({ addons: [reactNative], options: { "@breacan/react-native": { path: "ports/react-native" } } });
```

`path` is the folder for the two files. It defaults to `ports/react-native`, and a path that names a `.ts` file fails. See [the reference](../../docs/core.md).

## Contributing

See [CONTRIBUTING.md](../../CONTRIBUTING.md).

## License

Apache-2.0, copyright William Tierney. See [LICENSE](../../LICENSE).
