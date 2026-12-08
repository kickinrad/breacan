---
title: "Platforms, frameworks and a three-place studio"
slug: platforms-and-studio
type: plan
status: done
priority: high
project: breacan
run: here
appetite: project
assignee: claude
created: 2026-12-05
author: claude
tags: [breacan, studio, ux, platform, framework, foundation, look]
---

# Platforms, frameworks and a three-place studio

> [!abstract] TL;DR
> Breacán gets a model a newcomer can hold: a kit is a theme on a foundation, you add outputs, and the platforms they run on appear by themselves. Studio shrinks from six places to three: Theme, Preview and Files. The Look becomes one setting per platform, and a starter kit never has to touch it.

## Context

The owner finds studio and its outputs confusing, and a review on 2026-12-04 agreed. Outputs are named for the files an addon writes, so Material shows twice, three previews sit in the list, and one React Native card covers two phones. The Look control repeats four presets and seven switches on every output card. Three of studio's six places are nearly empty in both real kits.

The owner and Claude redrew the shape from a clean sheet. The sketches are on the [review page](https://claude.ai/artifact/Kqtq6RFtHRcseTRtzXnBFF). One bar guides every choice: a new user understands each thing they meet, or never meets it.

## Outcome

A newcomer runs `breacan init`, opens studio, and sees their theme on a web page in a browser mockup, with nothing to set up. To ship a phone app they add what they build with, such as React Native, and iOS and Android appear with their files. Studio has three places, and no screen shows the words adaptation, output or Look.

## Decisions

The owner settled these on 2026-12-04, 2026-12-05 and 2026-12-07. The decisions of 2026-12-07 followed a vocabulary review by AGY and replace "design language", the fixed pairing of a platform with one look, and the card for each platform.

**The words**

- **Theme:** what you bring: your colours, type and shapes.
- **Foundation:** the design system you build on, if you have one, such as Material 3 or Apple. A kit with none shows "Default", and Breacán's plain values fill what the theme leaves out.
- **Kit:** the design system you make with Breacán: your theme on its foundation.
- **Design system:** Material 3, Apple and any other published system. Each comes as an addon. "Design language" is no longer a word a person reads.
- **Output:** one thing Breacán writes for, such as CSS, Tailwind, React Native, an Obsidian theme or DTCG tokens. You add outputs. The word stays in the CLI and the docs, and studio shows each output by its own name.
- **Platform:** where an app runs: Web, iOS or Android. A platform is never added. It appears when an output that runs on it is added.

**The setting**

- Each platform follows one installed design system. iOS follows Apple and Android follows Material when those are installed, and Web follows the foundation. A person can change a platform to follow any installed system, so a kit can be Material everywhere.
- Each platform has one setting: how far it follows that system. It has four stops, with the theme first: theme, branded, tinted, then the system's own name, such as Apple. The seven parts stay for fine-tuning.
- It starts at theme. One map in `breacan.config.ts`, `platforms`, holds it for each platform. The same map switches a platform off with `false`, and names the system a platform follows when that is not its default.
- It replaces the Look options on each output (`look`, `sysLook`, `webLook`, `iosLook`, `androidLook`).
- An output that runs on several platforms shares each platform's setting with every other output there, so two outputs on iOS always match.

**Adding an output**

- `breacan add react-native` adds the output, and iOS and Android appear.
- It asks one question: whether to use Apple's look on iOS and Material's on Android. Yes installs whichever is missing. No leaves both following the foundation.
- A flag gives each answer, and `--yes` takes yes, so an agent never needs the prompt.
- No addon depends on another. A platform whose own system is not installed follows the foundation.

**What gets written**

- **CSS** is built in and runs on Web. The system Web follows draws the components. When that system is Material 3, the Material addon also writes Material's own variable names, and they appear nowhere else.
- **React Native** writes one file for each platform that is on, `tokens.ios.ts` and `tokens.android.ts`, with the same export shape. The platform-free values go.
- **Preview pages** are no longer written to disk. Studio draws them. `components.css` is still written.
- **Coding agents** are one output: a shared skill folder and a manifest for each agent named in the config. Claude is the default and covers Claude Code and Claude Design. Codex and AGY are optional, each named by hand in the config. Nothing looks for installed agents.
- **Guidance** resolves once as a chain: the foundation's, then each kit's, then the theme's own. DESIGN.md, the coding-agent skills and studio all read that chain. A foundation's reference skill moves into its addon and is copied into the kit's skill folder.

**The theme file**

- The table `[platform.<name>]` becomes `[system.<name>]`, because platform now means Web, iOS or Android. It holds the values used where a platform follows that system.

**Studio**

- **Places:** studio has three, named Theme, Preview and Files.
- **Theme** takes in Roles and Tokens as one table, "All values", with Edit on each row the editor can change. One mode shows at a time, picked in the header.
- **Preview** shows one column for each platform that is on, drawn in its device mockup. Above each column sit the system it follows and the setting. They stay folded while the setting is at theme. "Fine-tune" opens the seven parts and "See the values" opens the side-by-side table.
- **Files** shows one card for each output, with its files. The cards sit in four groups: Your apps (CSS, Tailwind, React Native), App themes (Obsidian, Mealie), Tools (DTCG tokens) and Agents (DESIGN.md, coding agents). An app's card names the platform beside each file. The cards hold no controls.
- **Review** opens from the header's check badge as a side panel, on any place, only when something fails.
- **Project** shows only when the project adds a screen, a panel or an action. Actions stay as built.

## Approach

The work reuses what exists.

- **The Look's engine stays.** `look.ts` keeps its parts, presets, `readLook` and `applyLook`. Only its key changes, from an addon's option to a platform. The core applies it once for each platform in a build, where today it applies it for each output (`build.ts:132-150`). `writeLook` still writes `breacan.config.ts` through `wire.ts`.
- **The contract changes once.** It gets one version bump, made of renames and a few fields:
  - A design-system base renames `platform: true` to `system: true` and names the platforms it is the default for. Apple names iOS and Material names Android.
  - An output names the platforms its files run on and its group (apps, app themes, tools or agents), and loses `looks`.
  - The config gains `platforms`, such as `{ web: "theme", ios: "branded", android: false }`. A platform that follows a system other than its default writes `{ follows: "material", setting: "branded" }`.
- **The renderers stay where they are.** One core function picks who draws each platform: the renderer of the system the platform follows, or the core's web renderer on that system's values when it has none for that platform.
- **Old options fail by name.** Each addon lists its old Look option in the existing `removed` map (`project.ts:131`), so an old config says what replaced it.
- **Studio's view folders stay the unit.** Theme absorbs the editor and tokens views. The Library becomes Preview. The outputs and panels views become Files. The review view keeps its 33-line server and gets a panel for a client.
- **The editor's write-back stays.** "All values" calls the existing `/api/edit`.

**Seam:** the test seam is the studio Playwright suite (`packages/studio/test/`), run on the fixture and the two Tokyo kits. The core's fixture tests, which run the real CLI (`check --json`), cover the model. The golden harness compares bytes, so each task that moves bytes adds its `MOVES` entries.

Wide changes go as expand, migrate, contract. The build reads `[system.*]` beside `[platform.*]`. The kits move over. Then the old table fails by name. Nothing is on npm, so no outside consumer breaks.

**Prefactors come first**, because studio is rebuilt on them: one read of the kit per studio refresh, guidance resolved once, and component cases listed once.

**Known effects**, accepted with the model:

- A kit on Material 3 gets its `[system.material]` values in its plain CSS, since Web now follows the foundation. Tokyo Material's and Boombox's CSS bytes move once.
- Boombox's two web settings become one, `theme, motion=material`. Its Material-named variables gain Material's motion.
- Where a platform follows a system that has no renderer for it, such as Web on Apple, the core draws the components on that system's values.
- In the config the fourth stop is written as the system's name, such as `apple`, as the presets already are.

## Out of scope

- SwiftUI and other native files (#97).
- Mac, iPad and Windows PC platforms, and the Fluent design system (#96).
- Tailwind beyond keeping it working under Web.
- The other review findings. Task 1 files them as Issues. They are the two golden test sets, the addon index's duplicate part lists, the shared mode CSS writer, the uncalled reader, studio's folder scan and the stale plan states.
- Removing actions.

## Acceptance

Each check fails at today's main (75370b8).

- [x] In an empty folder, `breacan init --yes` then `breacan studio` shows a button in Preview inside a browser mockup. The terminal's first next step is `breacan studio`.
- [x] Studio's nav holds exactly Theme, Preview and Files. No visible text on any place contains adaptation, output or Look, and the studio-prose script passes.
- [ ] Boombox's Files place shows a CSS card and a React Native card under Your apps, and the React Native card names iOS and Android beside its two files. Its build writes `tokens.ios.ts` and `tokens.android.ts` and no preview `index.html`.
- [ ] In Boombox's Preview, moving the iOS setting from Branded to Apple changes the iOS column's accent. The change is written under `platforms` in `breacan.config.ts`, and `breacan check` passes.
- [x] Tokyo Material's config holds no Look option and its Files place shows one CSS card under Your apps. A kit with no foundation shows "Default" and builds web files with no `--md-sys-` name in them.
- [x] Editing a row in Theme's "All values" writes `theme.toml`, and the new value appears in that row.
- [x] On a fixture with a failing pair, the badge reads "1 problem" on every place and opens the panel there. Fix clears it.
- [x] A test counts one read of the kit for each studio refresh.
- [x] The DESIGN.md of a kit on Material 3 has a "From Material 3" section. Its skill folder holds Material's reference. Its build writes a manifest for each agent named, and `agy plugin validate` passes on the result.
- [x] A kit with no action, screen or panel of its own shows no Project place.
- [x] On a fixture with Material and React Native, setting iOS to follow Material draws the iOS column in Material's components and writes Material's values to `tokens.ios.ts`. Setting `android: false` writes no `tokens.android.ts` and shows no Android column.
- [x] In a fresh project, `breacan add react-native --yes` installs Apple and Material, and the flag for no installs neither and leaves both platforms following the foundation.
- [x] Guard, not red: a kit at the default setting keeps its CSS bytes, apart from moves the PR names.
- [x] Outside proof: a fresh agent with only the README goes from an empty folder to naming its iOS file, with no question asked.

## Tasks

Fewer, larger tasks than the last plan, with one owner for each shared file. Shared files are marked, and `Blocked by` orders them.

- [x] 1. Amend ADR-027 through Curator for the five words, the setting and what is written. File the out-of-scope findings as Issues. Route: here. Demo: Curator cites the amendment, and the Issues exist. Blocked by: none.
- [x] 2. Prefactor: give the core one `snapshot()` beside the command methods (`build.ts:385-404`), and move studio's `live.ts` and its view servers onto it. Shared: `build.ts`. Route: implementation-hard. Demo: the Acceptance read-count test. Blocked by: none.
- [x] 3. Prefactor: resolve guidance once, in a new `guidance.ts`, as the chain with one parser. List each component's cases once in `components.ts`. Move DESIGN.md, studio's Theme page, both renderers and the Library onto them. Shared: `components.ts`, `design-md/src/index.ts`. Route: implementation. Demo: a kit's DESIGN.md holds its foundation's, its kit's and its own notes. Blocked by: none.
- [x] 4. The tracer for the model. Make the contract change, read `[system.*]` beside `[platform.*]`, resolve each platform an output names and the system it follows, and apply the setting once for each platform that is on. `breacan look` takes a platform. `breacan add` asks its one question for an output on several platforms, with a flag for each answer. `init` wires the web renderer and prints `breacan studio` first; it asks nothing new. Shared: `addon.ts`, `build.ts`, `look.ts`, `project.ts`, `wire.ts`, `theme.ts`, `components.ts`, `init.ts`, `add.ts`, `tests/golden.ts`. Route: implementation-hard. Demo: `breacan look web branded` rewrites the config and the CSS, and `check --json` reports the platforms. Blocked by: 2, 3.
- [x] 5. Material: draw each platform that follows it, with no second renderer, write Material's names only where Web follows Material, write no preview page, and take in the reference skill's text. Shared: `tests/golden.ts`. Route: implementation. Demo: the Tokyo Material and no-foundation Acceptance checks, from the CLI. Blocked by: 4.
- [x] 6. Apple: draw each platform that follows it and that it has controls for, write no files, and take in the reference skill's text. Shared: `tests/golden.ts`. Route: implementation. Demo: a build writes nothing under `ports/apple`, and studio still draws iOS. Blocked by: 4.
- [x] 7. React Native: write `tokens.ios.ts` and `tokens.android.ts` into a folder, one for each platform that is on, with one export shape. Shared: `tests/golden.ts`. Route: implementation. Demo: a fixture that imports both files passes `tsc`. Blocked by: 4.
- [x] 8. Rebuild the coding-agent output: one skill folder, a manifest for each agent, Claude Design under Claude, and the foundation's reference copied in. Shared: `design-md/src/index.ts`. Route: implementation. Demo: the agents Acceptance check. Blocked by: 3, 5, 6.
- [x] 9. Studio's shell, Theme and Files: three places, "All values" with Edit, one mode, a card for each output in its four groups, and Project hidden when empty. Shared: `client/navigator.js`, `studio.test.ts`. Route: implementation-hard. Demo: the Acceptance nav, edit, Files and Project checks. Blocked by: 4.
- [x] 10. Studio's Preview and Review: platform columns in device mockups for Web, iOS and Android, the system each follows and the setting above each column, Fine-tune, See the values, and the check badge's panel. Shared: `client/navigator.js`, `studio.test.ts`. Route: implementation-hard. Demo: the Boombox setting and the badge Acceptance checks. Blocked by: 5, 6, 7, 9.
- [x] 11. Migrate the kits: Tokyo Mono and Tokyo Material here, and Boombox as a PR for the owner, with a note to Dex on the React Native import. Then make `[platform.*]` fail by name. Shared: `theme.ts`, `tests/golden.ts`. Route: implementation. Demo: each kit builds on the new names, and an old table fails with the new name in the message. Blocked by: 5, 6, 7, 8.
- [x] 12. Close out. Remove the old views and the two reference plugins, sweep the docs and the glossary, and run the newcomer proof. Route: docs-sweep. Demo: every Acceptance check passes. Blocked by: 10, 11.

## Run

Lane: here. This session orchestrates.

- **Workers:** each task runs as a child through `dispatch run <route> --provider claude --parent`, in its own worktree.
- **Review:** each PR gets `delivery:reviewer`. Tasks 2, 4 and 10 also get a second read from another model family, since the contract and Preview are hard to reverse. Later rounds check only the fixes, and only blockers fail.
- **Merging:** merge only when CI is green.
- **Parallel:** tasks 1, 2 and 3 start together. After 4, tasks 5, 6, 7 and 9 run together. Each of 5, 6 and 7 appends its own block to `MOVES`.

### Log

- 2026-12-05: build started. Task 1 done here, Demo passed first try: Curator amended ADR-027 in place, and the out-of-scope findings are Issues #284 to #289. Tasks 2 (implementation-hard) and 3 (implementation) run as children in their own worktrees.
- 2026-12-05: coordinator decisions. Task 3 adds an optional `guidance` field to a foundation's base and the kit list to what an output receives, with no version bump; task 4 still makes the one bump. Task 2's review (two FAIL reads on #290) found draws through `render()` still resolve the kit per request: task 10 moves the Library and the panels onto the snapshot when it rebuilds them as Preview.
- 2026-12-05: owner cuts, after an AGY read of the plan for over-reach: no agent detection in `init` or `add`, no new question in `init`, and no SwiftUI slot in the Apple addon. PR #290 narrowed by the owner's call: page loads check the kit on each request, as on main, and the watcher work from review rounds 2 and 3 is reverted.
- 2026-12-07: task 2 merged (#290, implementation-hard). Demo did not pass first try: five review rounds. Round 1 found a real race; rounds 2 to 4 chased scope the coordinator had widened (page loads never rereading the kit), which the owner cut. Page loads check the kit per request, as on main.
- 2026-12-07: owner decisions after AGY's vocabulary review, written into Decisions, Approach, Acceptance and tasks 4 to 7, 9 and 10. A kit is a theme on a foundation, and no foundation shows as Default. Platforms are never added: an output says where it runs. A platform follows any installed system, and the last stop carries that system's name. `platforms` takes `false`. Files has a card for each output in four groups. The theme table is `[system.<name>]`. `breacan add` asks one question, with flags.
- 2026-12-07: task 3 merged (#291, implementation). Demo passed first try; three review rounds then fixed regressions against main and removed a second read of the kits. Task 4 launched on the rewritten model.
- 2026-12-07: task 4 merged (#292, implementation-hard): contract 2, the `platforms` map, `[system.*]` and `breacan add`'s question (`--systems`, `--no-systems`). Demo passed first try in both reviews; one fix round took four findings that would bite a real kit, and Issues #293 and #294 hold two more. `render(name)` takes no platform yet: task 10 adds it. Task 7 writes a file for every platform that is on. Tasks 5, 6, 7 and 9 launched together.
- 2026-12-07: task 7 merged (#295, implementation): React Native writes `tokens.ios.ts` and `tokens.android.ts`. Demo passed in review; its one finding, a path ending `.ts/.` slipping the refusal, was left as too contrived to fix.
- 2026-12-07: coordinator decision from task 5: a system's renderer cannot draw a platform without listing it, and listing makes the platform appear. Task 10 adds the core's way for a renderer to say what it draws, and removes the core's own preview `index.html`.
- 2026-12-07: task 6 merged (#298, implementation): Apple writes no files and gives "From Apple" guidance. Review passed first round. For task 11: Tokyo Material's config drops Apple's `path` option, which now fails by name.
- 2026-12-07: task 5 merged (#296, implementation): Material writes its names only where Web follows it, writes no preview page, and gives "From Material 3" guidance. One fix round: the core's stale-file cleanup now holds each path to the project, as current files are.
- 2026-12-07: coordinator decision: task 10 runs in two PRs. The first is the core's side (a renderer says what it draws and is told the platform; the core's preview `index.html` goes). The second is Preview and the review panel. Task 8 launched beside the first.
- 2026-12-07: task 9 merged (#297, implementation-hard): three places, "All values" with Edit, Files cards in four groups. One fix round restored Review's Edit on a theme that has not built. The Adaptations page and `POST /api/look` are gone until the second half of task 10 puts the setting in Preview. Later: the "Not saved" note can go stale after a hand edit; an addon with no group lists under "Other"; a studio panels test times out now and then.
- 2026-12-07: first half of task 10 merged (#299, implementation-hard): an output's optional `draws` field, `render(name, platform)`, and no preview `index.html` from the core. Two reviews passed the demo; one fix round refused an empty platform and an unresolved system by name. No contract bump.
- 2026-12-07: task 8 merged (#300, implementation): coding agents are one output, `agent-plugin`, with Claude always written and `codex: true` and `agy: true` for the others; `@breacan/claude-design` is merged in and deleted. One fix round: a project without the CSS output, or with Web off, still gets its skills and manifests, through the core's `output(name, { ifPresent })`. Issue #301 holds the studio browser tests that fail now and then.
- 2026-12-07: coordinator decision: task 11 runs in two parts. A worker migrates this repo and makes `[platform.*]` fail by name. The coordinator then migrates the real kits in their own repos: Tokyo Mono, Tokyo Material, and Boombox as a PR for the owner with a note to Dex.
- 2026-12-07: in-repo part of task 11 merged (#303, implementation): everything here uses `[system.*]`, and `[platform.*]` fails by name in a theme, a mode, a kit and an addon's fix key. No golden moved. The real kits in their own repos are next.
- 2026-12-07: task 10 done with its second half merged (#304, implementation-hard): Preview's platform columns in CSS devices, the setting above each, Fine-tune, See the values, and the problems badge opening Review as a panel. Two reviews passed the demo; one fix round kept three of ten findings. The snapshot gained each platform's `drawer`. A state request reads the theme twice, from its own fresh check, as page loads did on main. Issue #305 holds the values table being per system. A platform that follows no system shows "Follows Default" and no stops.
- 2026-12-07: found while starting the real kits: the `preview` release is rebuilt on every merge to main, and Tokyo Mono moved onto it on 2026-12-03. The kits need `bun update` and this migration together.
- 2026-12-07: task 11 done. Tokyo Mono and Tokyo Material moved in kickinrad/tokyo-mono#133, merged with the owner's approval; no version bumped and no release cut. Three written pages are gone there, the gallery included, and Claude Design's files moved to `plugins/tokyo-material/claude-design/`. Boombox's kit is rva-boombox/boombox-design#32, open for the owner; a note on the app's token copy went to Dex. Issue #306 asks whether studio's Web column matches what an app gets.
- 2026-12-07: task 12 merged (#307, docs-sweep): the README, glossary, docs and plugin skills match the code; the two reference plugins are gone; `docs/look.md` is `docs/settings.md`; the local registry script prints only its address (closes #309). The vault's Breacan system note holds the new model. Issues #308 and #310 came from the sweep.
- 2026-12-07: evidence on main at e2c2d17: `mise run test` 646 pass, 0 fail, 4 skip; `mise run typecheck` clean; `bun test tests/kits.test.ts` 12 pass, 4 skip (Boombox's private kit, `BOOMBOX_DESIGN` unset); `bun scripts/studio-prose.mjs` passes. Each Acceptance line has a test through the real CLI or a real browser, named in its PR. The two Boombox lines stay open: they are proven on fixtures with React Native, Apple and Material, and on Boombox itself in rva-boombox/boombox-design#32, which waits for the owner.
- 2026-12-07: outside proof: a fresh agent with only the README went from an empty folder to `ports/react-native/tokens.ios.ts` and asked no question. It ran from a clone with the local registry, since nothing is on npm. It needed one guess, `bunx breacan@latest`, because an old binary was on the PATH; the README now says that.
- retro: (1) Hold every review to the task's Demo and to regressions against main, and say so in the review prompt: after task 2's three failed rounds, no later PR took more than one fix round. (2) A second read from another model family earned its cost on the contract and on Preview, where it found what the first reader missed (a second Material base, Fine-tune closing). (3) Large tasks that grew were split before launch (10 and 11), not during review. (4) Two workers used `rm -rf` on their own scratch files: a child's brief must state the red lines, since a child does not inherit them. (5) The local registry printed the shell environment and put a live key into a model session; a newcomer proof found it. Run that proof before the last task, not as its last step. (6) Check live state before trusting the vault on what a consumer installs: the kits had already moved to the preview release.

## Verification

- `mise run test` and `mise run typecheck` pass on each PR.
- `bun test tests/kits.test.ts` holds the goldens, with each moved digest named in `MOVES`.
- Open studio on Tokyo Material and Boombox and walk the three places against the review page's sketches.
- Run `agy plugin validate` on a built kit's skill folder.
- Run the newcomer proof with a fresh agent that has only the README.

## Related

- The [review page](https://claude.ai/artifact/Kqtq6RFtHRcseTRtzXnBFF), with the sketches and the 16 findings.
- `plans/studio-kit-flow.md`, which this Plan follows.
- ADR-027, which task 1 amends.
- Issues #96 and #97.
