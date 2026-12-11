# Changelog

## 0.1.0 (2026-12-09)


### ⚠ BREAKING CHANGES

* a config that lists @breacan/agent-plugin fails; replace it with @breacan/claude, @breacan/codex and @breacan/agy.
* a project that used the built-in css output must list breacan/web in addons. Options under breacan for it now fail.
* **agent-plugin:** `@breacan/claude-design` is gone. List `@breacan/agent-plugin` instead. Claude Design's files move from `ports/claude-design/` to the `claude-design/` folder under the output's `path`.

### Features

* ✨ add the bun workspace, many-package releases and npm publishing ([#157](https://github.com/kickinrad/breacan/issues/157)) ([a0bac0e](https://github.com/kickinrad/breacan/commit/a0bac0e431a1bc1cbe6270734efd59957badaf71))
* ✨ one addon per coding agent: Claude, Codex and AGY ([#319](https://github.com/kickinrad/breacan/issues/319)) ([fb8f062](https://github.com/kickinrad/breacan/commit/fb8f062c40b58718b9fdb8ea8bece70cd202c09a))
* ✨ one Web output, and Material and Apple as design systems that write no files ([#315](https://github.com/kickinrad/breacan/issues/315)) ([cd4eddc](https://github.com/kickinrad/breacan/commit/cd4eddc94d3ec7f8a93352cacc47db0fc9753ac6))
* ✨ port design-md, claude-design and agent-plugin addons ([#204](https://github.com/kickinrad/breacan/issues/204)) ([ec44dbd](https://github.com/kickinrad/breacan/commit/ec44dbded4f9d39e2e216de9a8dab103fcc42715))
* **agent-plugin:** ✨ make the coding agents one output ([#300](https://github.com/kickinrad/breacan/issues/300)) ([8aa7e57](https://github.com/kickinrad/breacan/commit/8aa7e5789f5d8f11e3632cb1215fe8ab5390752a))
* **studio:** ✨ add Adaptations and Outputs pages with Look editing ([#271](https://github.com/kickinrad/breacan/issues/271)) ([88c1ec6](https://github.com/kickinrad/breacan/commit/88c1ec61dee65020b3a426e7a786373744d8362a))
