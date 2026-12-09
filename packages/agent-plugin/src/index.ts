// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Retired: each coding agent is its own addon, @breacan/claude, @breacan/codex and @breacan/agy. This package stays so a
// project that still lists it, or a kit on the rolling preview, gets the core's upgrade message, which names the
// imports to write: the core refuses a config that lists an addon of this name. It has no parts.
import { defineAddon } from "breacan";

/** A marker the core refuses, naming @breacan/claude, @breacan/codex and @breacan/agy. */
export default defineAddon({ name: "@breacan/agent-plugin", parts: [] });
