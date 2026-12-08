<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# Install from the preview

For a project that needs Breacán's packages before they are on npm. The rolling [`preview` prerelease](https://github.com/kickinrad/breacan/releases/tag/preview) holds every public package, packed from `main`. A download needs no token, so it works in any CI and on any machine that can reach GitHub.

## Add the packages

Point each package at its tarball in `package.json`. Override the same names, so a package that names another one resolves to the preview too:

```json
{
  "devDependencies": {
    "breacan": "https://github.com/kickinrad/breacan/releases/download/preview/breacan.tgz",
    "@breacan/apple": "https://github.com/kickinrad/breacan/releases/download/preview/breacan-apple.tgz",
    "@breacan/material": "https://github.com/kickinrad/breacan/releases/download/preview/breacan-material.tgz",
    "@breacan/react-native": "https://github.com/kickinrad/breacan/releases/download/preview/breacan-react-native.tgz",
    "@breacan/studio": "https://github.com/kickinrad/breacan/releases/download/preview/breacan-studio.tgz"
  },
  "overrides": {
    "breacan": "https://github.com/kickinrad/breacan/releases/download/preview/breacan.tgz",
    "@breacan/apple": "https://github.com/kickinrad/breacan/releases/download/preview/breacan-apple.tgz",
    "@breacan/material": "https://github.com/kickinrad/breacan/releases/download/preview/breacan-material.tgz",
    "@breacan/react-native": "https://github.com/kickinrad/breacan/releases/download/preview/breacan-react-native.tgz",
    "@breacan/studio": "https://github.com/kickinrad/breacan/releases/download/preview/breacan-studio.tgz"
  }
}
```

`breacan init` and `breacan add` install packages by name from the npm registry, so both fail until the packages are on npm, even with these overrides. Write `theme.toml` and `breacan.config.ts` by hand.

An asset's name is the package name without `@`, with `/` as `-`: `@breacan/tailwind` is `breacan-tailwind.tgz`. Then run `bun install`, and commit `bun.lock`.

## Take a newer preview

Run `bun update` and commit `bun.lock`.

The lockfile records each tarball's checksum. When a package changes on `main`, its asset gets new bytes, and `bun install`, with or without `--frozen-lockfile`, stops with `Integrity check failed for tarball` until `bun update` runs. An asset whose package did not change keeps its bytes, so its lockfile entry stays valid.

GitHub serves a replaced asset's old bytes for a few minutes, about 3 when measured. A `bun update` straight after a push to `main` can record the old checksum; run it again after 5 minutes.

## How the preview is built

The `preview` job in `.github/workflows/release.yml` runs `mise run preview-release` on each push to `main`. The script packs every public package from the commit, with fixed file modes, so the same files give the same bytes. It uploads only the tarballs whose checksum differs from the asset already there.
