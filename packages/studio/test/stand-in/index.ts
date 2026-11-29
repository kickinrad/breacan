// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// A stand-in for the platform addons' renderers until tasks 13 and 14 merge: an addon with the outputs `material` and
// `apple`, each writing nothing and drawing its page with the web renderer's own `render`, through the core's
// renderer contract.
import { defineAddon, defineOutput, type OutputPart } from "breacan";
import web from "breacan/web";

const draw = (web.parts[0] as OutputPart).render!;
export default defineAddon({
  name: "@breacan/stand-in",
  parts: ["material", "apple"].map((name) => defineOutput({ name, write: () => [], render: draw })),
});
