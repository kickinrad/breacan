// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// One test for "leaves the project", on a path as `path.relative(root, file)` gives it: the folder above, anything under
// it (`../x`), or an absolute path. A name that only starts with two dots (`..x.txt`) is inside.
import { lstat, readlink } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

export const leaves = (at) => /^\.\.([\\/]|$)/.test(at) || isAbsolute(at);

/**
 * Where `target` really is, every link on the way followed, whether or not the end of it exists. A link is read where it
 * stands and its target taken from the link's own folder, so a link to a file that is not there yet (a dangling one) still
 * shows where a write would create it. A path that loops fails.
 */
// shortcut: the link walk handles POSIX paths; Breacán runs on Linux and macOS. Upgrade when Windows is supported.
export const realLocation = async (target) => {
  const parts = resolve(target).split(sep).filter(Boolean);
  let current = sep;
  let hops = 0;
  while (parts.length) {
    const next = join(current, parts.shift());
    let found;
    try { found = await lstat(next); }
    catch (error) {
      // Nothing is there, so nothing below it is a link: the rest of the name is as written.
      if (["ENOENT", "ENOTDIR"].includes(error.code)) return join(next, ...parts);
      throw error;
    }
    if (!found.isSymbolicLink()) { current = next; continue; }
    if (++hops > 40) throw Object.assign(new Error(`${target} loops through links`), { code: "ELOOP" });
    parts.unshift(...resolve(current, await readlink(next)).split(sep).filter(Boolean));
    current = sep;
  }
  return current;
};

/**
 * `target`'s real location, refused when a link on the way (a folder, or the file itself) leads out of `realRoot`, the
 * project's own real path. `what` starts the message, naming the path. A build holds every path to it before it writes
 * or removes anything.
 */
export const realInside = async (realRoot, target, what) => {
  const real = await realLocation(target);
  if (leaves(relative(realRoot, real))) throw new Error(`${what}, which leads outside the project through a link`);
  return real;
};
