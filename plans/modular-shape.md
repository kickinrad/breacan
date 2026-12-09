---
title: "Breacán modular shape, Tartan and one Web output"
slug: modular-shape
type: plan
status: done
priority: high
project: breacan
run: here
appetite: project
assignee: claude
created: 2026-12-08
author: agy
tags: [breacan, studio, web, material, apple, agents, tartan]
---

# Breacán modular shape, Tartan and one Web output

> [!abstract] TL;DR
> Design systems stop being outputs. One Web output writes every web file, so a Material kit shows one Web card and ships the one `components.css` that studio draws. The built-in design system is named Tartan. The owner settled the ten decisions below with AGY on 2026-12-08; this session orchestrates the five pull requests.

## Context

Tokyo Material shows five cards under Your apps and writes two files named `components.css`. Apps get the plain one while studio draws Material's (Issue #306). The cause is that Material and Apple, which are design systems, register outputs of their own, and that the core holds a forced CSS output beside a separate web output. The plan below is the AGY session's, unchanged, and replaces the withdrawn plan for one merged Web card.

## Coordinator's notes for the owner

Three of the ten decisions reverse choices made in the last plan. They stand as the owner settled them; they are named here so the approval is informed.

- **Decision 1** names the built-in system Tartan. On 2026-12-07 it was named Default.
- **Decision 6** lets the config switch a platform on with no output on it. On 2026-12-07 the rule was that a platform appears only when an output runs on it.
- **Decision 7** splits `@breacan/agent-plugin` into three addons. On 2026-12-07 `@breacan/claude-design` was merged into that one addon.

Two guards against repeating the last plan's miss:

- Every Acceptance check on Files runs on the real Tokyo Material and Boombox configs, and the coordinator opens studio on both and looks before ticking.
- The Material stylesheet is first proved to stand alone in a page that links only the shipped files, before PR 2 merges.

## Run

Lane: here. This session orchestrates.

