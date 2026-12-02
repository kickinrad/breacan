// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// What studio calls each design language a theme can stand on or be adapted to, by its base's name. Breacán's own
// foundation is the `neutral` base, so both names read as Breacán. A base this table does not know shows by its name.
// shortcut: studio names the built-in bases only, upgrade when a base part carries a title of its own.
export const LANGUAGES: Record<string, string> = { breacan: "Breacán", neutral: "Breacán", material: "Material 3", apple: "Apple" };

export const languageName = (base: string) => LANGUAGES[base] ?? base;

/** What studio calls the project's own side of a value: the theme's name, or "This theme" when theme.toml states none. */
export const themeLabel = (name?: string) => (!name || name === "theme" ? "This theme" : name);
