// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The core's public API: the addon contract's types, the helpers that type a config, an addon and its parts, and the
// core roles.
export { CONTRACT, OUTPUT_GROUPS, PLATFORMS, VIEWPORTS, defineAddon, defineBase, defineCommand, defineConfig, defineInput, defineOutput } from "./addon.ts";
export { buildFreshAsync } from "./add.ts";
export { replaceFile } from "./replace.ts";
export { BLEND_DEFAULT, BLEND_PARTS, applyBlend, blendPartOf, blendPresets, blendValue, readBlend, setBlend, writeBlend, type BlendSwitches, type BlendChange, type BlendPart } from "./blend.ts";
export { paletteOf } from "./palette.ts";
export { ROLES, roleAt, type Role } from "./roles.ts";
export { problemsIn } from "./theme.ts";
export { applyReview } from "./review.ts";
export type {
  Action, ActionEntry, ActionRun, Addon, AssetEntry, AnatomySelector, Approval, AnatomyTable, BaseContext, BasePart, BaseResult, Check, CheckReport, CommandContext, CommandPart, Config, ContrastException, ContrastPair, InputContext, InputPart, InputResult, Finding, Fix, Kit, LintFinding, LintRule,
  Mapping, MappingRow, OptionSpec, OptionsOf,
  OptionsSchema, OutputContext, OutputFile, OutputGroup, OutputPart, OutputSummary, OwnPanel, OwnScreen, Page, Panel, PanelContext, PanelEntry, Part, Permutation, PageFile, Platform, PlatformDrawn, PlatformBlend, PlatformEntry, PlatformState, Problem, RenderContext, RenderedPage, Scheme, Screen, ScreenPage, Snapshot, Source, Sources, SystemContext, SystemLayer, SystemResolution, Talk, ThemeLayers, ThemeMode, ThemeRead, Token, TokenTree, TokenValues, Unread, Viewport,
} from "./addon.ts";
