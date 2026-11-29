// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// A stand-in for a platform addon's renderer, installed in the studio test's fixture as @breacan/material and
// @breacan/apple until their renderers land (tasks 13 and 14). It draws with the web renderer, through the same
// interface: a module that exports page({ name, variables, components, modes }).
export { page } from "breacan/web";
