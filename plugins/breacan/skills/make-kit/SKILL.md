---
name: make-kit
description: Make or change design tokens and a design kit with Breacán. Use when starting a kit from seed colours, a scheme or a brand, editing a kit's tokens, theme.toml or notes.md, choosing its outputs, or fixing a failed breacan build or check. Not for building UI on an existing kit (use use-kit) or visual craft (use impeccable).
---

# Make a kit

A kit is one look that Breacán builds into every platform's files. The core's [reference](https://github.com/kickinrad/breacan/blob/main/docs/core.md) is the authority for every option, addon and check; read the section you need before configuring.

1. **Start.** In a new folder, run `breacan init --seed <hex> --yes`. The base fills type, spacing, shape, motion and icons, so one seed already builds whole. An existing kit keeps its `theme.toml` and `breacan.config.ts`.
2. **Change the look in one place.** Palette, roles, faces and tokens live in `theme.toml`; `breacan studio` edits them with a live preview. Write only what differs from the base, with a comment wherever a value departs from Material saying why. Never edit a generated file.
3. **Choose outputs.** `init` installs `studio` and `design-md`. Add the rest with `breacan add <addon>` (`agent-plugin`, `tailwind`, `react-native`, `template`, and more; a bare `breacan add` lists them).
4. **Build and check.** Run `breacan build`, commit every output and `breacan.receipt.json`, then `breacan check`. CI runs `breacan check`.
5. **Hand the kit to apps** with the `agent-plugin` addon, so each app's agent gets the kit's skill, DESIGN.md and lint rules.

If check names a contrast pair, change the colour in the source, not the floor; an exception in `[contrast]` needs a `why`. If check says an output was edited by hand, move the edit into the source and rebuild.

Finish with `breacan check` passing and the studio looked at in every mode.
