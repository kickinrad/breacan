// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The apple base's guidance, in the format of a kit's notes.md (`breacan/guidance`): DESIGN.md and studio show it for a
// theme that stands on Apple. Addresses are written out, since studio shows the text without reading Markdown links.
export const GUIDANCE = `Answer a design question from Apple's current Human Interface Guidelines, not from memory. Cite the guideline page beside each Apple value you report, and say which choices are your own. For a native control, use the platform's API before a static design token.

## Colour use

Check system colours and their dynamic API names in https://developer.apple.com/design/human-interface-guidelines/color

## Type

Check SF Pro and the Dynamic Type sizes in https://developer.apple.com/design/human-interface-guidelines/typography

Breacán's Apple text sizes are Dynamic Type's default (Large). React Native scales text with the user's setting at runtime.

## Layout

Check control size and spacing in https://developer.apple.com/design/human-interface-guidelines/accessibility

## Shape

Apple publishes no fixed corner scale or elevation scale. Breacán's Apple corner sizes are its own choice, and its Apple values keep Breacán's plain elevation. Check depth in https://developer.apple.com/design/human-interface-guidelines/materials

## Components

- Icons are SF Symbols: https://developer.apple.com/design/human-interface-guidelines/sf-symbols
- Check toolbars in https://developer.apple.com/design/human-interface-guidelines/toolbars
- Check tab bars in https://developer.apple.com/design/human-interface-guidelines/tab-bars
- Check sheets in https://developer.apple.com/design/human-interface-guidelines/sheets

## Motion

Apple publishes no fixed duration scale. Breacán's Apple values keep Breacán's plain motion.
`;
