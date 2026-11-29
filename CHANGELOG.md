# Changelog

## [0.35.0](https://github.com/kickinrad/breacan/compare/v0.34.0...v0.35.0) (2026-11-29)


### Features

* ✨ add the addon index and list it from a bare breacan add ([#203](https://github.com/kickinrad/breacan/issues/203)) ([725fb81](https://github.com/kickinrad/breacan/commit/725fb81824c7c8098f12ba01b0a2466b5ec6bb30))
* ✨ add the input part, @breacan/image and @breacan/website ([#180](https://github.com/kickinrad/breacan/issues/180)) ([079eff6](https://github.com/kickinrad/breacan/commit/079eff61377c1239a8ab8fbb8b793d0848cd2fae))
* ✨ port design-md, claude-design and agent-plugin addons ([#204](https://github.com/kickinrad/breacan/issues/204)) ([ec44dbd](https://github.com/kickinrad/breacan/commit/ec44dbded4f9d39e2e216de9a8dab103fcc42715))
* ✨ port tailwind and react-native to the addon contract ([#189](https://github.com/kickinrad/breacan/issues/189)) ([1263296](https://github.com/kickinrad/breacan/commit/1263296734462611375b4bcd35c7704fd26528cb))
* ✨ port template, obsidian and mealie to the addon contract ([#184](https://github.com/kickinrad/breacan/issues/184)) ([bb758b2](https://github.com/kickinrad/breacan/commit/bb758b22d2deebd69a3916a6bb335d408ad82613))
* **apple:** ✨ add the apple base, iOS renderer and dial ([#210](https://github.com/kickinrad/breacan/issues/210)) ([7ff8363](https://github.com/kickinrad/breacan/commit/7ff8363d0e739520ab17499f7eeba84f526949c8))
* **core:** ✨ add [fonts], [derived], [contrast] and kits as bases ([#223](https://github.com/kickinrad/breacan/issues/223)) ([3b3f775](https://github.com/kickinrad/breacan/commit/3b3f775e38c4229dc22261596898130c09109d45))
* **core:** ✨ add a generic lint that addons can extend ([#181](https://github.com/kickinrad/breacan/issues/181)) ([0584e21](https://github.com/kickinrad/breacan/commit/0584e2195398cb1e62a228513e32b21e2bb1d90b))
* **core:** ✨ add init, add and per-command help ([#190](https://github.com/kickinrad/breacan/issues/190)) ([c9ca981](https://github.com/kickinrad/breacan/commit/c9ca9818ec16c82828940e7258a8bf3fef1f3a16))
* **core:** ✨ add lint --rules for data rules files ([#205](https://github.com/kickinrad/breacan/issues/205)) ([16a6bcd](https://github.com/kickinrad/breacan/commit/16a6bcdc0d9e3935180a6f5fbefbfe3a3d3d5a36))
* **core:** ✨ add platform sets, [tokens], provenance and renderers ([#221](https://github.com/kickinrad/breacan/issues/221)) ([45c82fc](https://github.com/kickinrad/breacan/commit/45c82fcf62d0aea8cba0facfc09015e2e6e1b5bf))
* **core:** ✨ add the component spec and the web renderer ([#191](https://github.com/kickinrad/breacan/issues/191)) ([c870191](https://github.com/kickinrad/breacan/commit/c870191cf928df9e98c6e1a9cac0089cd753ab79))
* **core:** ✨ add the core roles, platform roles and the material base ([#182](https://github.com/kickinrad/breacan/issues/182)) ([a414fb0](https://github.com/kickinrad/breacan/commit/a414fb0395b1ecf0ae36e59eaeb7ea235fb9fcc0))
* **core:** ✨ build a theme's modes as one modifier, add paths.version ([#199](https://github.com/kickinrad/breacan/issues/199)) ([bda188e](https://github.com/kickinrad/breacan/commit/bda188ea37cf3dca3e970a696e58e4696bf64706))
* **core:** ✨ build theme.toml to CSS and a receipt through addons ([#176](https://github.com/kickinrad/breacan/issues/176)) ([4b7586c](https://github.com/kickinrad/breacan/commit/4b7586c8d64a0b9e569a55fee4d3e2a2300f90c2))
* **core:** ✨ reject unknown options, add ctx.output, scheme and dtcg ([#178](https://github.com/kickinrad/breacan/issues/178)) ([bf56988](https://github.com/kickinrad/breacan/commit/bf5698842dbce25e469976f3cbf1d1b5e50147f4))
* **core:** ✨ set a kit's type scale, and let base list several ([#224](https://github.com/kickinrad/breacan/issues/224)) ([88a127e](https://github.com/kickinrad/breacan/commit/88a127e0de1b22997d192cc7b44faf85ad2cb063))
* **material:** ✨ add md.sys output, renderer and component tokens ([#211](https://github.com/kickinrad/breacan/issues/211)) ([80e5dca](https://github.com/kickinrad/breacan/commit/80e5dca821cb6587b04c897b9f177375d0a7f5d0))
* **studio:** ✨ add breacan studio, the preview and editor ([#209](https://github.com/kickinrad/breacan/issues/209)) ([308282e](https://github.com/kickinrad/breacan/commit/308282e6925459b3b58c35f3678c47e7ae3dfe71))

## [0.34.0](https://github.com/kickinrad/breacan/compare/v0.33.0...v0.34.0) (2026-11-28)


### Features

* ✨ add the bun workspace, many-package releases and npm publishing ([#157](https://github.com/kickinrad/breacan/issues/157)) ([a0bac0e](https://github.com/kickinrad/breacan/commit/a0bac0e431a1bc1cbe6270734efd59957badaf71))


### Bug Fixes

* 🐛 release only the old CLI and the core, at 0.x ([#174](https://github.com/kickinrad/breacan/issues/174)) ([9d3f19a](https://github.com/kickinrad/breacan/commit/9d3f19a78c7269e2517359a8d605bc9d09f196e6))
* 🐛 release only the old CLI and the core, starting the core at 0.1.0 ([9d3f19a](https://github.com/kickinrad/breacan/commit/9d3f19a78c7269e2517359a8d605bc9d09f196e6))

## [0.33.0](https://github.com/kickinrad/breacan/compare/v0.32.1...v0.33.0) (2026-11-25)


### Features

* **sources:** ✨ task 20A, website and image imports ([#145](https://github.com/kickinrad/breacan/issues/145)) ([10ca65c](https://github.com/kickinrad/breacan/commit/10ca65ce0d5c50f851781e5e4000cc3f8afaf4a3))

## [0.32.1](https://github.com/kickinrad/breacan/compare/v0.32.0...v0.32.1) (2026-11-24)


### Bug Fixes

* **dial:** 🐛 phase 2 review: platform contrast, per-mode tint, one-mode kits ([#143](https://github.com/kickinrad/breacan/issues/143)) ([0e98d3a](https://github.com/kickinrad/breacan/commit/0e98d3a541d556fdf7616bc16debeb0e9a833671))
* **dial:** 🐛 platform contrast, per-mode tint, one-mode kits ([0e98d3a](https://github.com/kickinrad/breacan/commit/0e98d3a541d556fdf7616bc16debeb0e9a833671))

## [0.32.0](https://github.com/kickinrad/breacan/compare/v0.31.0...v0.32.0) (2026-11-24)


### ⚠ BREAKING CHANGES

* **contract:** the `kumiko` binary, a bare `breacan`, `--check`, `breacan dev`, `kumiko.config.mjs` and the `/_kumiko/` editor routes are gone; each fails naming its replacement. Generated headers say "Generated by Breacán", so every consumer's check fails until it rebuilds.

### Features

* **contract:** 🔥 task 23A, remove the kumiko aliases, rename the header ([#140](https://github.com/kickinrad/breacan/issues/140)) ([09d8393](https://github.com/kickinrad/breacan/commit/09d83936e0d2814923e84499e8734b98a2d40d0b))

## [0.31.0](https://github.com/kickinrad/breacan/compare/v0.30.0...v0.31.0) (2026-11-24)


### ⚠ BREAKING CHANGES

* **edit:** /_kumiko/bridge.js is gone.

### Features

* **edit:** breacan edit saves to theme.toml or DTCG files (task 21) ([#136](https://github.com/kickinrad/breacan/issues/136)) ([f2fade4](https://github.com/kickinrad/breacan/commit/f2fade460dc13f5f0fb23b8ff8bac681d1b39f37))

## [0.30.0](https://github.com/kickinrad/breacan/compare/v0.29.0...v0.30.0) (2026-11-24)


### Features

* **sources:** ✨ iTerm2 schemes in the scheme source (task 19) ([#135](https://github.com/kickinrad/breacan/issues/135)) ([b19b5ca](https://github.com/kickinrad/breacan/commit/b19b5ca44b4ef8ed30c78e077ec3bbd46537f307))
* **sources:** ✨ read iTerm2 schemes in scheme (task 19) ([b19b5ca](https://github.com/kickinrad/breacan/commit/b19b5ca44b4ef8ed30c78e077ec3bbd46537f307))

## [0.29.0](https://github.com/kickinrad/breacan/compare/v0.28.0...v0.29.0) (2026-11-24)


### Features

* **playground:** ✨ add the columns view (task 18) ([#130](https://github.com/kickinrad/breacan/issues/130)) ([26f5094](https://github.com/kickinrad/breacan/commit/26f5094cb55a300883a7137f96fbf6bcf740f285))

## [0.28.0](https://github.com/kickinrad/breacan/compare/v0.27.0...v0.28.0) (2026-11-24)


### ⚠ BREAKING CHANGES

* **outputs:** 🔥 delete the storybook output (task 17C) ([#127](https://github.com/kickinrad/breacan/issues/127))

### Features

* **outputs:** 🔥 delete the storybook output (task 17C) ([#127](https://github.com/kickinrad/breacan/issues/127)) ([0edf92e](https://github.com/kickinrad/breacan/commit/0edf92e0155421dc65cdd98b460a4c928a97f41d))

## [0.27.0](https://github.com/kickinrad/breacan/compare/v0.26.0...v0.27.0) (2026-11-24)


### Features

* **android:** ✨ add the Material language for Android (task 17A) ([#125](https://github.com/kickinrad/breacan/issues/125)) ([bd0cdc1](https://github.com/kickinrad/breacan/commit/bd0cdc12f9d12e4e35222e48ba1d4d1a159aa579))

## [0.26.0](https://github.com/kickinrad/breacan/compare/v0.25.0...v0.26.0) (2026-11-24)


### Features

* **apple:** ✨ breacan-apple, iOS foundations (task 15) ([#122](https://github.com/kickinrad/breacan/issues/122)) ([3fd2f08](https://github.com/kickinrad/breacan/commit/3fd2f0873c998a92ec95a4b91bc845a2de04d9b0))

## [0.25.0](https://github.com/kickinrad/breacan/compare/v0.24.0...v0.25.0) (2026-11-24)


### Features

* **expo:** ✨ emit typed platform themes ([73f7a6b](https://github.com/kickinrad/breacan/commit/73f7a6b73dead0cf0c284a1a6518bbf8af65ab9c))
* **expo:** ✨ emit typed platform themes (task 16) ([#118](https://github.com/kickinrad/breacan/issues/118)) ([73f7a6b](https://github.com/kickinrad/breacan/commit/73f7a6b73dead0cf0c284a1a6518bbf8af65ab9c))

## [0.24.0](https://github.com/kickinrad/breacan/compare/v0.23.0...v0.24.0) (2026-11-24)


### Features

* **dial:** ✨ extend the dial to every foundation ([f941c0c](https://github.com/kickinrad/breacan/commit/f941c0cd7c02c680c2a061ef5a7d52964d506fd8))
* **dial:** ✨ task 14, the dial for every foundation ([#114](https://github.com/kickinrad/breacan/issues/114)) ([f941c0c](https://github.com/kickinrad/breacan/commit/f941c0cd7c02c680c2a061ef5a7d52964d506fd8))

## [0.23.0](https://github.com/kickinrad/breacan/compare/v0.22.1...v0.23.0) (2026-11-24)


### Features

* **dial:** ✨ add the platform layer and the dial for type ([cea1236](https://github.com/kickinrad/breacan/commit/cea1236365b73c6801b294db8a233a0d972676c0))
* **dial:** ✨ task 13, the dial on one foundation (type) ([#111](https://github.com/kickinrad/breacan/issues/111)) ([cea1236](https://github.com/kickinrad/breacan/commit/cea1236365b73c6801b294db8a233a0d972676c0))

## [0.22.1](https://github.com/kickinrad/breacan/compare/v0.22.0...v0.22.1) (2026-11-24)


### Bug Fixes

* **receipt:** 🐛 list files as path and sha256 so scanners don't flag it ([#107](https://github.com/kickinrad/breacan/issues/107)) ([3cbe8c9](https://github.com/kickinrad/breacan/commit/3cbe8c9b4207f65354456a6a70319aa04579b304))

## [0.22.0](https://github.com/kickinrad/breacan/compare/v0.21.1...v0.22.0) (2026-11-24)


### Features

* **source:** ✨ read Base16 and Base24 schemes as a kit's colours ([#104](https://github.com/kickinrad/breacan/issues/104)) ([5718bcb](https://github.com/kickinrad/breacan/commit/5718bcbcab3f5e36ec2652db18c13a9f9bf4f4d3))

## [0.21.1](https://github.com/kickinrad/breacan/compare/v0.21.0...v0.21.1) (2026-11-23)


### Bug Fixes

* **check:** 🐛 name outputs kumiko never wrote instead of failing ([#101](https://github.com/kickinrad/breacan/issues/101)) ([c2893b4](https://github.com/kickinrad/breacan/commit/c2893b4c7a4afced6cf66927597ff4d894b232d7))

## [0.21.0](https://github.com/kickinrad/breacan/compare/v0.20.0...v0.21.0) (2026-11-23)


### Features

* ✨ rename kumiko to Breacán: modules, resolver, base, engines ([#99](https://github.com/kickinrad/breacan/issues/99)) ([069cfa9](https://github.com/kickinrad/breacan/commit/069cfa96579c0f397443628b70f591a0a6af9939))

## [0.20.0](https://github.com/kickinrad/kumiko/compare/v0.19.0...v0.20.0) (2026-11-17)


### Features

* live kit editing with kumiko dev, a Kit panel and a kit Storybook ([#90](https://github.com/kickinrad/kumiko/issues/90)) ([16b1fd7](https://github.com/kickinrad/kumiko/commit/16b1fd7fc9ed136054f590c32c33f5117abe6ace))

## [0.19.0](https://github.com/kickinrad/kumiko/compare/v0.18.0...v0.19.0) (2026-11-09)


### Features

* add typed React Native token output ([#86](https://github.com/kickinrad/kumiko/issues/86)) ([f531d07](https://github.com/kickinrad/kumiko/commit/f531d07b77efdeeb322a3d89cb99642e7072851d))

## [0.18.0](https://github.com/kickinrad/kumiko/compare/v0.17.1...v0.18.0) (2026-11-03)


### Features

* **plugin:** a kit can name its plugin's description ([#82](https://github.com/kickinrad/kumiko/issues/82)) ([a07ec21](https://github.com/kickinrad/kumiko/commit/a07ec21103fe1f8c419a0eef9a090d592359ba97))

## [0.17.1](https://github.com/kickinrad/kumiko/compare/v0.17.0...v0.17.1) (2026-11-03)


### Bug Fixes

* name kumiko in stale output errors ([#80](https://github.com/kickinrad/kumiko/issues/80)) ([7518f55](https://github.com/kickinrad/kumiko/commit/7518f55346e80b047b375060c4c9799f76d3efa7))

## [0.17.0](https://github.com/kickinrad/kumiko/compare/v0.16.0...v0.17.0) (2026-11-03)


### ⚠ BREAKING CHANGES

* Install the kumiko release and run kumiko with kumiko.config.mjs. The tokens command, old config name, and tokens-linux-x64 asset are removed.

### Features

* rename tokens command and config to kumiko ([#78](https://github.com/kickinrad/kumiko/issues/78)) ([343f061](https://github.com/kickinrad/kumiko/commit/343f0616be149b2d2eb1ae3c5cca7b3b909a3996))

## [0.16.0](https://github.com/kickinrad/kumiko/compare/v0.15.0...v0.16.0) (2026-11-03)


### ⚠ BREAKING CHANGES

* the plugin output no longer writes skills/<name>/SKILL.md and needs the kit's own; its links and default options are gone.

### Features

* a dtcg output for a kit's universal tokens; the kit writes its own skill ([#75](https://github.com/kickinrad/kumiko/issues/75)) ([b3e2217](https://github.com/kickinrad/kumiko/commit/b3e2217aad3ebd25200e56dd24bfd38fc4e0bb80))

## [0.15.0](https://github.com/kickinrad/kumiko/compare/v5.4.2...v0.15.0) (2026-11-03)


### ⚠ BREAKING CHANGES

* md.comp.tv-card.* leaves builtin:material; a TV app adds "builtin:material-tv" to include.
* the css output with `scheme` declares each colour once as `light-dark()` on `:root`; `[data-theme]` only sets `color-scheme`, and it needs a Baseline 2024 browser. Beer's variables sit on `:root, body.light, body.dark`, not on every `[data-theme]`.
* `--md-comp-*` variables from builtin:material that the beer output does not read leave the css output and the playground's data; a project's own component tokens stay.

### Features

* small, neutral web output: light-dark(), Beer-read component tokens, a TV layer of its own ([#71](https://github.com/kickinrad/kumiko/issues/71)) ([3f26918](https://github.com/kickinrad/kumiko/commit/3f26918a7fa62590426b331e7feb94d0d38860e5))


### Miscellaneous Chores

* **release:** restart at 0.15.0 ([#73](https://github.com/kickinrad/kumiko/issues/73)) ([9404f49](https://github.com/kickinrad/kumiko/commit/9404f491eed28708cbda8259931830a89d685e65))

## [5.4.2](https://github.com/kickinrad/kumiko/compare/v5.4.1...v5.4.2) (2026-11-02)


### Bug Fixes

* **material-you:** a token keeps its own Day value when Day doesn't share its Night alias ([#67](https://github.com/kickinrad/kumiko/issues/67)) ([0a6bb0a](https://github.com/kickinrad/kumiko/commit/0a6bb0a3a8d57b11d84e8dab1613498e3d8046cb))

## [5.4.1](https://github.com/kickinrad/kumiko/compare/v5.4.0...v5.4.1) (2026-11-02)


### Bug Fixes

* **playground:** a pane's lists keep their markers inside the text column ([#68](https://github.com/kickinrad/kumiko/issues/68)) ([ca284ce](https://github.com/kickinrad/kumiko/commit/ca284ce316abff1eb332bb2e097dd06ddc1f5c85))

## [5.4.0](https://github.com/kickinrad/kumiko/compare/v5.3.0...v5.4.0) (2026-11-02)


### Features

* template output, theme extends, and palette-only obsidian and mealie ([#65](https://github.com/kickinrad/kumiko/issues/65)) ([525650b](https://github.com/kickinrad/kumiko/commit/525650b4bc943f1f1b8cb14c6fe01c92fc7d4de6))

## [5.3.0](https://github.com/kickinrad/kumiko/compare/v5.2.0...v5.3.0) (2026-11-02)


### Features

* **playground:** one index.html that opens from disk with the project's own examples, and tokens audit checks it in a browser ([7d5f5fa](https://github.com/kickinrad/kumiko/commit/7d5f5fa9852b1c3448fccb90cd23ea20aedad523))

## [5.2.0](https://github.com/kickinrad/kumiko/compare/v5.1.0...v5.2.0) (2026-11-02)


### Features

* tokens lint flags spacing, z-index and markup off Beer ([#60](https://github.com/kickinrad/kumiko/issues/60)) ([7b1758b](https://github.com/kickinrad/kumiko/commit/7b1758b86cb6b03c7fc100fa5a9d48580a932d40))

## [5.1.0](https://github.com/kickinrad/kumiko/compare/v5.0.0...v5.1.0) (2026-11-02)


### Features

* a claude-design output, the kit as a Claude Design System's files ([#58](https://github.com/kickinrad/kumiko/issues/58)) ([5e91ac6](https://github.com/kickinrad/kumiko/commit/5e91ac6b483780f567870b14f1c9a56c08054cf5))

## [5.0.0](https://github.com/kickinrad/kumiko/compare/v4.0.0...v5.0.0) (2026-11-02)


### ⚠ BREAKING CHANGES

* in the beer output, below expanded .panes.supporting stacks both panes, and [data-close] inside panes hides from expanded up.

### Features

* the playground shows the apps' examples on Material's panes ([#56](https://github.com/kickinrad/kumiko/issues/56)) ([b53f940](https://github.com/kickinrad/kumiko/commit/b53f9401278ceeac8f4fe6144ac234729cea4150))

## [4.0.0](https://github.com/kickinrad/kumiko/compare/v3.0.0...v4.0.0) (2026-11-02)


### ⚠ BREAKING CHANGES

* material-you writes aliases as var() references and adds md.comp and md.sys.elevation; compose-tv's MenuElevation is 3.dp; a kit's marks must hold their floor on surface-container-highest too.

### Features

* native outputs carry Material, and no kit's own rules ([#54](https://github.com/kickinrad/kumiko/issues/54)) ([4046b1a](https://github.com/kickinrad/kumiko/commit/4046b1a0d3942f2cb3d1263d4f02508f6b28cd77))

## [3.0.0](https://github.com/kickinrad/kumiko/compare/v2.0.0...v3.0.0) (2026-11-02)


### ⚠ BREAKING CHANGES

* the derived target, kit.contrast and the theme's written token files are gone; so are the title, modes, font, palette, iconFont, shadowOpacity and the playground's css, beer, tailwind and icon options. Move them into theme.toml.

### Features

* a kit is its theme.toml ([#52](https://github.com/kickinrad/kumiko/issues/52)) ([5c80e03](https://github.com/kickinrad/kumiko/commit/5c80e036a7e6d336b58820c04f8dbc4aca1c2c19))

## [2.0.0](https://github.com/kickinrad/kumiko/compare/v1.14.0...v2.0.0) (2026-11-02)


### ⚠ BREAKING CHANGES

* a config must list its targets; theme-json, path-named targets, the com.kickinrad.css extension and named font weights are gone.

### Features

* a lean core, named kumiko ([#50](https://github.com/kickinrad/kumiko/issues/50)) ([0385207](https://github.com/kickinrad/kumiko/commit/03852078566c42e6959f15181a3a3aa505266e16))

## [1.14.0](https://github.com/kickinrad/kumiko/compare/v1.13.0...v1.14.0) (2026-11-01)


### Features

* **playground:** Material's panes inside Beer's main, and a list item's own container ([#48](https://github.com/kickinrad/kumiko/issues/48)) ([ec6dfde](https://github.com/kickinrad/kumiko/commit/ec6dfde10bad7334e3d38b8c80a9b311591d32a4))

## [1.13.0](https://github.com/kickinrad/kumiko/compare/v1.12.0...v1.13.0) (2026-10-31)


### Features

* **playground:** a full-width top app bar with the kit's mark, and a rail that expands ([#46](https://github.com/kickinrad/kumiko/issues/46)) ([7bcdf44](https://github.com/kickinrad/kumiko/commit/7bcdf44053e7570fe5493d8074cbe4fd020c5201))

## [1.12.0](https://github.com/kickinrad/kumiko/compare/v1.11.0...v1.12.0) (2026-10-31)


### Features

* **playground:** the rail, the list, the mode switch and the Rules item follow Material ([#44](https://github.com/kickinrad/kumiko/issues/44)) ([9d14605](https://github.com/kickinrad/kumiko/commit/9d14605652ae23198775d87868e4f8923d207247))

## [1.11.0](https://github.com/kickinrad/tokens/compare/v1.10.0...v1.11.0) (2026-10-29)


### Features

* the playground gains Foundations, Components, Cards and Pages ([#40](https://github.com/kickinrad/tokens/issues/40)) ([e96a2a5](https://github.com/kickinrad/tokens/commit/e96a2a5977fd9bbc83e669a483f45b41e9b3e870))


### Bug Fixes

* an invalid token file exits with its parse error instead of hanging ([#38](https://github.com/kickinrad/tokens/issues/38)) ([f25f009](https://github.com/kickinrad/tokens/commit/f25f0094f404b17db613d0670d5acfa12a3645f7)), closes [#37](https://github.com/kickinrad/tokens/issues/37)

## [1.10.0](https://github.com/kickinrad/tokens/compare/v1.9.0...v1.10.0) (2026-10-29)


### Features

* the playground is built in: one kit-agnostic page on the kit's web outputs ([#35](https://github.com/kickinrad/tokens/issues/35)) ([24339e4](https://github.com/kickinrad/tokens/commit/24339e42ee51f2441dcbaa18d63589629cf26e32))

## [1.9.0](https://github.com/kickinrad/tokens/compare/v1.8.0...v1.9.0) (2026-10-29)


### Features

* a material-you output writes the Material You theme file for Home Assistant ([#33](https://github.com/kickinrad/tokens/issues/33)) ([75f7226](https://github.com/kickinrad/tokens/commit/75f72265774f916be3dda621af355db90fd029f9))
* the web outputs are built in: css pins modes and carries springs, and beer ([#29](https://github.com/kickinrad/tokens/issues/29)) ([a0641af](https://github.com/kickinrad/tokens/commit/a0641afb5af93efdefcf47534a19374c738f192f))

## [1.8.0](https://github.com/kickinrad/tokens/compare/v1.7.0...v1.8.0) (2026-10-29)


### Features

* tailwind, compose-tv, obsidian and mealie are built in ([#31](https://github.com/kickinrad/tokens/issues/31)) ([d2006db](https://github.com/kickinrad/tokens/commit/d2006db2988c37077b9823ed6829bac15ae89bc5))

## [1.7.0](https://github.com/kickinrad/tokens/compare/v1.6.0...v1.7.0) (2026-10-29)


### Features

* tokens lint fails a consumer's hand-typed colour, motion, type size or radius ([#27](https://github.com/kickinrad/tokens/issues/27)) ([3a2b3d8](https://github.com/kickinrad/tokens/commit/3a2b3d86d07b4601f37bac2791cf7b986dc722d2))


### Bug Fixes

* the generated header names no engine version ([#30](https://github.com/kickinrad/tokens/issues/30)) ([297eb5e](https://github.com/kickinrad/tokens/commit/297eb5ef54c4f05f5e8ac0b074ba848d1c1f1573))

## [1.6.0](https://github.com/kickinrad/tokens/compare/v1.5.0...v1.6.0) (2026-10-29)


### Features

* a kit's tokens are no longer schema-checked ([#24](https://github.com/kickinrad/tokens/issues/24)) ([29cc0b9](https://github.com/kickinrad/tokens/commit/29cc0b9b4424ced02603993f715b2d7e681c5909))
* theme.toml fits a real kit: partial roles, another mode's colour, Material faces ([#25](https://github.com/kickinrad/tokens/issues/25)) ([8c2b9b1](https://github.com/kickinrad/tokens/commit/8c2b9b160ec40d2cdea11153fd9f8dd43682f188))

## [1.5.0](https://github.com/kickinrad/tokens/compare/v1.4.0...v1.5.0) (2026-10-29)


### Features

* the derived colour roles, spring easings and type scale are built in ([#22](https://github.com/kickinrad/tokens/issues/22)) ([09c7481](https://github.com/kickinrad/tokens/commit/09c7481f76bc8d0e60dab9a17ab078dc36976e25))

## [1.4.0](https://github.com/kickinrad/tokens/compare/v1.3.0...v1.4.0) (2026-10-29)


### Features

* a kit's generated text files carry a header, and the check fails without it ([#12](https://github.com/kickinrad/tokens/issues/12)) ([ebdbd33](https://github.com/kickinrad/tokens/commit/ebdbd332e2b59ecc3489dd4c1f938316cb314a5f))
* a kit's theme.toml becomes DTCG 2025.10 tokens, palette per mode ([#20](https://github.com/kickinrad/tokens/issues/20)) ([c60add5](https://github.com/kickinrad/tokens/commit/c60add5cccd3ef57a43d1404adef379946e1ef64))
* a kit's tokens are checked against the DTCG 2025.10 schema ([#13](https://github.com/kickinrad/tokens/issues/13)) ([7d8e856](https://github.com/kickinrad/tokens/commit/7d8e856cffaa7336262cc6d30073cb102bc34494))
* the colour maths move in; a kit's contrast pairs are checked ([#14](https://github.com/kickinrad/tokens/issues/14)) ([3677242](https://github.com/kickinrad/tokens/commit/3677242faade4ce3e1a00b4f5d77f23d3afdb25e))
* the Material 3 baseline is built in; re-vendor by hand ([#17](https://github.com/kickinrad/tokens/issues/17)) ([f2da579](https://github.com/kickinrad/tokens/commit/f2da57954e30e0bb3663af95cc094829fd55ab66))

## [1.3.0](https://github.com/kickinrad/tokens/compare/v1.2.0...v1.3.0) (2026-10-29)


### Features

* a config may declare a kit; targets get its root, version and name ([#11](https://github.com/kickinrad/tokens/issues/11)) ([5604b46](https://github.com/kickinrad/tokens/commit/5604b465044f41c605565523d1478d34b715de15))

## [1.2.0](https://github.com/kickinrad/tokens/compare/v1.1.0...v1.2.0) (2026-10-28)


### Features

* include option for a silent base token layer ([#5](https://github.com/kickinrad/tokens/issues/5)) ([d9edb5d](https://github.com/kickinrad/tokens/commit/d9edb5de9673f5a62f031bd4fd31b5c6d5673428))

## [1.1.0](https://github.com/kickinrad/tokens/compare/tokens-v1.0.0...tokens-v1.1.0) (2026-10-19)


### Features

* tokens builder as a standalone Bun binary ([b6179c5](https://github.com/kickinrad/tokens/commit/b6179c5c3375f186f3376ce828a808f39a27fac6))


### Bug Fixes

* build token files in sorted order ([#2](https://github.com/kickinrad/tokens/issues/2)) ([6492e53](https://github.com/kickinrad/tokens/commit/6492e53749f364c72c71b16cb15fe7b10825d6f5))

**Release note:** 6492e53 also changed the frozen golden outputs under `tests/expected/`. That change should have been marked breaking and released as 2.0.0, not included in 1.1.0.
