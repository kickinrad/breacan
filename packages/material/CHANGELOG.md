# Changelog

## 0.1.0 (2026-12-09)


### ⚠ BREAKING CHANGES

* a project that used the built-in css output must list breacan/web in addons. Options under breacan for it now fail.
* **core:** the built-in base is named `tartan`. A theme.toml with `foundation = "breacan"` or `"neutral"` fails until it says `foundation = "tartan"` or drops the line, an addon base with `base: "neutral"` must say `base: "tartan"`, and DTCG set names read `tartan.light` and `tartan.dark` where they read `neutral.light`.
* **core:** rename each platform table in theme.toml, and in each mode, to system, such as platform.material.roles to system.material.roles.
* **core:** the web output no longer writes ports/web/index.html.
* **material:** ports/material/index.html is no longer written, and ports/md-sys and ports/material are written only where Web follows Material.
* **core:** addon contract 2 replaces a base's `platform`, an output's `platform` and `looks`, and every addon's Look option with the config's `platforms` map.
* **core:** 🔥 remove base, dial and Yours: foundation, theme and the Look's theme ([#278](https://github.com/kickinrad/breacan/issues/278))

### Features

* ✨ add the bun workspace, many-package releases and npm publishing ([#157](https://github.com/kickinrad/breacan/issues/157)) ([a0bac0e](https://github.com/kickinrad/breacan/commit/a0bac0e431a1bc1cbe6270734efd59957badaf71))
* ✨ one Web output, and Material and Apple as design systems that write no files ([#315](https://github.com/kickinrad/breacan/issues/315)) ([cd4eddc](https://github.com/kickinrad/breacan/commit/cd4eddc94d3ec7f8a93352cacc47db0fc9753ac6))
* **core:** ✨ a renderer says what it draws and is told the platform ([#299](https://github.com/kickinrad/breacan/issues/299)) ([275080a](https://github.com/kickinrad/breacan/commit/275080ae41077ecd5ddac6a12ce8df2b2d77d96b))
* **core:** ✨ add platform sets, [tokens], provenance and renderers ([#221](https://github.com/kickinrad/breacan/issues/221)) ([45c82fc](https://github.com/kickinrad/breacan/commit/45c82fcf62d0aea8cba0facfc09015e2e6e1b5bf))
* **core:** ✨ add the core roles, platform roles and the material base ([#182](https://github.com/kickinrad/breacan/issues/182)) ([a414fb0](https://github.com/kickinrad/breacan/commit/a414fb0395b1ecf0ae36e59eaeb7ea235fb9fcc0))
* **core:** ✨ add the Look, which replaces the Apple dial ([#265](https://github.com/kickinrad/breacan/issues/265)) ([dbeb934](https://github.com/kickinrad/breacan/commit/dbeb934fbdbf4fabb521e0392e8ad9e1e9ba7040))
* **core:** ✨ build a theme's modes as one modifier, add paths.version ([#199](https://github.com/kickinrad/breacan/issues/199)) ([bda188e](https://github.com/kickinrad/breacan/commit/bda188ea37cf3dca3e970a696e58e4696bf64706))
* **core:** ✨ give renderers an anatomy table and commands check problems ([#233](https://github.com/kickinrad/breacan/issues/233)) ([b310b5b](https://github.com/kickinrad/breacan/commit/b310b5b6254782aa3df08fb52d455611ba442fef))
* **core:** ✨ platforms, design systems and one setting per platform ([#292](https://github.com/kickinrad/breacan/issues/292)) ([ea6a5e8](https://github.com/kickinrad/breacan/commit/ea6a5e8dfac7c6411428162178517679487a89e0))
* **core:** ✨ read design system tables only under system ([#303](https://github.com/kickinrad/breacan/issues/303)) ([2a20eeb](https://github.com/kickinrad/breacan/commit/2a20eeb33345a19eefc103d937c030e4f306af7e))
* **core:** ✨ set a kit's type scale, and let base list several ([#224](https://github.com/kickinrad/breacan/issues/224)) ([88a127e](https://github.com/kickinrad/breacan/commit/88a127e0de1b22997d192cc7b44faf85ad2cb063))
* **core:** ✨ Tartan, Blend, design systems that draw from their bases, and platforms the config switches on ([#313](https://github.com/kickinrad/breacan/issues/313)) ([20d9354](https://github.com/kickinrad/breacan/commit/20d935458e9d4b42b48b352141fb05ff6980adc6))
* **core:** 🔥 remove base, dial and Yours: foundation, theme and the Look's theme ([#278](https://github.com/kickinrad/breacan/issues/278)) ([24698bf](https://github.com/kickinrad/breacan/commit/24698bfd3abc7d9818a930323ff0ec2fabce4739))
* **material:** ✨ add md.sys output, renderer and component tokens ([#211](https://github.com/kickinrad/breacan/issues/211)) ([80e5dca](https://github.com/kickinrad/breacan/commit/80e5dca821cb6587b04c897b9f177375d0a7f5d0))
* **material:** ✨ harmonize status, draw elevation, spring transitions ([#255](https://github.com/kickinrad/breacan/issues/255)) ([ad1695e](https://github.com/kickinrad/breacan/commit/ad1695eaf3a91d3997fb6c339e500e734d75739f))
* **material:** ✨ write Material only where Web follows it ([#296](https://github.com/kickinrad/breacan/issues/296)) ([2de1e82](https://github.com/kickinrad/breacan/commit/2de1e82903d2f88f449249964f01c65e8e4fd561))
* **studio:** ✨ add Adaptations and Outputs pages with Look editing ([#271](https://github.com/kickinrad/breacan/issues/271)) ([88c1ec6](https://github.com/kickinrad/breacan/commit/88c1ec61dee65020b3a426e7a786373744d8362a))
* **studio:** ✨ add Review and the Project place ([#267](https://github.com/kickinrad/breacan/issues/267)) ([4e8c51a](https://github.com/kickinrad/breacan/commit/4e8c51ab415dca23c61c2a044f0a9067a031a72f))
* **studio:** ✨ draw the frames in their real fonts, tracking and icons ([#252](https://github.com/kickinrad/breacan/issues/252)) ([0bd16c1](https://github.com/kickinrad/breacan/commit/0bd16c1d1fac4fb32727741d849886ed8ec325d3))
