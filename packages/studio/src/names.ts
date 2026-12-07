// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import type { Platform } from "breacan";

// What studio calls each design language a theme can stand on or be adapted to, by its base's name: the core's table,
// which DESIGN.md names its foundation from too. Breacán's own foundation is the `neutral` base, so both names read as Breacán.
export { LANGUAGES, languageName } from "breacan/guidance";

/** What studio calls the project's own side of a value: the theme's name, or "This theme" when theme.toml states none. */
export const themeLabel = (name?: string) => name ?? "This theme";

/** What studio calls each platform. */
export const PLATFORM_NAMES: Record<Platform, string> = { web: "Web", ios: "iOS", android: "Android" };
