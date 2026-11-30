---
title: "Studio: compare, inspect and addon panels"
slug: studio
type: plan
status: in-progress
priority: high
project: breacan-addons
run: here
appetite: project
assignee: claude
created: 2026-11-29
author: claude
tags: [breacan, studio, ux]
---

# Studio: compare, inspect and addon panels

> [!abstract] TL;DR
> Studio will show one component on every platform side by side and explain each value with a click. It will also show the theme's facts and addon panels.

## Outcome

A designer opens `breacan studio` and sees the theme's first screen drawn by every platform. They pick a component, such as the button, and the web, Material and Apple frames show it side by side. A click on any part opens an inspector with its component token, role, value, origin and contrast. An edit there says what it changes before it writes `theme.toml`.

The header names the base chain, the mode and the check result. A Theme page holds the detail, and an addon's output can add a panel of its own. Studio's text and the docs pass the house prose checks.

Today the three frames scroll on their own, so they rarely show the same component at once. The editor is a flat list of 40 colours with no link to what they change. The base chain, the dial, the check result and platform coverage show nowhere. Outputs with no renderer, such as Tailwind or design-md, stay invisible.

## Decisions

The owner settled these in the grill step on 2026-11-29:

- **Compare row:** a navigator lists the screens, the components, the Theme page and the addon panels. Picking one shows it in every frame side by side. A tab switches to one platform's full page.
- **Header and Theme page:** the header holds the theme name, the base chain, the mode switch and a check badge. The Theme page holds bases, modes, the dial per platform, every output with its files, contrast results, values needing review and platform coverage.
- **Click to inspect:** a click on a part opens the inspector, and edits write `theme.toml`. The palette moves to its own tab, grouped, with each colour's uses.
- **Addon panels:** the addon contract gains a `panel` field, so an addon can add a page to studio.
- **Prose:** studio's visible text and the repo's docs pass `prose check`, and a hook keeps them passing.
- **Name:** the Material renderer's output is named `material` (#231, merged).

The owner accepts these lines with this Plan. A design reviewer and an architecture reviewer each challenged a first draft, and their findings are folded in:

- **Panel shape:** an output part can have `panel: { title, page(context) }`. The `page` call returns `{ html, files? }`, and only `html` varies by mode. Command parts get no panel until one needs it. Studio serves each panel in a sandboxed frame with no same-origin access, so a panel cannot call studio's edit API. The panel gets the theme's mode, with its scheme, and draws that mode. A panel that throws shows its reason, and the others still draw.
- **First panels:** design-md shows the rendered `DESIGN.md`. mealie shows Mealie's theme on a sample recipe page.
- **Finding a part:** a renderer's page returns a parts table: for each component, each part's CSS selectors. The web renderer already holds this table (`packages/core/src/web.ts:24`) and its BEM classes. Studio matches a click against the table. When one element hosts several parts, such as a slider's track, fill and thumb, the inspector lists them to pick from.
- **Keyboard:** the inspector lists the selected component's parts, so a keyboard user picks a part from the list. Enter opens the inspector and Esc closes it.
- **The inspector:** it names the component token path, such as `comp.button.filled.root.background`, and the role it uses, such as `color.accent.default`. It shows the value and where it was set: the theme, a kit, a base or an input. It also shows the base's source (published, derived, judged or kept) and the contrast pair.
- **Edits:** before saving, the inspector says the table and mode it writes, such as `[modes.night.roles]`, and how many parts use the role. An edit that fails the build or a contrast floor shows its reason inline, and `theme.toml` stays as it was. A reset action removes the theme's value, so the inherited one returns.
- **Overrides:** the Theme page lists every value the theme sets over its base.
- **URL state:** the hash holds the selected view, mode and part, so a link opens the same view.
- **First view:** a new project opens on its first screen in the compare row.
- **Frames:** studio and its frames share one origin, so studio shows one component by scrolling and filtering inside each frame. The three frames scroll together.
- **Prose type:** studio's visible text uses the `docs/guide` type, since no type for interface copy exists.

## Approach

The work reuses what the core already returns:

- Each token has `setBy` and `set`, and each platform has its base's mapping table (`packages/core/src/addon.ts:60`, `:89`). The inspector and the coverage table read these.
- `context.theme()` returns the kits, and the receipt lists every written file. The Theme page reads both.
- Renderers already mark each component with `data-component` (`packages/core/src/addon.ts:295`). The compare row filters on it.
- `RenderedPage` and the panel's page share one base type, `Page` (`html` and `files`). A renderer's page adds the anatomy table.
- `toml-edit.ts` writes one value into `theme.toml` and keeps every other line. The server already restores `theme.toml` when a build fails. The inspector reuses both.
- `prose check` from the prose plugin checks the text, through Vale's House config.

The seam is the Playwright studio test in `packages/studio/test/studio.test.ts`, and the same test in each kit (`tokyo-mono/material/test/studio.test.ts`). It drives the page as a person does.

Core changes run one at a time under the core owner, with a Fable challenge before merge, per `AGENTS.md`.

## Out of scope

- Editing from a panel, or any second writer of `theme.toml`.
- Panels on command parts.
- Real native renders, and new platforms.
- Showing light and dark side by side. The mode switch stays.
- Listing panels in the index.
- A prose type for interface copy.

## Acceptance

Each check fails at 533ac9a and runs against `tokyo-mono/material` unless it says otherwise:

