<!--
SPDX-FileCopyrightText: 2026 William Tierney

SPDX-License-Identifier: Apache-2.0
-->

# @breacan/mealie

Writes the theme files for [Mealie](https://mealie.io) v3.x: `<path>.env` with its seven colour slots, and `<path>.css`, a full-look overlay for a reverse proxy to inject.

The options name the palette colours: the seven slots, the overlay's own `overlay-<slot>` where it differs, the `stars`, and the five surface layers with the two text colours. A mode's colour is the palette entry named `<mode>-<colour>`, and the modes are `night` (Mealie's dark theme) and `day` (its light one) unless the `dark` and `light` options say otherwise.

Its panel shows Mealie's theme on a sample recipe page in studio, in the mode the header shows: Mealie's dark theme for the `dark` mode and its light one for the `light` mode.
