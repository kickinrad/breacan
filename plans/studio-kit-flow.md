---
title: "Studio and the kit flow, rebuilt"
slug: studio-kit-flow
type: plan
status: done
priority: high
project: breacan
run: here
appetite: project
assignee: claude
created: 2026-12-01
author: claude
tags: [breacan, studio, ux, foundation, adaptation, look, review]
---

# Studio and the kit flow, rebuilt

> [!abstract] TL;DR
> Studio and Breacán's flow get one clear model. A theme sits on a **foundation**, gets **adaptations** into other design languages and writes **outputs**. Problems go to **Review**. Studio lands on a visual Theme page, and the previews draw in their real fonts and icons.

## Outcome

Someone opening studio for the first time can see their theme and what each value comes from. They can compare any component across design languages and pick the outputs their projects need, with no help. This holds for a person using only the CLI, a person working with the breacan plugin, and an agent working alone, because all three follow one path.

Why now: the owner found studio's Theme page "a useless mess". Its text exposes plumbing, such as "Starts from material ← neutral" and "2 floors lowered on purpose". The audits on 2026-12-01 found that no preview loads a font or keeps letter-spacing, and that the Material preview draws generic icons in place of Material Symbols.

## Decisions

The owner settled these in the grill on 2026-12-01.

**The model**

