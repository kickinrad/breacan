# Changelog

## 0.1.0 (2026-12-09)


### ⚠ BREAKING CHANGES

* a project that used the built-in css output must list breacan/web in addons. Options under breacan for it now fail.
* **core:** the built-in base is named `tartan`. A theme.toml with `foundation = "breacan"` or `"neutral"` fails until it says `foundation = "tartan"` or drops the line, an addon base with `base: "neutral"` must say `base: "tartan"`, and DTCG set names read `tartan.light` and `tartan.dark` where they read `neutral.light`.
* **core:** rename each platform table in theme.toml, and in each mode, to system, such as platform.material.roles to system.material.roles.
* **react-native:** ✨ write one tokens file for each platform ([#295](https://github.com/kickinrad/breacan/issues/295))
* **core:** addon contract 2 replaces a base's `platform`, an output's `platform` and `looks`, and every addon's Look option with the config's `platforms` map.
* **core:** 🔥 remove base, dial and Yours: foundation, theme and the Look's theme ([#278](https://github.com/kickinrad/breacan/issues/278))

### Features

* ✨ add the bun workspace, many-package releases and npm publishing ([#157](https://github.com/kickinrad/breacan/issues/157)) ([a0bac0e](https://github.com/kickinrad/breacan/commit/a0bac0e431a1bc1cbe6270734efd59957badaf71))
* ✨ one Web output, and Material and Apple as design systems that write no files ([#315](https://github.com/kickinrad/breacan/issues/315)) ([cd4eddc](https://github.com/kickinrad/breacan/commit/cd4eddc94d3ec7f8a93352cacc47db0fc9753ac6))
* ✨ port tailwind and react-native to the addon contract ([#189](https://github.com/kickinrad/breacan/issues/189)) ([1263296](https://github.com/kickinrad/breacan/commit/1263296734462611375b4bcd35c7704fd26528cb))
* **core:** ✨ add platform sets, [tokens], provenance and renderers ([#221](https://github.com/kickinrad/breacan/issues/221)) ([45c82fc](https://github.com/kickinrad/breacan/commit/45c82fcf62d0aea8cba0facfc09015e2e6e1b5bf))
* **core:** ✨ add the Look, which replaces the Apple dial ([#265](https://github.com/kickinrad/breacan/issues/265)) ([dbeb934](https://github.com/kickinrad/breacan/commit/dbeb934fbdbf4fabb521e0392e8ad9e1e9ba7040))
* **core:** ✨ platforms, design systems and one setting per platform ([#292](https://github.com/kickinrad/breacan/issues/292)) ([ea6a5e8](https://github.com/kickinrad/breacan/commit/ea6a5e8dfac7c6411428162178517679487a89e0))
* **core:** ✨ read design system tables only under system ([#303](https://github.com/kickinrad/breacan/issues/303)) ([2a20eeb](https://github.com/kickinrad/breacan/commit/2a20eeb33345a19eefc103d937c030e4f306af7e))
* **core:** ✨ Tartan, Blend, design systems that draw from their bases, and platforms the config switches on ([#313](https://github.com/kickinrad/breacan/issues/313)) ([20d9354](https://github.com/kickinrad/breacan/commit/20d935458e9d4b42b48b352141fb05ff6980adc6))
* **core:** 🔥 remove base, dial and Yours: foundation, theme and the Look's theme ([#278](https://github.com/kickinrad/breacan/issues/278)) ([24698bf](https://github.com/kickinrad/breacan/commit/24698bfd3abc7d9818a930323ff0ec2fabce4739))
* **react-native:** ✨ write one tokens file for each platform ([#295](https://github.com/kickinrad/breacan/issues/295)) ([167b784](https://github.com/kickinrad/breacan/commit/167b78458f8db8832cc1e8e00e209705180c9f12))
* **studio:** ✨ add Adaptations and Outputs pages with Look editing ([#271](https://github.com/kickinrad/breacan/issues/271)) ([88c1ec6](https://github.com/kickinrad/breacan/commit/88c1ec61dee65020b3a426e7a786373744d8362a))
* **studio:** ✨ add Review and the Project place ([#267](https://github.com/kickinrad/breacan/issues/267)) ([4e8c51a](https://github.com/kickinrad/breacan/commit/4e8c51ab415dca23c61c2a044f0a9067a031a72f))
