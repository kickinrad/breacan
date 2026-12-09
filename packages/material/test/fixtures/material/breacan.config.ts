// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import material from "@breacan/material";
import { defineConfig } from "breacan";
import dtcg from "breacan/dtcg";
import web from "breacan/web";

export default defineConfig({ addons: [web, dtcg, material] });
