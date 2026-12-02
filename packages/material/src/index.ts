// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The material addon: the `material` base (Material 3's baseline as the core's roles, and its component tokens) and
// the `md-sys` output (the md.sys.* names, aliased to the roles) and the `material` output (a studio rendering
// of the component spec as Material 3). `addons: [material]` in breacan.config.ts, then `foundation = "material"` in theme.toml.
import { defineAddon } from "breacan";
import { materialBase } from "./base.ts";
import { materialWebOutput, mdSysOutput } from "./output.ts";

export { derivations, materialTokens, rows, type MaterialRow } from "./base.ts";
export default defineAddon({ name: "@breacan/material", parts: [materialBase, mdSysOutput, materialWebOutput] });