- **Foundation:** the full set every theme stands on: colour, type, spacing, corners, motion and every shared component. A theme picks one: Breacán, Material 3 or Apple. An import sets what it can, and the foundation fills the rest. "Foundation" replaces "base" and "Built on" in every interface. A kit a theme uses, such as Tokyo Mono, is one of the theme's sources and never a foundation.
- **Adaptation:** the theme expressed in another design language, which an app on that device uses (iPhone → Apple iOS). An adaptation is **Native** when its language is in the theme's foundation chain, kits included. Its sources read "From Apple" (or "From Material 3"), "Computed", "Our pick" and the theme's name.
- **Output:** a file set for one framework. Studio groups outputs as **Apps** (Web CSS, Material web, SwiftUI, React Native, Tailwind), **Tools** (DTCG tokens) and **Agents** (DESIGN.md, agent plugin, Claude Design).
- **Look:** this replaces the dial. Every output that uses an adaptation has its own Look. The Look has seven parts (colour, type, shape, spacing, motion, elevation, icons), and each part is a switch between the language's value and the theme's. Four presets sit above them: Apple (or the language's name), Tinted, Branded and Theme. A part set to the language's value takes that value even where the theme set its own.
- **Review:** every failed check from the build, an import or an edit is listed with three ways out. Fix takes the nearest passing value. Edit changes it by hand or with the agent. Approve records an exception with a reason. Only a person approves; an agent working alone may fix but leaves approvals pending. Nothing is lowered silently. `[contrast.exceptions]` becomes the store for approved exceptions.
- **Extensions:** outputs and projects extend Breacán in one shape. An output is an addon on npm. A project is an app that uses a kit: a Breacán project whose foundation chain includes the kit, with its own `breacan.config.ts` and a local addon file of the same shape. Either one can add previews, panels, checks, a usage snippet, actions and live pages. Each is typed and declared in the config. Panels run sandboxed, and an action asks before it runs.
- **Names:** "addon" means an npm part, and "plugin" means a Claude Code plugin. The breacan plugin's `make-kit` skill writes kit guidance.

**The flow**, the same for all three users:

1. **Start:** `breacan init --from <colour|image|website|kit> --foundation <breacan|material|apple>`.
2. **Build:** tokens and checks run.
3. **Review:** this step runs only when something fails (`breacan review`, studio, or the agent).
4. **Guidance:** the agent drafts the kit's design rules, and the person edits them. A CLI user fills in a template. A draft that no person has reviewed is marked "not reviewed".
5. **Outputs:** `breacan add <output>`, then set the Look on device outputs.
6. **Studio:** an edit rebuilds and returns to Review.
7. **Use:** apps install the outputs, and `breacan lint` keeps them on the tokens.

**Studio**

- **Places:** Theme (the landing page), Library, Adaptations, Outputs, Project and Tokens.
- **Theme:** a visual specimen. It shows the foundation and sources line, the check status, colour roles as Night and Day swatches with palette editing, the type scale, corners, spacing, live components, and the kit's guidance.
- **Library:** a side panel beside the nav lists components and screens, filtered by source (Shared, an output, Project). A compare bar picks:
  - the columns: the theme, each adaptation, and Project live;
  - Both modes, which shows Night and Day side by side; the header's switch owns the one mode otherwise (the owner, 2026-12-01);
  - the size: phone, tablet or desktop;
  - the states and variants to show.

  The URL holds every choice.
- **Adaptations:** each one shows its translation table and the outputs that use it.
- **Outputs:** each one shows what it is for, a usage snippet to copy, its files and whether they are current, its Look, and what it adds.
- **Tokens:** a browser filtered first by kind (Colour, Type, Shape, Space, Motion, Elevation, Icons), then by source (the theme, a kit, the foundation). A source names who supplied the value, through aliases and palette names. A value with no recorded source is the foundation's. Type styles split so that each value has one source.
- **Text:** every visible string comes from data and passes `prose check`. No string names an internal mechanism.
- **No loose subtext:** previews and pages drop descriptive sentences such as a component's one-line description and "Material: published, Radio button. Material 3 has this component; drawn to its spec." Information that matters becomes a UI element: a source badge ("From Material 3 · Radio button", linked to the spec), a state chip, or a status dot. The renderers' gallery pages lose their description lines (`material/src/render.ts:81` and the others), and studio shows the same facts as badges. Each component's `job` stays in `components.json` for DESIGN.md and agents, and studio no longer prints it.
- **DESIGN.md:** the tokens stay only in its machine-readable header. The body carries the kit author's guidance in these sections: Character, Colour use, Type, Layout, Shape, Components, Motion, Writing, and Do and Don't. Breacán adds only the rules it can derive, such as which text goes on which fill. The kit's `notes.md` is the source, and the agent skill reuses the same text.

## Approach

The work reuses what exists:

- The addon contract (`packages/core/src/addon.ts`) gains `checks`, `snippet` and `actions` beside `render` and `panel`. It stays one shape. `shortcut: actions get the type and the confirm step only, with no built-in action, until the first consumer (Penpot push, #229) lands.`
- Studio's view folders (`packages/studio/src/views/<name>/`) stay the unit. The Library panel and compare bar replace `compare/`'s fixed tabs. The URL route keeps state, as it does today.
- The editor's write-back (`toml-edit`) also writes approvals. Look edits write `breacan.config.ts` through `packages/core/src/wire.ts` (magicast), which `breacan add` already uses.
- The Apple dial code became the shared Look in the core (`packages/core/src/look.ts`), and the dial, with `keep` and `take`, is gone from the Apple output. Material and react-native got a Look as new work.
- `theme.toml` names the foundation with `foundation` (Breacán when there is none) and the themes it brings in with `theme`, a list when several. Every kit is a source. The old `base` key fails and says to write both.
- The layout demos in `.worktrees/studio-ia-demos/` (Library first) are the visual reference, adapted to the panel and the compare bar.
- Fonts load from `@fontsource` packages (Google Sans Flex, Roboto Flex, Material Symbols, Inter), all OFL and self-hosted. Apple previews use `system-ui` with Inter as the stand-in, because SF Pro's licence forbids web use.

**Seam:** the studio Playwright suite (`packages/studio/test/`) against the fixture and the Tokyo kit, plus a new CLI fixture test that runs `breacan check --json` and `breacan review` (task 2's prefactor). The golden harness (`tests/kits.test.ts`) only compares bytes, so each task that moves CSS or DESIGN.md bytes adds its `MOVES` entries.

The core words change as expand, migrate, contract. A new theme key (`foundation`) and output option (`look`) read beside the old ones (`base`, the Apple output's `dial`). The kits moved over, and then the old keys went, with `theme` taking over from `base` for the kits. Nothing is on npm yet, so no consumer breaks.

## Out of scope

- The shadcn addon, as an output and as a foundation: filed as an Issue.
- A Fluent or WinUI adaptation (#96), and native SwiftUI or Compose files (#97).
- Figma and Penpot import or push, beyond the action hook that makes them possible (#228, #229).
- Hosting studio anywhere but localhost.

## Acceptance

Each check fails at today's main (5bb5535):

- [ ] Studio opens on the Theme page. Its header reads "Foundation: Material 3" for Tokyo Material. No visible text of studio's own contains "neutral", "←", "floors" or a theme.toml section name; a kit's guidance shows as its author wrote it (the owner, 2026-12-01). The studio-prose script reports no errors on every view. No preview frame or studio page has a description paragraph under a component or screen title; its source shows as a badge.
- [ ] Library: choosing a component and ticking the theme, Material 3 and Apple shows three columns. Narrowing to Day and the selected state updates all three, and reloading the URL restores the view.
- [ ] Setting the iOS output's Look colour switch to Apple changes the Apple column's accent from Tokyo blue to systemBlue. The change is written to `breacan.config.ts`, and `breacan check` passes.
- [ ] On a fixture with a failing pair, `breacan check` exits non-zero. `breacan review` lists the pair with fix, edit and approve. `breacan review --approve <id> --reason "…"` records it, and an agent run with no person (`--yes`) leaves it pending and still fails.
- [ ] A project fixture with a local addon shows its screen under Project, its check in Review, and its panel. Its action asks before it runs.
- [ ] Each preview frame loads its faces: `document.fonts` holds Google Sans Flex in the theme and Material frames, and Inter in the Apple frame off Apple devices. Letter-spacing matches each type style's tracking, and Material icons are Material Symbols glyphs.
- [ ] The DESIGN.md that Tokyo builds has no per-role list in its body. It has the eight guidance sections from `notes.md`, and `prose check` passes on it.
- [ ] Tokyo Material passes every contrast floor in Night and Day with no `[contrast.exceptions]` table. Guard, not red: the Tokyo Mono base palette and ports stay byte-identical.
- [ ] Outside proof: the `impeccable` audit, run cold by a reviewer who has not seen this Plan, scores the new studio on its fixed rubric with no item rated must-fix, and every item it rates should-fix is fixed or filed.

## Tasks

Waves run in order. Wave 1 runs one task at a time, because tasks 3 to 5 all edit `addon.ts`, `cli.ts` and `theme.ts`. Later waves run in parallel, one worktree each.

**Wave 1: model and words (core), in order**

- [x] 1. Write the decision record for Foundation, Adaptation, Look, Review and the extension shape through Curator. It updates ADR-027. Route: here. Demo: Curator cites it. Blocked by: none.
- [x] 2. The tracer. Add a CLI fixture test that runs `breacan check --json`. Add `foundation` beside `base`, with the split rule from Approach. Record each token's source as yours or a kit; the foundation's has no entry. Split type styles so that each value has one source. Route: implementation-hard. Demo: `check --json` on the fixture reports the foundation and each role's source. Blocked by: none.
- [x] 3. Add Review. `breacan check --json` gives problems as data (they are plain text today, `build.ts:195`). `breacan review` lists them with fix, edit and approve, and each approval carries a reason. `--yes` never approves. The exception store stays `readContrast` (`theme.ts:350`). Route: implementation-hard. Demo: the Acceptance Review check. Blocked by: 2.
- [x] 4. Extend the addon contract with `checks`, `snippet` and the typed, confirmed `actions` (see the shortcut in Approach), and let a project load a local addon file. Open `Problem.kind` (`addon.ts:349`) to addon checks named by their addon, as lint rules are today (`addon.ts:363`). Route: implementation-hard. Demo: a project fixture's check fails in Review. Blocked by: 3.
- [x] 5. Move the dial into the core as Look: seven part switches and four presets, with `FOUNDATIONS` (`apple/src/output.ts:21`) renamed to Look parts and its errors reworded. A part set to the language overrides theme values. Apple uses it now. Material and react-native get a Look as new work. Route: implementation-hard. Demo: the Acceptance Look check, run from the CLI. Blocked by: 2.
- [x] 6. Give `breacan init` `--from <colour|image|website|kit>` and `--foundation <breacan|material|apple>`, wiring the existing `image` and `website` inputs and the `scheme` seed. Today it takes only `--seed` (`init.ts:25`). Route: implementation. Demo: `init --from https://example.com --foundation apple --yes` builds and checks. Blocked by: 2.

**Wave 2: studio**

- [x] 7. Build the shell and the Theme specimen: the header, the nav with six places, generated text, source badges and loaded fonts. Sweep the old wording out of studio and the renderers, including "the base chain" at `apple/src/output.ts:144`. Route: implementation-hard. Demo: the Acceptance Theme check. Blocked by: 2, 12.
- [x] 8. Build the Library panel and the compare bar over the renderers, with the URL state. Route: implementation-hard. Demo: the Acceptance Library check. Blocked by: 7.
- [x] 9. Build the Adaptations pages (the translation table and the outputs that use each one) and the Outputs pages (grouped, with snippet, files, Look and additions), with live Look editing. Route: implementation. Demo: the Acceptance Look check, in studio. Blocked by: 4, 5, 8.
- [x] 10. Build the Project place and Review in studio: approvals, pending approvals and the project's additions. Route: implementation. Demo: the Acceptance project and Review checks, in studio. Blocked by: 3, 4, 7.
- [x] 11. Build the Tokens browser with kind and source filters. Route: implementation-light. Demo: every token shows one source, and both filters narrow the list. Blocked by: 2, 7.

**Wave 2, alongside: preview fidelity**

- [x] 12. Load the fonts in every frame and in the CSS output, write letter-spacing from tracking in all three renderers, and draw Material icons as Material Symbols. Remove the description and source lines from every renderer's gallery, and expose the source as data for studio's badges. Add the moved digests to `MOVES`. Route: implementation. Demo: the Acceptance fonts check. Blocked by: none.
- [x] 13. Material: tune the status colours toward the theme's primary, map elevation levels 0 to 5 with two-layer shadows, and use the Expressive springs on transitions. Route: implementation. Demo: the coverage test, and the elevation levels in the frame. Blocked by: 12.
- [x] 14. Apple: add `prefers-contrast: more` from the stored increased-contrast colours, Liquid Glass blur with an opaque fallback, reduced motion, continuous corners where supported, and 44 pt chips and tabs. Route: implementation. Demo: each mode is visible in the frame. Blocked by: 12.

**Wave 3: guidance and kits**

- [x] 15. Rebuild the design-md output so the body comes from `notes.md` sections plus derived rules, with its `MOVES` entries. Teach the breacan plugin's `make-kit` skill to draft that guidance to the Prose rules, and give `init` a template for CLI users. Route: implementation. Demo: the Acceptance DESIGN.md check on the fixture. Blocked by: 2.
- [x] 16. Tokyo Material: add Day teal and purple ink tones so that every pair passes, remove its two exceptions, and write its guidance with the owner. Then move it to `foundation` and `look`, and update its studio test. Route: implementation. Demo: the Tokyo Acceptance checks. Blocked by: 3, 5, 15.
- [x] 17. Move the Boombox kit branch to `foundation` and `look` on its PR, for the owner's approval. Route: implementation. Demo: its studio test. Blocked by: 3, 5.

**Wave 4: contract**

- [x] 18. Remove the old `base` key and `dial` option, update the docs and the glossary, run the full prose pass over studio and the docs, and run the outside audit. Route: docs-sweep. Demo: every Acceptance check passes. Blocked by: 8–17.

## Run

Lane: here. This session orchestrates while the owner watches.

- **Workers:** each task runs as a child through `dispatch run <route> --provider claude --parent`, in its own worktree.
- **Review:** each PR gets `delivery:reviewer`. Tasks 2, 3, 4, 5 and 8 also get a Fable challenge, because the contract and the studio shape are hard to reverse.
- **Merging:** merge only when CI is green.
- **Side Issues:** file shadcn (output and foundation) as an Issue at the start.

### Log

- 2026-12-01: build started. Task 2 and task 12 run first, in parallel: task 12 touches only the renderers and has no blocker.
- 2026-12-01/02: tasks 1-15 and 17 merged (PRs #250-#271, boombox-design #23), plus fonts as a core module (#263), the no-npm preview (#259), PT Mono (#274). Owner decisions: kit guidance may say 'neutral'; Tokyo states foundation = material; approvals: only --yes blocks; Look default is Yours, Apple included; harmonizing only on Material's own colours; fonts are a core module; header owns Night/Day; whole-page view dropped; a same-user local process is inside the action trust boundary. The DESIGN.md acceptance has nine sections, not eight. Retro routed by Atlas (#272, workflows#155-#157, dispatch#108-#109).
- 2026-12-02: vocabulary. A kit is a foundation plus a theme: `theme` in theme.toml replaces `base` for the kits a theme brings in, and `foundation` names the base. "Yours" is gone: a value's source is the theme's name ("This theme" with no name), the Look's switch and preset are `theme`, and check --json says `"source": "theme"`.
- 2026-12-02: task 16 merged (#279), task 18 (#278: base split into foundation and theme, dial removed, 'Yours' replaced by the theme's name). The outside impeccable audit was skipped at the owner's request. #278 and #279 merged on full local test runs during a GitHub Actions outage.
- retro: routed by Atlas (breacan #277, #276; workflows #155-#157; dispatch #108-#109); follow-ups: tokyo-mono #128 moves to foundation/theme, Boombox swaps yours to theme, Issues #273, #280.

## Related

- `plans/studio.md`, which this Plan follows.
- ADR-027, which task 1 updates.
- The audit findings from 2026-12-01 (Material, Apple, Tokyo Mono), summarised in the Outcome.
- Issues #96, #97, #228 and #229.
- Issue #89 (Playground v2), which this Plan supersedes; close it at wrap.
