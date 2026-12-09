# Changelog

## 0.1.0 (2026-12-09)


### ⚠ BREAKING CHANGES

* a project that used the built-in css output must list breacan/web in addons. Options under breacan for it now fail.
* **core:** the built-in base is named `tartan`. A theme.toml with `foundation = "breacan"` or `"neutral"` fails until it says `foundation = "tartan"` or drops the line, an addon base with `base: "neutral"` must say `base: "tartan"`, and DTCG set names read `tartan.light` and `tartan.dark` where they read `neutral.light`.
* **core:** rename each platform table in theme.toml, and in each mode, to system, such as platform.material.roles to system.material.roles.
* **core:** the web output no longer writes ports/web/index.html.
* **apple:** the apple output no longer writes index.html and takes no path option.
* **core:** addon contract 2 replaces a base's `platform`, an output's `platform` and `looks`, and every addon's Look option with the config's `platforms` map.
* **core:** 🔥 remove base, dial and Yours: foundation, theme and the Look's theme ([#278](https://github.com/kickinrad/breacan/issues/278))

### Features

* ✨ add the bun workspace, many-package releases and npm publishing ([#157](https://github.com/kickinrad/breacan/issues/157)) ([a0bac0e](https://github.com/kickinrad/breacan/commit/a0bac0e431a1bc1cbe6270734efd59957badaf71))
* ✨ one Web output, and Material and Apple as design systems that write no files ([#315](https://github.com/kickinrad/breacan/issues/315)) ([cd4eddc](https://github.com/kickinrad/breacan/commit/cd4eddc94d3ec7f8a93352cacc47db0fc9753ac6))
* **apple:** ✨ add the apple base, iOS renderer and dial ([#210](https://github.com/kickinrad/breacan/issues/210)) ([7ff8363](https://github.com/kickinrad/breacan/commit/7ff8363d0e739520ab17499f7eeba84f526949c8))
* **apple:** ✨ follow iOS contrast, transparency and motion settings ([#253](https://github.com/kickinrad/breacan/issues/253)) ([83f3ead](https://github.com/kickinrad/breacan/commit/83f3ead3a36e26ff3995d365dfe42765bc739bd3))
* **apple:** ✨ write no files and carry Apple's guidance ([#298](https://github.com/kickinrad/breacan/issues/298)) ([33493cb](https://github.com/kickinrad/breacan/commit/33493cb745501aa0748141d1918b6d38846f076d))
* **core:** ✨ a renderer says what it draws and is told the platform ([#299](https://github.com/kickinrad/breacan/issues/299)) ([275080a](https://github.com/kickinrad/breacan/commit/275080ae41077ecd5ddac6a12ce8df2b2d77d96b))
* **core:** ✨ add [fonts], [derived], [contrast] and kits as bases ([#223](https://github.com/kickinrad/breacan/issues/223)) ([3b3f775](https://github.com/kickinrad/breacan/commit/3b3f775e38c4229dc22261596898130c09109d45))
* **core:** ✨ add the Look, which replaces the Apple dial ([#265](https://github.com/kickinrad/breacan/issues/265)) ([dbeb934](https://github.com/kickinrad/breacan/commit/dbeb934fbdbf4fabb521e0392e8ad9e1e9ba7040))
* **core:** ✨ give renderers an anatomy table and commands check problems ([#233](https://github.com/kickinrad/breacan/issues/233)) ([b310b5b](https://github.com/kickinrad/breacan/commit/b310b5b6254782aa3df08fb52d455611ba442fef))
* **core:** ✨ platforms, design systems and one setting per platform ([#292](https://github.com/kickinrad/breacan/issues/292)) ([ea6a5e8](https://github.com/kickinrad/breacan/commit/ea6a5e8dfac7c6411428162178517679487a89e0))
* **core:** ✨ read design system tables only under system ([#303](https://github.com/kickinrad/breacan/issues/303)) ([2a20eeb](https://github.com/kickinrad/breacan/commit/2a20eeb33345a19eefc103d937c030e4f306af7e))
* **core:** ✨ resolve guidance once, as a chain ([#291](https://github.com/kickinrad/breacan/issues/291)) ([8e1abc3](https://github.com/kickinrad/breacan/commit/8e1abc3898e4d0176cd00b437a1fb3340bd31119))
* **core:** ✨ Tartan, Blend, design systems that draw from their bases, and platforms the config switches on ([#313](https://github.com/kickinrad/breacan/issues/313)) ([20d9354](https://github.com/kickinrad/breacan/commit/20d935458e9d4b42b48b352141fb05ff6980adc6))
* **core:** 🔥 remove base, dial and Yours: foundation, theme and the Look's theme ([#278](https://github.com/kickinrad/breacan/issues/278)) ([24698bf](https://github.com/kickinrad/breacan/commit/24698bfd3abc7d9818a930323ff0ec2fabce4739))
* **studio:** ✨ add Adaptations and Outputs pages with Look editing ([#271](https://github.com/kickinrad/breacan/issues/271)) ([88c1ec6](https://github.com/kickinrad/breacan/commit/88c1ec61dee65020b3a426e7a786373744d8362a))
* **studio:** ✨ add Review and the Project place ([#267](https://github.com/kickinrad/breacan/issues/267)) ([4e8c51a](https://github.com/kickinrad/breacan/commit/4e8c51ab415dca23c61c2a044f0a9067a031a72f))
* **studio:** ✨ draw the frames in their real fonts, tracking and icons ([#252](https://github.com/kickinrad/breacan/issues/252)) ([0bd16c1](https://github.com/kickinrad/breacan/commit/0bd16c1d1fac4fb32727741d849886ed8ec325d3))
* **studio:** ✨ open on a Theme specimen inside six places ([#258](https://github.com/kickinrad/breacan/issues/258)) ([54b4b4f](https://github.com/kickinrad/breacan/commit/54b4b4f66640b43ff1905bccbcd54f1569c3113d))
