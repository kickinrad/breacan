# Changelog

## 0.1.0 (2026-12-09)


### ⚠ BREAKING CHANGES

* **core:** the built-in base is named `tartan`. A theme.toml with `foundation = "breacan"` or `"neutral"` fails until it says `foundation = "tartan"` or drops the line, an addon base with `base: "neutral"` must say `base: "tartan"`, and DTCG set names read `tartan.light` and `tartan.dark` where they read `neutral.light`.
* **agent-plugin:** `@breacan/claude-design` is gone. List `@breacan/agent-plugin` instead. Claude Design's files move from `ports/claude-design/` to the `claude-design/` folder under the output's `path`.
* **core:** addon contract 2 replaces a base's `platform`, an output's `platform` and `looks`, and every addon's Look option with the config's `platforms` map.

### Features

* ✨ add the bun workspace, many-package releases and npm publishing ([#157](https://github.com/kickinrad/breacan/issues/157)) ([a0bac0e](https://github.com/kickinrad/breacan/commit/a0bac0e431a1bc1cbe6270734efd59957badaf71))
* ✨ port design-md, claude-design and agent-plugin addons ([#204](https://github.com/kickinrad/breacan/issues/204)) ([ec44dbd](https://github.com/kickinrad/breacan/commit/ec44dbded4f9d39e2e216de9a8dab103fcc42715))
* **agent-plugin:** ✨ make the coding agents one output ([#300](https://github.com/kickinrad/breacan/issues/300)) ([8aa7e57](https://github.com/kickinrad/breacan/commit/8aa7e5789f5d8f11e3632cb1215fe8ab5390752a))
* **core:** ✨ platforms, design systems and one setting per platform ([#292](https://github.com/kickinrad/breacan/issues/292)) ([ea6a5e8](https://github.com/kickinrad/breacan/commit/ea6a5e8dfac7c6411428162178517679487a89e0))
* **core:** ✨ resolve guidance once, as a chain ([#291](https://github.com/kickinrad/breacan/issues/291)) ([8e1abc3](https://github.com/kickinrad/breacan/commit/8e1abc3898e4d0176cd00b437a1fb3340bd31119))
* **core:** ✨ Tartan, Blend, design systems that draw from their bases, and platforms the config switches on ([#313](https://github.com/kickinrad/breacan/issues/313)) ([20d9354](https://github.com/kickinrad/breacan/commit/20d935458e9d4b42b48b352141fb05ff6980adc6))
* **design-md:** ✨ write DESIGN.md's body from the kit's notes.md ([#260](https://github.com/kickinrad/breacan/issues/260)) ([8231d01](https://github.com/kickinrad/breacan/commit/8231d015030e98a6fe3625b7cbc12991e5d4be80))
* **studio:** ✨ add Adaptations and Outputs pages with Look editing ([#271](https://github.com/kickinrad/breacan/issues/271)) ([88c1ec6](https://github.com/kickinrad/breacan/commit/88c1ec61dee65020b3a426e7a786373744d8362a))
* **studio:** ✨ Files shows only what was written, folds fonts, and names the Tokens page ([#318](https://github.com/kickinrad/breacan/issues/318)) ([a5256c7](https://github.com/kickinrad/breacan/commit/a5256c7a4be65961432a07f864fb9b2917c35b69))
* **studio:** ✨ show addon panels, and add design-md's and mealie's ([#237](https://github.com/kickinrad/breacan/issues/237)) ([c190940](https://github.com/kickinrad/breacan/commit/c190940dd79d9a4063c80b0999c96b7929e07269))
