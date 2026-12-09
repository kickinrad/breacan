<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

### Components

`packages/core/src/components.json` is the component spec: the one description of each component and screen that every renderer draws. `breacan/components` exports it as `SPEC`, with `componentTokens()`, `componentTree()`, `axes()`, `combos()` and `problems(spec)`, which the core runs on load.

A component has a `job`, its `props`, its `parts`, an `example` for the gallery, and a row per design system. Each part sets a few properties, each a core role, `transparent` for a colour, or a `px` length where the table allows one:

| Property | Takes |
| --- | --- |
| `background`, `color`, `border-color` | a `color.*` role, or `transparent` |
| `border-width` | a length |
| `corner` | a `corner.*` role or a length |
| `padding-block`, `padding-inline`, `gap` | a `space.*` role |
| `width`, `height`, `size`, `icon-size` | a `size.*` or `space.*` role, or a length; `height` is the visual height, `size` a square's side |
| `target` | a `size.*` role or a length: the smallest hit area, whatever the visual size |
| `type` | a `type.*` role |
| `elevation` | an `elevation.*` role |

A part's `in` names the part it sits inside, the root when unset, so a test can find the background under its text.

#### The grammar

A component token's path is `comp.<component>.<axis value>….<part>.<state>….<property>`:

- Each axis value that is not its axis's default, in the order the props declare the axes: `comp.button.root.color` is the default button and `comp.button.outlined.danger.root.color` a variant. A new axis adds paths and renames none, and an axis value may sit on one axis of a component only.
- The part.
- The states, in this order: `selected`, `invalid`, `hover`, `pressed`, `focus`, `disabled`: `comp.switch.thumb.selected.size`.
- The property.

Every name is used for one kind of thing only, across components, axis values, parts, states and properties, so a path reads one way. `problems()` refuses a clash. So Open UI's `button` part of a select is `field` here, since `button` is a component.

The tokens are a full matrix: every part's every property for every combination of axis values. A variant may override only a property its part sets, and a state the same. A combination's token that no variant sets aliases the token of the combination that does. Failing that, it aliases the default combination's, each axis's first value.

So `comp.button.outlined.danger.root.corner` aliases `comp.button.root.corner`. A kit that rounds the default button rounds every variant that does not set its own corner. A state's token in another combination aliases the same state's token in the default combination.

The interaction states are the same for every interactive component, and `interactive` names the part they act on. Hover and pressed lay the content colour over the fill at `state.hover` and `state.pressed`. Focus draws a ring in `color.focus`, and disabled fades to `state.disabled`. A component's own states, such as `selected` and `invalid`, are its `states`.

#### Props and screens

Each component declares its `props`, each `{ type, values?, required?, axis?, state? }`. The types are `string`, `number`, `boolean`, `enum`, `list` (strings), `actions` and `nodes`. An `axis` prop is an enum whose values are path segments, the first the default. A `state` prop is a boolean that turns that state on.

A dialog's `actions` are `{ label, role }`, the role `cancel`, `confirm` or `destructive`, and each platform's renderer picks each action's emphasis. A text field's `kind` (`text`, `email`, `password` and so on) says what it takes, not how HTML spells it.

Every example and screen node must fit its component's props. An unknown prop, a value of the wrong type or a missing required prop fails. A screen is `{ job, layout, overlay? }`.

Its `layout` is a tree of nodes: a component with its props, or a `stack`, `row`, `grid`, `split`, `center` or `list` of more nodes. A `radio-group` names the group, holds the selected `value`, and holds radios that each have a `value`. The `overlay` is drawn over the layout behind the scrim, such as a dialog. A card holds its `children`.

#### The components

The 15 components are button, icon button, text field, select, checkbox, radio, switch, slider, chip, tabs, card, list item, dialog, banner and progress. They cover a form's controls (text, choice, toggle and range) and the containers (card, list item and dialog). They also cover switching views (tabs) and feedback (banner and progress). Menu and tooltip wait for anchored popovers, and avatar is a list item's `leading` part.

The button has two axes: `emphasis` (`filled`, `tonal`, `outlined`, `text`) and `tone` (`neutral`, `danger`). The banner's `tone` is `info`, `success`, `warning` or `danger`. The icon button's `emphasis` is `standard` or `filled`.

Part names follow Open UI where it names them: the customizable select's `picker`, `picker-icon` and `option`; the slider's `track`, `fill` and `thumb`; the switch's `track` and `thumb`. Checkbox and radio have a `control` (the box or ring) and an `indicator` (the mark). Progress has a `track` and a `fill`, and tabs take ARIA's `tablist`, `tab` and `tabpanel` with an `active-indicator`. Content has one pair of text parts everywhere, `headline` and `supporting`, after Material's list and card anatomy. A control's own text is its `label`, and a field's message is its `error`.

A part that draws text or an icon (it sets `color`, `type` or `icon-size`) takes the nearest `color` up its `in` chain. Its background is the nearest one under it, else the page's `color.surface.default`. That colour must be a role whose contrast pairs list that background. The test holds the fixture theme's colours to each pair's ratio.

The build checks every drawn pair after the bases, inputs and theme have set the component tokens. A pair that reads below its colour role's ratio fails, where the same roles alone meet it. The failure names the token, what it reads and the ratio. A pair that fails on the roles alone is the roles' to fix.

##### Design systems

