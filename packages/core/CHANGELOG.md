# Changelog

## 0.1.0 (2026-12-09)


### ⚠ BREAKING CHANGES

* a config that lists @breacan/agent-plugin fails; replace it with @breacan/claude, @breacan/codex and @breacan/agy.
* a project that used the built-in css output must list breacan/web in addons. Options under breacan for it now fail.
* **core:** the built-in base is named `tartan`. A theme.toml with `foundation = "breacan"` or `"neutral"` fails until it says `foundation = "tartan"` or drops the line, an addon base with `base: "neutral"` must say `base: "tartan"`, and DTCG set names read `tartan.light` and `tartan.dark` where they read `neutral.light`.
* **studio:** ✨ a Preview column per platform, and Review in a panel ([#304](https://github.com/kickinrad/breacan/issues/304))
* **core:** rename each platform table in theme.toml, and in each mode, to system, such as platform.material.roles to system.material.roles.
* **agent-plugin:** `@breacan/claude-design` is gone. List `@breacan/agent-plugin` instead. Claude Design's files move from `ports/claude-design/` to the `claude-design/` folder under the output's `path`.
* **core:** the web output no longer writes ports/web/index.html.
* **material:** ports/material/index.html is no longer written, and ports/md-sys and ports/material are written only where Web follows Material.
* **core:** addon contract 2 replaces a base's `platform`, an output's `platform` and `looks`, and every addon's Look option with the config's `platforms` map.
* **core:** CommandContext loses tokens(), platforms() and mappings(); snapshot().resolved holds all three.
* **core:** 🔥 remove base, dial and Yours: foundation, theme and the Look's theme ([#278](https://github.com/kickinrad/breacan/issues/278))

### Features

* ✨ add the addon index and list it from a bare breacan add ([#203](https://github.com/kickinrad/breacan/issues/203)) ([725fb81](https://github.com/kickinrad/breacan/commit/725fb81824c7c8098f12ba01b0a2466b5ec6bb30))
* ✨ add the bun workspace, many-package releases and npm publishing ([#157](https://github.com/kickinrad/breacan/issues/157)) ([a0bac0e](https://github.com/kickinrad/breacan/commit/a0bac0e431a1bc1cbe6270734efd59957badaf71))
* ✨ add the input part, @breacan/image and @breacan/website ([#180](https://github.com/kickinrad/breacan/issues/180)) ([079eff6](https://github.com/kickinrad/breacan/commit/079eff61377c1239a8ab8fbb8b793d0848cd2fae))
* ✨ one addon per coding agent: Claude, Codex and AGY ([#319](https://github.com/kickinrad/breacan/issues/319)) ([fb8f062](https://github.com/kickinrad/breacan/commit/fb8f062c40b58718b9fdb8ea8bece70cd202c09a))
* ✨ one Web output, and Material and Apple as design systems that write no files ([#315](https://github.com/kickinrad/breacan/issues/315)) ([cd4eddc](https://github.com/kickinrad/breacan/commit/cd4eddc94d3ec7f8a93352cacc47db0fc9753ac6))
* ✨ port tailwind and react-native to the addon contract ([#189](https://github.com/kickinrad/breacan/issues/189)) ([1263296](https://github.com/kickinrad/breacan/commit/1263296734462611375b4bcd35c7704fd26528cb))
* **agent-plugin:** ✨ make the coding agents one output ([#300](https://github.com/kickinrad/breacan/issues/300)) ([8aa7e57](https://github.com/kickinrad/breacan/commit/8aa7e5789f5d8f11e3632cb1215fe8ab5390752a))
* **apple:** ✨ add the apple base, iOS renderer and dial ([#210](https://github.com/kickinrad/breacan/issues/210)) ([7ff8363](https://github.com/kickinrad/breacan/commit/7ff8363d0e739520ab17499f7eeba84f526949c8))
* **core:** ✨ a renderer says what it draws and is told the platform ([#299](https://github.com/kickinrad/breacan/issues/299)) ([275080a](https://github.com/kickinrad/breacan/commit/275080ae41077ecd5ddac6a12ce8df2b2d77d96b))
* **core:** ✨ add [fonts], [derived], [contrast] and kits as bases ([#223](https://github.com/kickinrad/breacan/issues/223)) ([3b3f775](https://github.com/kickinrad/breacan/commit/3b3f775e38c4229dc22261596898130c09109d45))
* **core:** ✨ add a generic lint that addons can extend ([#181](https://github.com/kickinrad/breacan/issues/181)) ([0584e21](https://github.com/kickinrad/breacan/commit/0584e2195398cb1e62a228513e32b21e2bb1d90b))
* **core:** ✨ add addon checks, actions and one approve object ([#261](https://github.com/kickinrad/breacan/issues/261)) ([e9e999a](https://github.com/kickinrad/breacan/commit/e9e999aa80e3022cc9b9d60ee8835fa32d99f5a1))
* **core:** ✨ add breacan review, with each problem as data ([#257](https://github.com/kickinrad/breacan/issues/257)) ([840bca1](https://github.com/kickinrad/breacan/commit/840bca16f2121b5e897a73812b6e43b610e7468b))
* **core:** ✨ add foundation and each value's source to check --json ([#251](https://github.com/kickinrad/breacan/issues/251)) ([c0e6e6e](https://github.com/kickinrad/breacan/commit/c0e6e6e84126cc0f828c8f4060479c6c8adac191))
* **core:** ✨ add init, add and per-command help ([#190](https://github.com/kickinrad/breacan/issues/190)) ([c9ca981](https://github.com/kickinrad/breacan/commit/c9ca9818ec16c82828940e7258a8bf3fef1f3a16))
* **core:** ✨ add lint --rules for data rules files ([#205](https://github.com/kickinrad/breacan/issues/205)) ([16a6bcd](https://github.com/kickinrad/breacan/commit/16a6bcdc0d9e3935180a6f5fbefbfe3a3d3d5a36))
* **core:** ✨ add platform sets, [tokens], provenance and renderers ([#221](https://github.com/kickinrad/breacan/issues/221)) ([45c82fc](https://github.com/kickinrad/breacan/commit/45c82fcf62d0aea8cba0facfc09015e2e6e1b5bf))
* **core:** ✨ add the component spec and the web renderer ([#191](https://github.com/kickinrad/breacan/issues/191)) ([c870191](https://github.com/kickinrad/breacan/commit/c870191cf928df9e98c6e1a9cac0089cd753ab79))
* **core:** ✨ add the core roles, platform roles and the material base ([#182](https://github.com/kickinrad/breacan/issues/182)) ([a414fb0](https://github.com/kickinrad/breacan/commit/a414fb0395b1ecf0ae36e59eaeb7ea235fb9fcc0))
* **core:** ✨ add the Look, which replaces the Apple dial ([#265](https://github.com/kickinrad/breacan/issues/265)) ([dbeb934](https://github.com/kickinrad/breacan/commit/dbeb934fbdbf4fabb521e0392e8ad9e1e9ba7040))
* **core:** ✨ build a theme's modes as one modifier, add paths.version ([#199](https://github.com/kickinrad/breacan/issues/199)) ([bda188e](https://github.com/kickinrad/breacan/commit/bda188ea37cf3dca3e970a696e58e4696bf64706))
* **core:** ✨ build theme.toml to CSS and a receipt through addons ([#176](https://github.com/kickinrad/breacan/issues/176)) ([4b7586c](https://github.com/kickinrad/breacan/commit/4b7586c8d64a0b9e569a55fee4d3e2a2300f90c2))
* **core:** ✨ give init --from and --foundation ([#264](https://github.com/kickinrad/breacan/issues/264)) ([052795f](https://github.com/kickinrad/breacan/commit/052795f9a7c50c82934acaa4ad9ec0d7f7cfcdae))
* **core:** ✨ give renderers an anatomy table and commands check problems ([#233](https://github.com/kickinrad/breacan/issues/233)) ([b310b5b](https://github.com/kickinrad/breacan/commit/b310b5b6254782aa3df08fb52d455611ba442fef))
* **core:** ✨ let a command read platforms, mappings and outputs ([#238](https://github.com/kickinrad/breacan/issues/238)) ([15414b9](https://github.com/kickinrad/breacan/commit/15414b9a672efd8ced9c50d0a399572124122c74))
* **core:** ✨ let an output carry a panel studio can show ([#234](https://github.com/kickinrad/breacan/issues/234)) ([e86e3c0](https://github.com/kickinrad/breacan/commit/e86e3c08f19ca0215622f014df54b0361e8df1d0))
* **core:** ✨ platforms, design systems and one setting per platform ([#292](https://github.com/kickinrad/breacan/issues/292)) ([ea6a5e8](https://github.com/kickinrad/breacan/commit/ea6a5e8dfac7c6411428162178517679487a89e0))
* **core:** ✨ read design system tables only under system ([#303](https://github.com/kickinrad/breacan/issues/303)) ([2a20eeb](https://github.com/kickinrad/breacan/commit/2a20eeb33345a19eefc103d937c030e4f306af7e))
* **core:** ✨ reject unknown options, add ctx.output, scheme and dtcg ([#178](https://github.com/kickinrad/breacan/issues/178)) ([bf56988](https://github.com/kickinrad/breacan/commit/bf5698842dbce25e469976f3cbf1d1b5e50147f4))
* **core:** ✨ resolve guidance once, as a chain ([#291](https://github.com/kickinrad/breacan/issues/291)) ([8e1abc3](https://github.com/kickinrad/breacan/commit/8e1abc3898e4d0176cd00b437a1fb3340bd31119))
* **core:** ✨ set a kit's type scale, and let base list several ([#224](https://github.com/kickinrad/breacan/issues/224)) ([88a127e](https://github.com/kickinrad/breacan/commit/88a127e0de1b22997d192cc7b44faf85ad2cb063))
* **core:** ✨ Tartan, Blend, design systems that draw from their bases, and platforms the config switches on ([#313](https://github.com/kickinrad/breacan/issues/313)) ([20d9354](https://github.com/kickinrad/breacan/commit/20d935458e9d4b42b48b352141fb05ff6980adc6))
* **core:** 🔥 remove base, dial and Yours: foundation, theme and the Look's theme ([#278](https://github.com/kickinrad/breacan/issues/278)) ([24698bf](https://github.com/kickinrad/breacan/commit/24698bfd3abc7d9818a930323ff0ec2fabce4739))
* **design-md:** ✨ write DESIGN.md's body from the kit's notes.md ([#260](https://github.com/kickinrad/breacan/issues/260)) ([8231d01](https://github.com/kickinrad/breacan/commit/8231d015030e98a6fe3625b7cbc12991e5d4be80))
* **fonts:** ✨ bundle PT Mono and warn on a face Breacán cannot bundle ([#274](https://github.com/kickinrad/breacan/issues/274)) ([14f47da](https://github.com/kickinrad/breacan/commit/14f47da5dc9936e4414e3b79a5ec6dd62630ef3b))
* **fonts:** ✨ ship the theme's font files as an output ([#263](https://github.com/kickinrad/breacan/issues/263)) ([9bdc9fa](https://github.com/kickinrad/breacan/commit/9bdc9fa4b031ac60ad9b0f020a395e7647ad19cc))
* **material:** ✨ add md.sys output, renderer and component tokens ([#211](https://github.com/kickinrad/breacan/issues/211)) ([80e5dca](https://github.com/kickinrad/breacan/commit/80e5dca821cb6587b04c897b9f177375d0a7f5d0))
* **material:** ✨ harmonize status, draw elevation, spring transitions ([#255](https://github.com/kickinrad/breacan/issues/255)) ([ad1695e](https://github.com/kickinrad/breacan/commit/ad1695eaf3a91d3997fb6c339e500e734d75739f))
* **material:** ✨ write Material only where Web follows it ([#296](https://github.com/kickinrad/breacan/issues/296)) ([2de1e82](https://github.com/kickinrad/breacan/commit/2de1e82903d2f88f449249964f01c65e8e4fd561))
* **studio:** ✨ a Preview column per platform, and Review in a panel ([#304](https://github.com/kickinrad/breacan/issues/304)) ([be59058](https://github.com/kickinrad/breacan/commit/be59058191f3eb263a4d2e6cb4d577392a09f5b3))
* **studio:** ✨ add Adaptations and Outputs pages with Look editing ([#271](https://github.com/kickinrad/breacan/issues/271)) ([88c1ec6](https://github.com/kickinrad/breacan/commit/88c1ec61dee65020b3a426e7a786373744d8362a))
* **studio:** ✨ add breacan studio, the preview and editor ([#209](https://github.com/kickinrad/breacan/issues/209)) ([308282e](https://github.com/kickinrad/breacan/commit/308282e6925459b3b58c35f3678c47e7ae3dfe71))
* **studio:** ✨ add Review and the Project place ([#267](https://github.com/kickinrad/breacan/issues/267)) ([4e8c51a](https://github.com/kickinrad/breacan/commit/4e8c51ab415dca23c61c2a044f0a9067a031a72f))
* **studio:** ✨ build the Theme page ([#241](https://github.com/kickinrad/breacan/issues/241)) ([728819e](https://github.com/kickinrad/breacan/commit/728819efbc975242dc3db79bd779d8e7bd3a08ae))
* **studio:** ✨ draw the frames in their real fonts, tracking and icons ([#252](https://github.com/kickinrad/breacan/issues/252)) ([0bd16c1](https://github.com/kickinrad/breacan/commit/0bd16c1d1fac4fb32727741d849886ed8ec325d3))
* **studio:** ✨ open on a Theme specimen inside six places ([#258](https://github.com/kickinrad/breacan/issues/258)) ([54b4b4f](https://github.com/kickinrad/breacan/commit/54b4b4f66640b43ff1905bccbcd54f1569c3113d))


### Bug Fixes

* add Cascadia Code, end stuck builds, keep kit foundation ([#282](https://github.com/kickinrad/breacan/issues/282)) ([75370b8](https://github.com/kickinrad/breacan/commit/75370b8b1f3c7a1042056ad0e485b876a0e487a1))


### Code Refactoring

* **core:** ♻️ give studio one snapshot() of the kit per refresh ([#290](https://github.com/kickinrad/breacan/issues/290)) ([bb26c69](https://github.com/kickinrad/breacan/commit/bb26c695dab15690200e4ed8eb25d4d49c59da37))
