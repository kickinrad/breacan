// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// One test for "leaves the project", on a path as `path.relative(root, file)` gives it: the folder above, anything under
// it (`../x`), or an absolute path. A name that only starts with two dots (`..x.txt`) is inside.
import { lstat, readlink } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export const leaves = (at) => /^\.\.([\\/]|$)/.test(at) || isAbsolute(at);

/**
 * Where `target` really is, read in the order the filesystem reads it: each name from `from` (the cwd unless given) or
 * from the top for an absolute path, every link followed where it stands and `..` taken from the real folder reached,
 * so `link/../x` is beside the link's target, not beside the link. A link is read where it stands and its target taken
 * from the link's own folder, so a link to a file that is not there yet (a dangling one) still shows where a write would
 * create it. A path that loops fails.
 */
// shortcut: the link walk handles POSIX paths; Breacán runs on Linux and macOS. Upgrade when Windows is supported.
export const realLocation = async (target, from = process.cwd()) => {
  const names = (path) => path.split(sep).filter((name) => name !== "" && name !== ".");
  const parts = isAbsolute(target) ? names(target) : [...names(resolve(from)), ...names(target)];
  let current = sep;
  let hops = 0;
  while (parts.length) {
    const name = parts.shift();
    if (name === "..") { current = dirname(current); continue; }
    const next = join(current, name);
    let found;
    try { found = await lstat(next); }
    catch (error) {
      // Nothing is there, so nothing below it is a link: the rest of the name is as written.
      if (["ENOENT", "ENOTDIR"].includes(error.code)) return join(next, ...parts);
      throw error;
    }
    if (!found.isSymbolicLink()) { current = next; continue; }
    if (++hops > 40) throw Object.assign(new Error(`${target} loops through links`), { code: "ELOOP" });
    const link = await readlink(next);
    parts.unshift(...(isAbsolute(link) ? names(link) : [...names(current), ...names(link)]));
    current = sep;
  }
  return current;
};

/**
 * `target`'s real location (read from `from`, as `realLocation` reads it), refused when a link on the way (a folder, or
 * the file itself) leads out of `realRoot`, the project's own real path. `what` starts the message, naming the path. A build holds every path to it before it writes
 * or removes anything.
 */
export const realInside = async (realRoot, target, what, from) => {
  const real = await realLocation(target, from);
  if (leaves(relative(realRoot, real))) throw new Error(`${what}, which leads outside the project through a link`);
  return real;
};