- [ ] Studio opens on the first screen in all three frames. Picking "button" shows the button's section at the top of the web, Material and Apple frames, with no other component visible. Scrolling one frame scrolls the other two.
- [ ] The header shows the base chain `material ← neutral` and a check badge. The badge's count equals the problems `breacan check` prints, and a click opens the Theme page.
- [ ] A click on the button's root in the Material frame opens the inspector. It names the component token path, the role `color.accent.default`, the value, where it was set and Material's source for it.
- [ ] The inspector says which table and mode an edit writes and how many parts use the role. A valid edit writes that table, the frames redraw, and `breacan check` passes. An edit below a contrast floor shows its reason, and `theme.toml` is unchanged. Reset removes the value.
- [ ] With the keyboard only, a user picks a component, opens the inspector, picks the slider's thumb from the parts list and closes the inspector.
- [ ] A link copied from the address bar reopens the same view, mode and part.
- [ ] The Theme page lists every output in `breacan.config.ts` with each file it writes, matching the receipt. It shows each platform's coverage, matching the coverage tests, and every value the theme sets over its base.
- [ ] The design-md and mealie panels show under Panels and follow the mode switch. In the studio package's fixture, a panel whose output throws shows its reason, and the other panels still draw. A panel's request to studio's edit API fails.
- [ ] At 390 px wide, every control stays reachable.
- [ ] `prose check` reports no errors and no warnings on `docs/**`, every `README.md` and studio's visible text. The PR names any warning it keeps, with its reason. A commit that adds a prose error to those files fails its hook.
- [ ] The studio test passes in `boombox-design` on its open kit branch.

## Tasks

- [x] 1. Add the parts table to the renderer contract and a context call that returns the check problems and the base chain. The web, Material and Apple renderers return their tables. Route: implementation-hard. Demo: a test finds a selector for every part of every component in each frame. Blocked by: none.
- [x] 2. Add the `panel` field to output parts, and `panels()` and `panel(name, mode)` to the command context, so studio can list and draw panels. Route: implementation. Demo: a fixture output with a panel builds, and contract tests pass. Blocked by: 1.
- [x] 3. Split studio's `server.ts` and `client.js` into a module per view. Build the shell: the header, the navigator, the compare row, the platform tabs and the URL state. Route: implementation-hard. Demo: the first two Acceptance checks and the link check, on the fixture. Blocked by: 1.
- [x] 4. Build the inspector and the palette tab, with write-back, reset and keyboard use. Route: implementation-hard. Demo: the inspector, edit and keyboard checks on the fixture. Blocked by: 3.
- [x] 5. Build the Theme page. Route: implementation. Demo: the Theme page check on the fixture. Blocked by: 3.
- [x] 6. Show panels in studio, and add the design-md and mealie panels. Route: implementation. Demo: the panels check. Blocked by: 2, 3.
- [ ] 7. Fix every prose error and warning in `docs/**`, the READMEs and studio's text. Add a lefthook pre-commit step that runs `prose check` on staged Markdown, and a script that checks studio's rendered text. Route: docs-sweep. Demo: the prose check. Blocked by: 4, 5, 6.
- [ ] 8. Update the Tokyo Mono and Boombox kit branches to the new studio and its test. Route: implementation. Demo: both kit studio tests pass. Blocked by: 7.

## Run

Lane: here. This session orchestrates and merges in task order. Each task runs as a child through `dispatch run <route> --provider claude`, in its own worktree, and gets `delivery:reviewer`. Tasks 1, 2, 3 and 4 also get a Fable challenge.

Tasks 4, 5 and 6 run in parallel after 3, since task 3 gives each view its own module. The local registry stands in for npm until the launch.

- 2026-11-29: #231 renamed the `material-web` output to `material`. Route: here. Tests passed first try.
- 2026-11-29: a design reviewer and an architecture reviewer challenged the first draft. Their findings changed the part marks, the panel scope, the task split and five Acceptance checks.
- 2026-11-30: task 1, #233. Route: implementation-hard. The Demo passed after two review rounds. The code review found a stale-result race in `problems()`. Fable asked for variant and state marks on every instance. The table is named `anatomy`.
- 2026-11-30: the panel returns its own page type, since a panel has no anatomy table. Fable moved the title onto the part and the mode to `ThemeMode`.
- 2026-11-30: task 2, #234. Route: implementation. Fable moved the panel's title onto the part and its mode to `ThemeMode`; the code review added page and file-shape checks.
- 2026-11-30: task 3, #235. Route: implementation-hard. Each view is a folder studio finds at start, so tasks 4 to 6 ran in parallel. The design review fixed the broken-theme state and phone width.
- 2026-11-30: task 6, #237. Route: implementation. The code review found panel files served outside the panel's folder. A blocking panel also froze studio, so each panel now draws in a worker that times out.
- 2026-11-30: core facts for tasks 4 and 5, #238. Route: implementation-hard. `outputs()` reads the receipt, which now names each file's writer, and runs no addon code. A build marks the receipt `building` instead of holding a lock file.
- 2026-11-30: task 4, #239 and #240. Route: implementation-hard. The inspector, Palette page and each value's source; reviews fixed combined states, dashed outlines and failure messages.
- 2026-11-30: task 5, #241. Route: implementation. The Theme page. The code review found that a build could write outside the project through a link, a bug also on main. The build now follows every link and refuses. A check cache went stale three ways and was removed. Side Issue: #242.

## Related

- [`breacan-addons.md`](breacan-addons.md), the Plan this one follows.
- ADR-027, which decided one frame per renderer.
- Issue #89, Playground v2, which this Plan replaces.