- **Workers:** each task runs as a child through `dispatch run <route> --parent`, in its own worktree. Each brief states the red lines.
- **Review:** each pull request gets `delivery:reviewer`, held to this plan's Acceptance and to regressions against main. PR 1 and PR 2 change the addon contract, so each also gets a read from another model family. The AGY session "agy files cards" reads each diff for fit to the decisions.
- **Merging:** merge only when CI is green.
- **After PR 5:** merge the held Tokyo Material 0.8.0 release (kickinrad/tokyo-mono#135, rebuilt on the new shape) and publish the Claude Design System. Boombox's kit moves as a pull request for the owner, with a note to Dex.
- **Also:** finish the approved leftover, removing the two deleted Breacán plugins from the dotfiles, with the retired entry in the Codex config template.

Out of this plan: the Home Assistant and TV apps, a Compose output, and the wider aim of one shared design. Those get their own plan once the TV trial reports.

---


## The plan as settled with AGY

## Outcome

Breacán separates **Platforms** (`web`, `ios`, `android`), **Design systems** (**Tartan**, **Material 3**, **Apple HIG**), and **Outputs** (file-writing addons, one card on Studio's Files page each). Tokyo Material drops from five conflicting cards in Your apps to one **Web** card with one `components.css` that matches Studio and Claude Design, zero empty preview cards, and all three platforms (Web, iOS, Android) previewed in Studio.

## Settled Decisions

1. **Built-in design system name & Blend:** **Tartan** replaces `"Default"`, `"neutral"`, and `"breacan"` as a foundation name (`foundation = "tartan"` when omitted). Platform `"setting"` (and `breacan look`) is renamed to **Blend** (`blend` in `platforms`, `breacan blend` CLI, Studio Preview controls). Studio shows **Tartan**, **Material 3**, **Apple HIG**, and later **Fluent 2**; **Foundation** and **Base** stay clearly defined in the glossary, and `language` is retired from user-facing docs.
2. **Design systems are not outputs:** `@breacan/material` and `@breacan/apple` carry values, guidance, system checks (Apple HIG's increased-contrast check moves onto its base), Studio renderers, and optional platform layers. They write zero files, take zero path options, and never appear on Files.
3. **No preview outputs:** Remove `"Web preview"` and `"Apple preview"`. Core holds Tartan's fallback Studio renderer.
4. **One default `Web` output:** Merge built-in `css`, `breacan/web`, `md-sys`, and `material` web outputs into one `Web` output wired by `breacan init` (not forced by core, removing `breacan: { css: false }`). One option block (`path`, `stylesheet`, `fonts`, `components`) writes `<stylesheet>`, `fonts/`, `components.css` (unless `components: false`), plus `md-sys.css` and Material's component layer when `web` follows Material 3.
5. **DTCG `md-sys` tokens:** When `web` follows Material 3, **DTCG tokens** includes `md-sys.tokens.json` (and mode diffs) under Tools.
6. **Orthogonal platforms:** Any platform can follow any design system at any **blend**. A platform turns on via an installed output targeting it **or** via `platforms` in `breacan.config.ts`. Platform toggling stays in `breacan.config.ts`, not Studio UI.
7. **Per-agent addons:** Replace monolithic `@breacan/agent-plugin` with separate addons under Agents: `@breacan/claude` (plugin + Claude Design reading `Web`'s built `components.css`), `@breacan/codex`, and `@breacan/agy`.
8. **Project addons without dummy outputs:** `own: true` project addons can register screens, panels, checks, lint rules, and actions without wrapping them in a fake `write: () => []` output.
9. **Studio Files & Navigation UX:** Keep **Theme**, **Preview**, **Files**, and conditional **Project**; rename `"All values"` to `"Tokens"` under Theme. On the **Web** card, list top-level CSS files first and fold `fonts/` behind one `"N font files"` disclosure.
10. **Strict migration posture:** Removed options and old names (`css: false`, `sysPath`, `webPath`, `foundation = "breacan"`, `@breacan/agent-plugin`) fail loudly with the exact replacement line to write.

## Non-Goals (Parked Follow-Up Tracks)

- Visual refresh of **Tartan** (Radix Themes / shadcn-inspired polish in plain CSS).
- First-class custom components beyond the 15 built-ins in `components.json`.
- New marketplace outputs (`shadcn`, `SwiftUI`, `Compose`, `WinUI`, `Fluent 2`).

## Approach & Highest Test Seam

- **Reuse:** Existing DTCG 2025.10 resolver, `platforms` map (`docs/settings.md`), `drawerOf` renderer resolution, `stylesheet()` CSS serializer (`packages/core/src/css.ts`), `removed` option validation, and the `tests/kits.test.ts` golden harness.
- **Highest test seam:** End-to-end `breacan build`, `breacan check`, `breacan init`, and `breacan add` CLI runs on real fixture repos (Tokyo Material, Tokyo Mono, Boombox, fresh init) plus Playwright checks against live `@breacan/studio` views (`/api/files`, `#view=files`, `#view=component`, `#view=values`).

## Acceptance (Red at Starting Commit)

1. On Tokyo Material, Studio `#view=files` shows **1 card** under Your apps (**Web**: `tokyo-material.css`, `md-sys.css`, `components.css` listed first, `fonts/` folded into one `"N font files"` disclosure), **1 card** under Tools (**DTCG tokens**, including `md-sys.tokens.json`), and separate **DESIGN.md** / **Claude** / **Codex** / **AGY** cards under Agents; zero empty cards and only one `components.css` written.
2. On Tokyo Material, Studio `#view=component&name=button` shows **Web** (Material 3), **iOS** (Apple HIG), and **Android** (Material 3) columns, and `Web`'s shipped `components.css` matches Studio's Web column and Claude Design's bundle.
3. On a Boombox fixture (`Web`, `React Native`, `Material 3`, `Apple HIG`, `Studio`) and after `breacan add react-native --yes`, Your apps shows **2 cards** (**Web** and **React Native** with `tokens.ios.ts` [iOS] and `tokens.android.ts` [Android]) and zero Material/Apple cards.
4. On a Tokyo Mono fixture (no `Web` addon), `breacan.config.ts` needs no `css: false`, Your apps is empty, and `breacan check` passes.
5. On a fresh `breacan init --yes`, Studio header reads `Foundation: Tartan`, Theme subpage reads `Tokens`, and Your apps shows **1 card** (**Web**).
6. Old options (`breacan: { css: false }`, `fontsFrom`, `sysPath`, `webPath`, `foundation = "breacan"`, `@breacan/agent-plugin`) each fail loudly with an explicit upgrade message, and each failure path has a unit test.
7. `mise run test`, `mise run typecheck`, `mise run reuse`, `mise run links`, `mise run license`, and `mise run pack-smoke` all pass.

---

## PR 1: Core Contract — Tartan, Design Systems, Explicit Platforms, and Cruft Cleanup

*Core-only PR so subsequent addon PRs never conflict on `packages/core`.*

- [x] **T1.1 — Rename built-in design system to Tartan and retire `language` synonym**
  - `Route:` `implementation-hard`
  - `Blocked by:` none
  - `Files (shared):` `packages/core/src/theme.ts`, `packages/core/src/guidance.ts`, `packages/core/src/init.ts`, `packages/core/src/neutral.ts`
  - Rename built-in base/foundation to `tartan` (default when `foundation` is omitted); fail loudly on `foundation = "breacan"` pointing to `"tartan"`. Update display names to `Tartan`, `Material 3`, `Apple HIG`, `Fluent 2` and retire `language` in public docs/glossary (`docs/glossary.md`, `docs/theme.md`, `docs/platforms.md`).
  - `Demo:` `bun test` in `packages/core` passes, including tests asserting omitted `foundation` resolves to `tartan` and `foundation = "breacan"` fails with an upgrade hint.

- [x] **T1.2 — Separate design-system renderers/layers from outputs, move fallback renderer to core, and lift dummy-output requirement for project addons**
  - `Route:` `implementation-hard`
  - `Blocked by:` T1.1
  - `Files (shared):` `packages/core/src/addon.ts`, `packages/core/src/project.ts`, `packages/core/src/platforms.ts`, `packages/core/src/build.ts`, `packages/core/src/web.ts`
  - Allow `BasePart` (`system: true`) to carry `render`, `draws`, and optional system layer/file hooks (`webLayer`, `webFiles`, `dtcgFiles`). Move Tartan's fallback Studio renderer into core so `drawerOf()` works without a `web` output. Allow `own: true` addons to declare `screens`, `panels`, `checks`, `rules`, and `actions` without a dummy `write: () => []` output.
  - `Demo:` Unit tests prove a system base draws a platform in `render()` with zero outputs, and an `own: true` addon registers a screen and check with zero outputs and zero entries in `outputs()`.

- [x] **T1.3 — Explicit platform opt-in in `platforms` and prune dead `snippet`/`fontsFrom` contract**
  - `Route:` `implementation`
  - `Blocked by:` T1.2
  - `Files (shared):` `packages/core/src/platforms.ts`, `packages/core/src/addon.ts`, `packages/core/src/project.ts`, `packages/core/src/build.ts`, `packages/core/src/css.ts`
  - Allow `platforms` in `breacan.config.ts` to enable any known platform (`web`, `ios`, `android`) even without an output targeting it; still fail on unknown platform names. Remove `OutputPart.snippet` and `fontsFrom` (fail loudly via `removed`). Export any helper needed from `packages/core/src/css.ts` so Material and Apple can reuse `stylesheet()`. Update `docs/addons.md` and `docs/settings.md`.
  - `Demo:` Unit tests prove `platforms: { ios: "theme", android: "theme" }` activates iOS and Android on a Web-only project, unknown platform names still fail, and `fontsFrom` fails loudly with an upgrade message.

- [x] **T1.4 — Rename a platform's "setting" to Blend**
  - `Route:` `implementation-hard`
  - `Blocked by:` T1.3
  - `Files (shared):` `packages/core/src/look.ts`, `packages/core/src/platforms.ts`, `packages/core/src/builtins.ts`, `packages/core/bin/breacan.mjs`, `docs/settings.md`
  - Rename platform `setting` / `breacan look` to `blend` / `breacan blend`, in the config, the CLI, the docs and Studio's Preview. The old `setting` key and the `look` command fail loudly with upgrade hints.
  - `Demo:` `platforms: { ios: { follows: "apple", blend: "tinted" } }` and `breacan blend` work, while old `setting` and `look` fail loudly.

**PR 1 Verification:**
- Unit: `mise run test && mise run typecheck && mise run reuse && mise run links`.
- Live: `mise run pack-smoke` succeeds in an empty folder.

---

## PR 2: Unified `Web` Output, Pure Design Systems (`@breacan/material`, `@breacan/apple`), and DTCG `md-sys`

- [x] **T2.1 — Unified `Web` output (`breacan/web`) replacing built-in `css` + old `web`**
  - `Route:` `implementation-hard`
  - `Blocked by:` T1.3
  - `Files (shared):` `packages/core/src/builtins.ts`, `packages/core/src/web.ts`, `packages/core/src/init.ts`, `packages/core/src/dtcg.ts`
  - Remove forced built-in `css` output from `builtins.ts` (fail loudly on `breacan: { css: false }` telling users to omit `breacan/web`). Upgrade `breacan/web` to the single **Web** output (`title: "Web"`, `group: "apps"`, `platforms: ["web"]`) with options `{ path, stylesheet, fonts, components }`, wired by `breacan init`. Write `<stylesheet>`, `fonts/`, `components.css` (Tartan or active `web` system layer, skipped when `components: false`), and active system web files (`md-sys.css`).
  - `Demo:` `breacan init --yes` in a temp folder writes `tokens.css`, `components.css`, `DTCG tokens`, and `DESIGN.md`; a config without `breacan/web` builds cleanly with zero CSS files and no `css: false`.

- [x] **T2.2 — Convert `@breacan/apple` and `@breacan/material` to pure design systems and fold `md-sys.tokens.json` into `dtcg`**
  - `Route:` `implementation-hard`
  - `Blocked by:` T2.1
  - `Files (shared):` `packages/apple/src/*`, `packages/material/src/*`, `packages/core/src/dtcg.ts`, `packages/core/src/addon-index.json`, `tests/golden.ts`, `tests/kits.test.ts`
  - `@breacan/apple`: delete `"Apple preview"` output; move `render`, `draws: ["ios"]`, and increased-contrast check onto `apple` base; reuse core `stylesheet()`.
  - `@breacan/material`: delete `"Material tokens"` and `"Material web"` outputs; move `render`, `draws: ["web", "ios", "android"]`, Material's `components.css` layer, `md-sys.css`, and `md-sys.tokens.json` onto `materialBase`; fail loudly on removed `sysPath`/`webPath`; reuse core `stylesheet()`.
  - `dtcg`: include `md-sys.tokens.json` (and mode diffs) when `web` follows Material 3.
  - Refresh goldens (`bun scripts/golden.mjs`) with explicit reasons in `tests/golden.ts` (`MOVES`) and update `packages/material/README.md`, `docs/platforms.md`, `docs/components.md`.
  - `Demo:` Building a Material-founded fixture with `Web`, `DTCG`, `Material`, and `Apple` writes one `components.css` (Material-styled), `md-sys.css` in `Web`, `md-sys.tokens.json` in `DTCG`, zero Apple files, and fails if Apple increased-contrast breaks.

**PR 2 Verification:**
- Unit: `mise run test && bun test tests/kits.test.ts && mise run typecheck && mise run reuse && mise run links`.
- Live: Run `breacan build && breacan check` on a Material + Apple + React Native fixture; verify `outputs()` returns only `web`, `react-native`, `dtcg`, `design-md` with zero `components.css` collision.

---

## PR 3: Studio UI/UX Cleanup and Dead Official-Addon Panel Removal

- [x] **T3.1 — Studio Files card ordering, font folding, and non-empty output filter**
  - `Route:` `implementation`
  - `Blocked by:` T2.2
  - `Files (shared):` `packages/studio/src/views/files/server.ts`, `packages/studio/src/views/files/client.js`, `packages/studio/src/views/files/style.css`
  - Show only file-writing outputs on Files. Sort top-level files (`tokens.css`, `md-sys.css`, `components.css`) before nested assets, and collapse `fonts/` files behind a single `"N font files"` disclosure.
  - `Demo:` Playwright test on Studio `#view=files` verifies `tokyo-material.css`, `md-sys.css`, and `components.css` are immediately visible on the **Web** card while font files sit inside one collapsed `"N font files"` `<details>`.

- [x] **T3.2 — Tartan / Apple HIG labels, `Tokens` subpage rename, and dead panel removal**
  - `Route:` `implementation-light`
  - `Blocked by:` T3.1
  - `Files (shared):` `packages/studio/src/names.ts`, `packages/studio/src/views/values/client.js`, `packages/studio/src/views/theme/client.js`, `packages/design-md/src/index.ts`, `packages/mealie/src/index.ts`, `docs/studio.md`
  - Display `Tartan`, `Material 3`, `Apple HIG`, `Fluent 2` in Studio (`names.ts`). Rename `"All values"` to `"Tokens"` under Theme. Delete dead `panel` implementations in `@breacan/design-md` and `@breacan/mealie`. Update `docs/studio.md`.
  - `Demo:` Studio tests verify header shows `Foundation: Tartan` on a new project, Preview shows `Follows Apple HIG` on iOS, Theme nav shows `Tokens`, and `mise run test` passes with dead panel code removed.

**PR 3 Verification:**
- Unit: `mise run test && mise run typecheck && mise run reuse && mise run links`.
- Live: Launch `breacan studio` on a Tartan fixture and a Material + Apple fixture; Playwright verifies `#view=theme`, `#view=values` (`Tokens`), `#view=component&name=button`, and `#view=files` with zero console errors.

---

## PR 4: Per-Agent Addons (`@breacan/claude`, `@breacan/codex`, `@breacan/agy`)

- [x] **T4.1 — Split `@breacan/agent-plugin` into `@breacan/claude`, `@breacan/codex`, and `@breacan/agy`**
  - `Route:` `implementation-hard`
  - `Blocked by:` T2.2
  - `Files (shared):` `packages/claude/*`, `packages/codex/*`, `packages/agy/*`, `packages/agent-plugin/*`, `packages/core/src/addon-index.json`, `release-please-config.json`, `.release-please-manifest.json`
  - Create three focused addons under group `"agents"`: `@breacan/claude` (title `"Claude"`, `.claude-plugin/plugin.json` + skill references + Claude Design reading `output("web")` so Material kits bundle Material `components.css`), `@breacan/codex` (title `"Codex"`, `.codex-plugin/plugin.json` + skill references), and `@breacan/agy` (title `"AGY"`, `.antigravity-plugin/plugin.json` + skill references). Share common reference generation without duplicating logic.
  - Retire `@breacan/agent-plugin` with a clear migration error pointing to `@breacan/claude`, `@breacan/codex`, and `@breacan/agy`. Add the new packages sorted to `release-please-config.json`, `.release-please-manifest.json`, and `addon-index.json`.
  - `Demo:` Unit tests build each agent addon independently and together; Claude Design on a Material kit bundles Material's `components.css` (not plain Tartan CSS); Files shows separate **Claude**, **Codex**, and **AGY** cards under Agents.

**PR 4 Verification:**
- Unit: `mise run test && mise run typecheck && mise run reuse && mise run links && mise run license`.
- Live: `mise run local-registry` + `breacan add claude` works end to end in a fresh temp folder.

---

## PR 5: Consumer Repo Migrations & Final End-to-End Verification

- [x] **T5.1 — Migrate Tokyo Material, Tokyo Mono, and RVA Boombox and verify live Studio**
  - `Route:` `implementation`
  - `Blocked by:` T3.2, T4.1
  - Update `breacan.config.ts` in Tokyo Material (single `web` block + `platforms: { ios: "theme", android: "theme" }` + `@breacan/claude`/`codex`/`agy`), Tokyo Mono (drop `breacan: { css: false }`), and RVA Boombox (`web`, `react-native`, `material`, `apple`, `studio`).
  - `Demo:` `breacan build && breacan check` passes in all three repos; live Studio on Tokyo Material at `http://localhost:4400` passes every Acceptance item (1–7) and closes `kickinrad/breacan#306`.

**PR 5 Verification:**
- Live: Playwright walkthrough on Tokyo Material (`#view=files` has 1 **Web** card with fonts folded, `#view=component` has Web + iOS + Android columns, zero console errors) and `breacan check` green across all three consumer repos.

## Run log

- 2026-12-08: plan recorded and claimed. The coordinator works here; each task runs as a child in its own worktree.
- 2026-12-08: T1.1 done (`6fb1cc8`, implementation-hard): the built-in system is `tartan`; `foundation = "breacan"` and `"neutral"` fail with the line to write. Demo passed first try: core 312 pass, full suite 646 pass, no golden moved. The dotfiles leftover merged as kickinrad/dotfiles#268.
- 2026-12-08: T1.2 done (`9aae15d`, `ffd2ddf`, implementation-hard): a base draws and adds its layer and files through `render`, `draws`, `webLayer`, `webFiles` and `dtcgFiles`; an output asks through `layer(platform)`; an `own: true` addon carries screens, panels, checks, rules and actions with no output. One fix round after the worker's own review. 653 pass, no golden moved. Tartan stays without `system: true`: marking it put two design systems in every chain. For PR 2: `breacan/web` no longer renders, and `drawer()` names `tartan`.
- 2026-12-08: T1.3 done (`d84aab8`, implementation): the config switches a platform on; `fontsFrom` and `snippet` fail by name; `breacan/css` exports `modeStylesheet`. Demo passed first try: 657 pass.
- 2026-12-08: PR 1 is kickinrad/breacan#313. Review round 1 failed (reviewer and Codex): layer path safety, a hook that calls itself, a dropped mode override in `stylesheet()`, `follows: "tartan"` refused, and a design system's own check. Eleven items fixed in `258c598`, `d61c06b`, `e2a52bb`; 663 pass. Round 2 closed nine and left two: the write must use the validated destination, and a system's check must not run with its platforms off.
- 2026-12-08: owner decision: a platform's "setting" and `breacan look` become Blend. It is task T1.4 on PR 1, with decisions 1 and 6 reworded. AGY relayed it and the owner confirmed it here.
- 2026-12-08: the AGY session's read of PR 1 timed out after 30 min (its composer was not ready). No fit read yet.
- 2026-12-08: T1.4 done (`c8c7c70`, implementation-hard): `blend` in the config, `breacan blend` in the CLI and Studio; `setting` and `breacan look` fail with the line to write. Demo passed first try.
- 2026-12-08: PR 1 merged (#313, `20d9354`) after four review rounds. Rounds 2 to 4 were path safety: a hand-written link walk was replaced by a rule that a written path holds no `..`, with real destinations compared before any write. 674 pass, no golden moved. Issue #314 holds one path note. Lesson: path hardening widened each round past the Acceptance; from round 4 the reviewer was told what counts as a blocker, and the round after was checked against the reproductions only.
- 2026-12-08: T2.1 done (`4f73e18`, implementation-hard): the core forces no CSS output; `breacan/web` is the one Web output with `path`, `stylesheet`, `fonts` and `components`; `breacan add web` works; `css: false` and the old `path` and `fonts` fail with the line to write. A `removed` entry may now be a function, so a message can quote the config's own values. 680 pass. Two kit tests newly skip (10 pass, 6 skip against 12 and 4 on main); T2.2 finds and restores them first.
- 2026-12-08: T2.2 done (`2fe7ca5`, `b2948fa`, implementation-hard): Material and Apple register no output; their bases hold the renderer, the web layer, `md-sys.css`, the md-sys token files and Apple's contrast check. The two skipped kit tests run again, and Boombox's stale stylesheet golden is refreshed with its reason.
- 2026-12-08: PR 2 merged (#315, `cd4eddc`) after two review rounds by the reviewer and one read by Codex. Round 1: 13 items, among them a Tailwind-only project that no longer built, colours that changed with `components: false`, and a standalone proof that passed with Tartan's layer. Round 2: seven narrow items. Added on the way: `readWeb`, an addon's `needs`, `breacan add web`, and `breacan add apple` switching iOS on. 713 pass. Issues #316 and #317 hold two findings left out. The AGY session read neither PR 1 nor PR 2: its composer was not ready.
- 2026-12-08: coordinator decision: PR 3 and PR 4 run side by side, since they touch different packages; each brief names the other's files as off limits.
- 2026-12-08: T3.1 and T3.2 done (implementation), PR 3 merged (#318). Files shows a card only for an output that wrote a file, or that has an error or is out of date; the Web card folds the files of its configured fonts folder. "All values" is "Tokens". The two unused panels are deleted. The labels needed no code. Coordinator decisions: top-level files show in path order, since write order would need a core change; an empty icon link stops the favicon 404 so Studio logs no console error. Review round 1 reproduced one regression, a card that vanished when its recorded files were unusable; fixed and proved by test, 717 pass.
- 2026-12-08: T4.1 done (implementation-hard), PR 4 merged (#319, `fb8f062`). `@breacan/claude`, `@breacan/codex` and `@breacan/agy` replace `@breacan/agent-plugin`, which stays as a package with no parts so the preview release cannot serve its old file. Claude Design bundles the fonts, the stylesheet, `components.css` and the system's text stylesheets; a browser test on Tokyo Material found `md-sys.css` missing and now guards it. Added: the core export `breacan/agents`, and `system` on `readWeb`. Coordinator decision: the shared skill is written by Claude, else Codex, else AGY, since config order would need a new contract field. Review round 1: three items fixed (migration lines that did not build, non-CSS system files in the bundle, index parts). Issues #320 and #321 filed.
- 2026-12-08: coordinator decision, after the owner asked why a round takes 40 min: the coordinator no longer reruns the full suite; CI is the second run, and locally only the kit tests against the Boombox export run. The repeat runs are Issue #321, routed to Atlas for AGY.
- 2026-12-08: T5.1 done (implementation). Tokyo Material and Tokyo Mono moved and merged (kickinrad/tokyo-mono#136, `b78f2c6`); kickinrad/breacan#306 closed. RVA Boombox moved on a branch, as a pull request for the owner, unmerged.
- 2026-12-08: Acceptance, checked by the coordinator on the real kits. 1: Tokyo Material's Files shows one Web card (three stylesheets, then "32 font files"), one DTCG card with `md-sys.tokens.json`, and separate DESIGN.md, Claude, Codex and AGY cards, seen in a screenshot. 2: the button page shows Web and Android following Material 3 and iOS following Apple HIG, seen in a screenshot; the bundle matches the shipped `components.css` by the worker's byte check and PR 4's browser test. 3: Boombox's Files shows Web and React Native with both token files and no Material or Apple card, seen in a screenshot. 4: Tokyo Mono needs no `css: false` and `breacan check` passes; it has no Studio addon, so "Your apps is empty" rests on its receipt. 5 and 6: held by tests merged in PR 1 to PR 4. 7: CI green on each merge.
- 2026-12-08: owner decision: keep one Tokyo Mono kit, with Material as its foundation. That is a new plan. The held Tokyo Material 0.8.0 release and the Claude Design System publish stay held for it, since both ship under a name that plan retires.
- 2026-12-08: waits on the owner: rva-boombox/boombox-design#35 is his to merge. Once it merges, the note to Dex goes out, by his choice: the kit moved to one Web output; `components.css` is now `docs/playground/components.css` in the style of Material; `md-sys.css` moved to `docs/playground`; no theme value changed.
- 2026-12-08: rva-boombox/boombox-design#35 merged on the word of the owner (`24235da`), and the note to Dex is sent. The plan is done; the one Tokyo Mono kit, the 0.8.0 release and the Claude Design System publish belong to the next plan.
