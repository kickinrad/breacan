# Changelog

## 0.1.0 (2026-12-09)


### ⚠ BREAKING CHANGES

* a config that lists @breacan/agent-plugin fails; replace it with @breacan/claude, @breacan/codex and @breacan/agy.
* a project that used the built-in css output must list breacan/web in addons. Options under breacan for it now fail.
* **core:** the built-in base is named `tartan`. A theme.toml with `foundation = "breacan"` or `"neutral"` fails until it says `foundation = "tartan"` or drops the line, an addon base with `base: "neutral"` must say `base: "tartan"`, and DTCG set names read `tartan.light` and `tartan.dark` where they read `neutral.light`.
* **studio:** ✨ a Preview column per platform, and Review in a panel ([#304](https://github.com/kickinrad/breacan/issues/304))
* **core:** rename each platform table in theme.toml, and in each mode, to system, such as platform.material.roles to system.material.roles.
* **core:** the web output no longer writes ports/web/index.html.
* **studio:** ✨ three places: Theme with All values, Preview and Files ([#297](https://github.com/kickinrad/breacan/issues/297))
* **material:** ports/material/index.html is no longer written, and ports/md-sys and ports/material are written only where Web follows Material.
* **apple:** the apple output no longer writes index.html and takes no path option.
* **core:** addon contract 2 replaces a base's `platform`, an output's `platform` and `looks`, and every addon's Look option with the config's `platforms` map.
* **core:** CommandContext loses tokens(), platforms() and mappings(); snapshot().resolved holds all three.
* **core:** 🔥 remove base, dial and Yours: foundation, theme and the Look's theme ([#278](https://github.com/kickinrad/breacan/issues/278))

### Features

* ✨ add the bun workspace, many-package releases and npm publishing ([#157](https://github.com/kickinrad/breacan/issues/157)) ([a0bac0e](https://github.com/kickinrad/breacan/commit/a0bac0e431a1bc1cbe6270734efd59957badaf71))
* ✨ one addon per coding agent: Claude, Codex and AGY ([#319](https://github.com/kickinrad/breacan/issues/319)) ([fb8f062](https://github.com/kickinrad/breacan/commit/fb8f062c40b58718b9fdb8ea8bece70cd202c09a))
* ✨ one Web output, and Material and Apple as design systems that write no files ([#315](https://github.com/kickinrad/breacan/issues/315)) ([cd4eddc](https://github.com/kickinrad/breacan/commit/cd4eddc94d3ec7f8a93352cacc47db0fc9753ac6))
* **apple:** ✨ follow iOS contrast, transparency and motion settings ([#253](https://github.com/kickinrad/breacan/issues/253)) ([83f3ead](https://github.com/kickinrad/breacan/commit/83f3ead3a36e26ff3995d365dfe42765bc739bd3))
* **apple:** ✨ write no files and carry Apple's guidance ([#298](https://github.com/kickinrad/breacan/issues/298)) ([33493cb](https://github.com/kickinrad/breacan/commit/33493cb745501aa0748141d1918b6d38846f076d))
* **core:** ✨ a renderer says what it draws and is told the platform ([#299](https://github.com/kickinrad/breacan/issues/299)) ([275080a](https://github.com/kickinrad/breacan/commit/275080ae41077ecd5ddac6a12ce8df2b2d77d96b))
* **core:** ✨ add [fonts], [derived], [contrast] and kits as bases ([#223](https://github.com/kickinrad/breacan/issues/223)) ([3b3f775](https://github.com/kickinrad/breacan/commit/3b3f775e38c4229dc22261596898130c09109d45))
* **core:** ✨ add breacan review, with each problem as data ([#257](https://github.com/kickinrad/breacan/issues/257)) ([840bca1](https://github.com/kickinrad/breacan/commit/840bca16f2121b5e897a73812b6e43b610e7468b))
* **core:** ✨ add foundation and each value's source to check --json ([#251](https://github.com/kickinrad/breacan/issues/251)) ([c0e6e6e](https://github.com/kickinrad/breacan/commit/c0e6e6e84126cc0f828c8f4060479c6c8adac191))
* **core:** ✨ add the Look, which replaces the Apple dial ([#265](https://github.com/kickinrad/breacan/issues/265)) ([dbeb934](https://github.com/kickinrad/breacan/commit/dbeb934fbdbf4fabb521e0392e8ad9e1e9ba7040))
* **core:** ✨ give renderers an anatomy table and commands check problems ([#233](https://github.com/kickinrad/breacan/issues/233)) ([b310b5b](https://github.com/kickinrad/breacan/commit/b310b5b6254782aa3df08fb52d455611ba442fef))
* **core:** ✨ platforms, design systems and one setting per platform ([#292](https://github.com/kickinrad/breacan/issues/292)) ([ea6a5e8](https://github.com/kickinrad/breacan/commit/ea6a5e8dfac7c6411428162178517679487a89e0))
* **core:** ✨ read design system tables only under system ([#303](https://github.com/kickinrad/breacan/issues/303)) ([2a20eeb](https://github.com/kickinrad/breacan/commit/2a20eeb33345a19eefc103d937c030e4f306af7e))
* **core:** ✨ resolve guidance once, as a chain ([#291](https://github.com/kickinrad/breacan/issues/291)) ([8e1abc3](https://github.com/kickinrad/breacan/commit/8e1abc3898e4d0176cd00b437a1fb3340bd31119))
* **core:** ✨ set a kit's type scale, and let base list several ([#224](https://github.com/kickinrad/breacan/issues/224)) ([88a127e](https://github.com/kickinrad/breacan/commit/88a127e0de1b22997d192cc7b44faf85ad2cb063))
* **core:** ✨ Tartan, Blend, design systems that draw from their bases, and platforms the config switches on ([#313](https://github.com/kickinrad/breacan/issues/313)) ([20d9354](https://github.com/kickinrad/breacan/commit/20d935458e9d4b42b48b352141fb05ff6980adc6))
* **core:** 🔥 remove base, dial and Yours: foundation, theme and the Look's theme ([#278](https://github.com/kickinrad/breacan/issues/278)) ([24698bf](https://github.com/kickinrad/breacan/commit/24698bfd3abc7d9818a930323ff0ec2fabce4739))
* **design-md:** ✨ write DESIGN.md's body from the kit's notes.md ([#260](https://github.com/kickinrad/breacan/issues/260)) ([8231d01](https://github.com/kickinrad/breacan/commit/8231d015030e98a6fe3625b7cbc12991e5d4be80))
* **fonts:** ✨ bundle PT Mono and warn on a face Breacán cannot bundle ([#274](https://github.com/kickinrad/breacan/issues/274)) ([14f47da](https://github.com/kickinrad/breacan/commit/14f47da5dc9936e4414e3b79a5ec6dd62630ef3b))
* **fonts:** ✨ ship the theme's font files as an output ([#263](https://github.com/kickinrad/breacan/issues/263)) ([9bdc9fa](https://github.com/kickinrad/breacan/commit/9bdc9fa4b031ac60ad9b0f020a395e7647ad19cc))
* **kits:** ✨ pass Tokyo Material's contrast in Night and Day ([#279](https://github.com/kickinrad/breacan/issues/279)) ([d92204a](https://github.com/kickinrad/breacan/commit/d92204aeeb4336f95805e1250a051e86df940572))
* **material:** ✨ harmonize status, draw elevation, spring transitions ([#255](https://github.com/kickinrad/breacan/issues/255)) ([ad1695e](https://github.com/kickinrad/breacan/commit/ad1695eaf3a91d3997fb6c339e500e734d75739f))
* **material:** ✨ write Material only where Web follows it ([#296](https://github.com/kickinrad/breacan/issues/296)) ([2de1e82](https://github.com/kickinrad/breacan/commit/2de1e82903d2f88f449249964f01c65e8e4fd561))
* **studio:** ✨ a Preview column per platform, and Review in a panel ([#304](https://github.com/kickinrad/breacan/issues/304)) ([be59058](https://github.com/kickinrad/breacan/commit/be59058191f3eb263a4d2e6cb4d577392a09f5b3))
* **studio:** ✨ add a Tokens browser filtered by kind and source ([#266](https://github.com/kickinrad/breacan/issues/266)) ([71dacb4](https://github.com/kickinrad/breacan/commit/71dacb4b123e1247cd58d61604918ef349676355))
* **studio:** ✨ add Adaptations and Outputs pages with Look editing ([#271](https://github.com/kickinrad/breacan/issues/271)) ([88c1ec6](https://github.com/kickinrad/breacan/commit/88c1ec61dee65020b3a426e7a786373744d8362a))
* **studio:** ✨ add breacan studio, the preview and editor ([#209](https://github.com/kickinrad/breacan/issues/209)) ([308282e](https://github.com/kickinrad/breacan/commit/308282e6925459b3b58c35f3678c47e7ae3dfe71))
* **studio:** ✨ add Review and the Project place ([#267](https://github.com/kickinrad/breacan/issues/267)) ([4e8c51a](https://github.com/kickinrad/breacan/commit/4e8c51ab415dca23c61c2a044f0a9067a031a72f))
* **studio:** ✨ add the inspector and the Palette page ([#239](https://github.com/kickinrad/breacan/issues/239)) ([c64558c](https://github.com/kickinrad/breacan/commit/c64558cfe8160315e97836904206c3abffe3bbde))
* **studio:** ✨ add the Library panel and compare bar ([#268](https://github.com/kickinrad/breacan/issues/268)) ([329b5b2](https://github.com/kickinrad/breacan/commit/329b5b2ba771dfd0b2be5d6e20c2a59123023093))
* **studio:** ✨ add the studio shell: header, navigator, compare row ([#235](https://github.com/kickinrad/breacan/issues/235)) ([af01325](https://github.com/kickinrad/breacan/commit/af01325c17ba6ed2d7307ef7b3fca90354a5b78c))
* **studio:** ✨ build the Theme page ([#241](https://github.com/kickinrad/breacan/issues/241)) ([728819e](https://github.com/kickinrad/breacan/commit/728819efbc975242dc3db79bd779d8e7bd3a08ae))
* **studio:** ✨ draw the frames in their real fonts, tracking and icons ([#252](https://github.com/kickinrad/breacan/issues/252)) ([0bd16c1](https://github.com/kickinrad/breacan/commit/0bd16c1d1fac4fb32727741d849886ed8ec325d3))
* **studio:** ✨ Files shows only what was written, folds fonts, and names the Tokens page ([#318](https://github.com/kickinrad/breacan/issues/318)) ([a5256c7](https://github.com/kickinrad/breacan/commit/a5256c7a4be65961432a07f864fb9b2917c35b69))
* **studio:** ✨ open on a Theme specimen inside six places ([#258](https://github.com/kickinrad/breacan/issues/258)) ([54b4b4f](https://github.com/kickinrad/breacan/commit/54b4b4f66640b43ff1905bccbcd54f1569c3113d))
* **studio:** ✨ show addon panels, and add design-md's and mealie's ([#237](https://github.com/kickinrad/breacan/issues/237)) ([c190940](https://github.com/kickinrad/breacan/commit/c190940dd79d9a4063c80b0999c96b7929e07269))
* **studio:** ✨ show each frame's own value and its base's source ([#240](https://github.com/kickinrad/breacan/issues/240)) ([a1f225c](https://github.com/kickinrad/breacan/commit/a1f225c7266a8210f7035373a2d11d135f15527c))
* **studio:** ✨ show the base, the theme and the platforms as layers ([#248](https://github.com/kickinrad/breacan/issues/248)) ([5bb5535](https://github.com/kickinrad/breacan/commit/5bb553533b5faec1db4e34b66b78637cb59e9333))
* **studio:** ✨ three places: Theme with All values, Preview and Files ([#297](https://github.com/kickinrad/breacan/issues/297)) ([871e8e6](https://github.com/kickinrad/breacan/commit/871e8e607c0628fa206be63d22835c0352cc1fbb))


### Bug Fixes

* add Cascadia Code, end stuck builds, keep kit foundation ([#282](https://github.com/kickinrad/breacan/issues/282)) ([75370b8](https://github.com/kickinrad/breacan/commit/75370b8b1f3c7a1042056ad0e485b876a0e487a1))
* **studio:** 🐛 keep studio tests passing on a busy machine ([#276](https://github.com/kickinrad/breacan/issues/276)) ([cf14be9](https://github.com/kickinrad/breacan/commit/cf14be9a302eb7f106eab4c77d4b47fad30dfc4f))
* **studio:** 🐛 read values and sources from one theme.toml ([#269](https://github.com/kickinrad/breacan/issues/269)) ([568cfab](https://github.com/kickinrad/breacan/commit/568cfab5584dcd57053c20cc5a10f5f956033329))
* **studio:** 🐛 rebuild the tabs when the window crosses the breakpoint ([#246](https://github.com/kickinrad/breacan/issues/246)) ([11ecebb](https://github.com/kickinrad/breacan/commit/11ecebb7f03271a6ae116ef611fc4750b7f0280b))
* **test:** 🐛 give the browser tests their own time limits ([#226](https://github.com/kickinrad/breacan/issues/226)) ([85c9453](https://github.com/kickinrad/breacan/commit/85c9453af20ca464750089f212aa2215cc71bcb3))


### Code Refactoring

* **core:** ♻️ give studio one snapshot() of the kit per refresh ([#290](https://github.com/kickinrad/breacan/issues/290)) ([bb26c69](https://github.com/kickinrad/breacan/commit/bb26c695dab15690200e4ed8eb25d4d49c59da37))
