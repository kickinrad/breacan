// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// One test for "leaves the project", on a path as `path.relative(root, file)` gives it: the folder above, anything under
// it (`../x`), or an absolute path. A name that only starts with two dots (`..x.txt`) is inside.
import { realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative } from "node:path";

export const leaves = (at) => /^\.\.([\\/]|$)/.test(at) || isAbsolute(at);

/**
 * Where `target` really is, links followed: its own real path when it exists, else the real path of its nearest folder
 * that does, with the rest of the name after it. So a file to be written under a link that leads out shows where it lands.
 */
export const realLocation = async (target) => {
  for (let dir = target; ; dir = dirname(dir)) {
    try { return join(await realpath(dir), relative(dir, target)); }
    catch (error) { if (!["ENOENT", "ENOTDIR"].includes(error.code) || dirname(dir) === dir) throw error; }
  }
};
