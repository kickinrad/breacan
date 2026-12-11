# Changelog

## 0.1.0 (2026-12-09)


### ⚠ BREAKING CHANGES

* a project that used the built-in css output must list breacan/web in addons. Options under breacan for it now fail.
* **core:** addon contract 2 replaces a base's `platform`, an output's `platform` and `looks`, and every addon's Look option with the config's `platforms` map.

### Features

* ✨ add the bun workspace, many-package releases and npm publishing ([#157](https://github.com/kickinrad/breacan/issues/157)) ([a0bac0e](https://github.com/kickinrad/breacan/commit/a0bac0e431a1bc1cbe6270734efd59957badaf71))
* ✨ one Web output, and Material and Apple as design systems that write no files ([#315](https://github.com/kickinrad/breacan/issues/315)) ([cd4eddc](https://github.com/kickinrad/breacan/commit/cd4eddc94d3ec7f8a93352cacc47db0fc9753ac6))
* ✨ port tailwind and react-native to the addon contract ([#189](https://github.com/kickinrad/breacan/issues/189)) ([1263296](https://github.com/kickinrad/breacan/commit/1263296734462611375b4bcd35c7704fd26528cb))
* **core:** ✨ platforms, design systems and one setting per platform ([#292](https://github.com/kickinrad/breacan/issues/292)) ([ea6a5e8](https://github.com/kickinrad/breacan/commit/ea6a5e8dfac7c6411428162178517679487a89e0))
* **studio:** ✨ add Adaptations and Outputs pages with Look editing ([#271](https://github.com/kickinrad/breacan/issues/271)) ([88c1ec6](https://github.com/kickinrad/breacan/commit/88c1ec61dee65020b3a426e7a786373744d8362a))
