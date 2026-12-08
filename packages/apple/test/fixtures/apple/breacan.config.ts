// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import apple from "@breacan/apple";
import { defineConfig } from "breacan";
import web from "breacan/web";

export default defineConfig({ addons: [web, apple], options: { web: { components: false } } });
