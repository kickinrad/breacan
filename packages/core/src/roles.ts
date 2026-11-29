// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The core's roles: neutral names for jobs, `<property>.<role>.<emphasis>`, that every base fills and every output
// reads. A platform's own names (Material's md.sys.*) are the platform addon's, set under [platform.<name>.roles].
// The neutral base gives each role a value, so a theme on any chain resolves every one. A role's `contrast` lists
// the roles it must read on and the ratio: WCAG 2.2's 4.5:1 for text (1.4.3) and 3:1 for large text, icons and
// control outlines (1.4.3, 1.4.11).
import type { TokenValues } from "./addon.ts";

/** A role must read on each of `on` at `ratio`:1 or better. */
export interface Contrast {
  ratio: number;
  on: string[];
}

/** One core role: its path, its DTCG type and its job. An `optional` role follows `color.accent.*` until set. */
export interface Role {
  path: string;
  type: keyof TokenValues;
  /** What the role is for, in one line. */
  job: string;
  contrast?: Contrast;
  optional?: boolean;
}

// The surfaces text and outlines sit on; text also sits on a control's fill, as in a text field.
const SURFACES = ["color.surface.default", "color.surface.raised", "color.surface.overlay", "color.surface.sunken"];
const UNDER_TEXT = [...SURFACES, "color.fill.default"];
const text = (ratio: number): Contrast => ({ ratio, on: UNDER_TEXT });
const reads = (on: string): Contrast => ({ ratio: 4.5, on: [on] });

const colour = (path: string, job: string, contrast?: Contrast, optional?: boolean): Role =>
  ({ path: `color.${path}`, type: "color", job, ...(contrast && { contrast }), ...(optional && { optional }) });

// An accent's shape: a fill, a muted fill, and the text and icons that read on each.
const accent = (family: string, of: string, optional?: boolean): Role[] => [
  colour(`${family}.default`, `The strong fill for ${of}.`, undefined, optional),
  colour(`${family}.muted`, `The quiet fill for ${of}, such as a tonal button or a banner.`, undefined, optional),
  colour(`on-${family}.default`, `Text and icons on color.${family}.default.`, reads(`color.${family}.default`), optional),
  colour(`on-${family}.muted`, `Text and icons on color.${family}.muted.`, reads(`color.${family}.muted`), optional),
];
const STATUS: Record<string, string> = { danger: "an error or a destructive action", success: "success", warning: "a warning", info: "information" };

const sized = (group: string, names: string[], type: Role["type"], job: (name: string) => string): Role[] =>
  names.map((name) => ({ path: `${group}.${name}`, type, job: job(name) }));
const TYPE: Record<string, string> = {
  display: "The largest text: a hero line or a big number.",
  title: "A page or screen title.",
  heading: "A section heading inside a page.",
  body: "Running text.",
  label: "Buttons, tabs, form labels and other control text.",
  caption: "Small supporting text: helper text, timestamps, footnotes.",
};
const CORNER: Record<string, string> = {
  control: "The corner of a control: a button, a field, a chip.",
  container: "The corner of a container: a card, a panel.",
  overlay: "The corner of an overlay: a dialog, a sheet, a menu.",
  full: "A fully round corner: a pill or a circle.",
};

/** Every core role, in the order docs/theme.md lists them. */
export const ROLES: readonly Role[] = [
  colour("surface.default", "The page background."),
  colour("surface.raised", "A surface above the page: a card, a navigation rail."),
  colour("surface.overlay", "A surface that floats over the page: a menu, a popover."),
  colour("surface.sunken", "An inset well below the page: a code block, a quoted panel."),
  colour("surface.inverse", "A surface in the opposite scheme: a snackbar, a tooltip."),
  colour("text.default", "Body text and icons on the surfaces.", text(4.5)),
  colour("text.muted", "Secondary text: descriptions, metadata.", text(4.5)),
  colour("text.subtle", "Large text, icons and placeholders that may read at 3:1.", text(3)),
  colour("text.inverse", "Text and icons on color.surface.inverse.", reads("color.surface.inverse")),
  colour("text.accent", "Links and accent-coloured text.", { ratio: 4.5, on: SURFACES }),
  colour("text.danger", "Error text and messages.", { ratio: 4.5, on: SURFACES }),
  ...accent("accent", "the main action and selected controls"),
  colour("fill.default", "A control's fill: a text field, a switch track, a chip."),
  colour("fill.muted", "A quiet fill: a slider or progress track, a skeleton."),
  colour("border.default", "The everyday divider and container edge."),
  colour("border.strong", "A control's outline, which must read at 3:1.", { ratio: 3, on: SURFACES }),
  ...Object.entries(STATUS).flatMap(([kind, of]) => accent(`status.${kind}`, of)),
  colour("focus", "The focus ring.", { ratio: 3, on: SURFACES }),
  colour("scrim", "The veil behind a modal."),
  ...accent("accent-2", "a second accent", true),
  ...accent("accent-3", "a third accent", true),
  ...Object.entries(TYPE).map(([name, job]) => ({ path: `type.${name}`, type: "typography" as const, job })),
  { path: "font.body", type: "fontFamily", job: "The face for body and control text." },
  { path: "font.display", type: "fontFamily", job: "The face for display, title and heading text." },
  { path: "font.mono", type: "fontFamily", job: "The face for code." },
  { path: "icon.set", type: "string", job: "The icon set's name." },
  ...Object.entries(CORNER).map(([name, job]) => ({ path: `corner.${name}`, type: "dimension" as const, job })),
  ...sized("space", ["3xs", "2xs", "xs", "sm", "md", "lg", "xl", "2xl", "3xl"], "dimension", (name) => `The ${name} step of the spacing scale.`),
  { path: "size.touch", type: "dimension", job: "The smallest touch target." },
  { path: "density", type: "number", job: "The density step: 0 is the default, below 0 is denser." },
  { path: "elevation.raised", type: "dimension", job: "The height of a raised surface." },
  { path: "elevation.overlay", type: "dimension", job: "The height of an overlay." },
  ...sized("motion.duration", ["short", "medium", "long"], "duration", (name) => `A ${name} transition.`),
  { path: "motion.easing.standard", type: "cubicBezier", job: "The curve for a move within the screen." },
  { path: "motion.easing.enter", type: "cubicBezier", job: "The curve for an element that enters." },
  { path: "motion.easing.exit", type: "cubicBezier", job: "The curve for an element that leaves." },
  ...sized("state", ["hover", "pressed", "focus"], "number", (name) => `The opacity of the ${name} state layer.`),
  { path: "state.disabled", type: "number", job: "The opacity of disabled content." },
];

const BY_PATH = new Map(ROLES.map((role) => [role.path, role]));

/** The core role at a path, or undefined for any other path. */
export const roleAt = (path: string): Role | undefined => BY_PATH.get(path);
