// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The material addon: one part, the `material` base, Material 3 as a design system. It carries Material's baseline as
// the core's roles, its component tokens, its guidance, a renderer that draws the component spec as Material 3 in
// studio, and the files a platform that follows Material gets from the outputs that write there: components.css and
// md-sys.css from the Web output, md-sys.tokens.json from the DTCG output. `addons: [material]` in breacan.config.ts,
// then `foundation = "material"` in theme.toml.
import { defineAddon } from "breacan";
import { materialBase } from "./base.ts";

export { derivations, materialTokens, rows, type MaterialRow } from "./base.ts";
export default defineAddon({ name: "@breacan/material", parts: [materialBase] });
