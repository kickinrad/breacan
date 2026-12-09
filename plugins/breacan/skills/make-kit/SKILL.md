---
name: make-kit
description: Make or change design tokens and a design kit with Breacán. Use when starting a kit from seed colours, a scheme or a brand, editing a kit's tokens, theme.toml or notes.md, choosing its outputs, or fixing a failed breacan build or check. Not for building UI on an existing kit (use use-kit) or visual craft (use impeccable).
---

# Make a kit

A kit is the design system you make with Breacán: your theme on its foundation, built into files by each output. The core's [reference](https://github.com/kickinrad/breacan/blob/main/docs/core.md) is the authority for every option, addon and check; read the section you need before configuring.

1. **Start.** In a new folder, run `breacan init --from "#<hex>" --yes`. The base fills type, spacing, shape, motion and icons, so one seed already builds whole. An existing kit keeps its `theme.toml` and `breacan.config.ts`.
2. **Change the theme in one place.** Palette, roles, faces and tokens live in `theme.toml`. `breacan studio` edits palette colours and the colour, length and number roles with a live preview; edit the rest in the file. Write only what differs from the base, with a comment wherever a value departs from the foundation saying why. Never edit a generated file.
3. **Choose outputs.** `init` installs `studio` and `design-md`. Add the rest with `breacan add <addon>` (`claude`, `codex`, `agy`, `tailwind`, `react-native`, `template`, and more; a bare `breacan add` lists them). `claude`, `codex` and `agy` each need `--option path=<folder>`. A platform (Web, iOS, Android) appears with an output that runs on it. For `react-native`, answer `--systems` or `--no-systems`. `breacan blend` sets how much of its design system each platform mixes over the theme.
4. **Write the guidance** in `notes.md`. DESIGN.md's body is its text.
   - `init` writes `notes.md` and sets it as the `notes` option of `@breacan/design-md`. A project without it copies the [template](https://github.com/kickinrad/breacan/blob/main/packages/design-md/template/notes.md) and sets the option. Set the same file as `notes` for `claude`, `codex` and `agy` when the kit has them, so every output reuses one text.
   - Keep the nine headings: Character, Colour use, Type, Layout, Shape, Components, Motion, Writing, and Do and Don't. The build fails on any other heading.
   - Draft from the theme and from what the person says about the kit. Write to the Prose rules: the rule first, short plain sentences, one name for one thing.
   - Leave out what Breacán derives: token values, the list of roles and the pairs that pass contrast.
   - Start a draft with `> Not reviewed: an agent drafted this guidance, and no person has checked it yet.` Only the person deletes that line, after reading the draft.

   Done when `breacan build` passes with `notes` set, and either the person has read the draft or it still starts with that line.
5. **Build and check.** Run `breacan build`, commit every output and `breacan.receipt.json`, then `breacan check`. CI runs `breacan check`.
6. **Hand the kit to apps** with an addon per coding agent, `claude`, `codex` or `agy`, so each app's agent gets the kit's skill, DESIGN.md and lint rules. Give them one `path` to share a plugin folder: each writes its manifest, and the skill is written once.

If check names a contrast pair, change the colour in the source, not the floor; an exception in `[contrast]` needs a `why`. If check says an output was edited by hand, move the edit into the source and rebuild.

Finish with `breacan check` passing and the studio looked at in every mode.