Each component has a row for `material` and for `apple`. A row is `published` when the system has the component. It is `derived` when the renderer builds it from the system's pieces. It is `kept` when the system has none and its renderer draws the spec's own design in its toolkit. It is `none` when the system leaves the component out.

Every row cites the system's page: the component's, or the component list for one the system lacks. A row other than `published` has a note that says why.

| Component | Material | Apple |
| --- | --- | --- |
| button | published (Buttons) | published (Button) |
| icon-button | published (Icon buttons) | derived (a Button with a symbol) |
| text-field | published (Text fields) | published (TextField) |
| select | derived (an exposed dropdown menu) | published (Picker, menu style) |
| checkbox | published (Checkbox) | derived (Toggle, checkbox style, macOS) |
| radio | published (Radio button) | derived (Picker, radio group style, macOS) |
| switch | published (Switch) | published (Toggle) |
| slider | published (Sliders) | published (Slider) |
| chip | published (Chips) | kept |
| tabs | published (Tabs) | derived (Segmented control) |
| card | published (Cards) | derived (GroupBox) |
| list-item | published (Lists) | published (List row) |
| dialog | published (Dialogs) | published (Alert) |
| banner | kept | kept |
| progress | published (Progress indicators) | published (ProgressView) |

Material publishes 13 of the 15 and Apple 8; the coverage test holds Material to 80% and Apple to half. A part or prop only one system has, such as Material's floating action button or iOS's large title, is a component token. Its system's base sets it under its own `comp.*` path. A theme sets it under `[system.<name>.components]`.

#### Theme overrides

The component tokens join the theme's resolution as the set `comp`, first, so a base, an input and the theme each override them in turn. `theme.toml`'s `[components]` sets one by its path. The value is a role or token path (`"corner.full"`), a palette name, or a value as `[roles]` takes one (a hex, a `px` or `rem` length, a number). It must have the token's type. A path outside the spec fails, and so does a component token set under `[roles]`.

`[system.<name>.components]` sets a component token base `<name>` has of its own; a spec path there points back to `[components]`. A mode's tables hold both, as `[modes.<mode>.components]` and `[modes.<mode>.system.<name>.components]`, and a dotted value is a known token path first, else `<mode>.<colour>`, another mode's palette colour.

#### The web renderer

The web renderer is Tartan's: the core's `tartan` base carries it, so it draws with no addon installed. `breacan/web` is the Web output ([Addons](addons.md#addons-the-core-ships)). Beside the stylesheet it writes `components.css`, the web layer of the system Web follows: Tartan's stylesheet unless that system gives its own. The renderer draws the page studio frames, and no build writes it. The page inlines the platform's variables, as the Web output's stylesheet writes them, and the component stylesheet. It shows every component in its default, each other combination of its axes, its own states and each interaction state. Then it shows the 4 screens, and the page opens by itself.

Where Web follows Material 3, `components.css` is Material's, from the `material` base: these token rules with Material's anatomy layer over them, and `md-sys.css` beside it ([the addon's README](../packages/material/README.md#materials-componentscss)). A page that links only the Web output's files (the stylesheet, `md-sys.css`, `components.css` and the fonts) draws Material's components, and studio's Material frame draws the same `components.css`. Apple writes no web file: its base draws iOS in studio only.

The stylesheet has four layers. The first sets each component token as a variable, such as `--comp-button-root-background`. A token that aliases another reads that token's variable (`var(--color-accent-default)`). It follows each mode the Web output's stylesheet writes and each edit to the token it names. Any other token holds its value.

Each other mode gets a `@media` block and every mode a `[data-theme]` pin. Each holds every token whose value differs between modes, so overlapping queries leave the later mode whole. The second layer applies each token to its part, under the classes of its combination. `.bc-button` is the default and `.bc-button.bc-button--outlined.bc-button--danger` a variant, with one class per axis value that is not the default. The third is each component's structure, the layout no token names, and the fourth the interaction states.

`target` becomes spacing around a part with a visual height or size, which [WCAG 2.2's 2.5.8](https://www.w3.org/TR/WCAG22/#target-size-minimum) counts toward the target, or the minimum height of a part with none. The markup uses real elements: a `button`, an `input` in its `label`, a `select`, a `progress`, a `dialog`, a `fieldset` for a radio group, and `role="switch"` and `role="tab"` where HTML has no element. A dialog's `cancel` action is a text button, `confirm` a filled one and `destructive` a filled danger one.

Tartan's renderer draws any platform (`draws`): Web by default, and a phone that follows a system with no renderer of its own, in that platform's values. Its controls are static specimens. The tabs have no `tablist`, `tab` or `tabpanel` roles, no tab stops and no buttons. The chips and list items mark a selection with `data-selected` instead of `aria-pressed` and `aria-current`, and a list item is a `div`, not a link to `#`. The page has no script to give them the WAI-ARIA tabs keyboard pattern (arrow keys between tabs, one tab stop).

Native controls (`button`, `input`, `select`) stay, as the browser makes them work. A project that makes real tabs from the tokens adds the pattern.

`renderComponent(name, props, show?)`, `renderScreen(screen)`, `componentCss(tokens, spec?, modes?)` and `page({ name, variables, components, modes? })` are exported, so studio can draw the same page. Another system's renderer copies the shape. It reads the spec, maps each property to the system's own, and draws each component with the system's real controls.
