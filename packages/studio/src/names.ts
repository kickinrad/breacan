// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import type { Platform } from "breacan";

import { LANGUAGES, languageName } from "breacan/guidance";

// What studio calls each design system a theme can stand on or a platform can follow, by its base's name: the core's table,
// which DESIGN.md names its foundation from too.
export { LANGUAGES, languageName };

/**
 * What studio calls the system a theme or a platform follows: its name, or "Default" for Breacán's own foundation (the
 * `breacan` or `neutral` base), which is no system. The header, the Theme page, each Preview column and each value's
 * source all say it this way.
 */
export const followedName = (base: string) => (LANGUAGES[base] === LANGUAGES.breacan ? "Default" : languageName(base));

/** What studio calls the project's own side of a value: the theme's name, or "This theme" when theme.toml states none. */
export const themeLabel = (name?: string) => name ?? "This theme";

/** What studio calls each platform. */
export const PLATFORM_NAMES: Record<Platform, string> = { web: "Web", ios: "iOS", android: "Android" };
