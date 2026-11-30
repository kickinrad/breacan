// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// One test for "leaves the project", on a path as `path.relative(root, file)` gives it: the folder above, anything under
// it (`../x`), or an absolute path. A name that only starts with two dots (`..x.txt`) is inside.
import { isAbsolute } from "node:path";

export const leaves = (at) => /^\.\.([\\/]|$)/.test(at) || isAbsolute(at);
