// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// One test for "leaves the project", on a path as `path.relative(root, file)` gives it: the folder above, anything under
// it (`../x`), or an absolute path. A name that only starts with two dots (`..x.txt`) is inside.
import { realpath, readlink } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";

export const leaves = (at) => /^\.\.([\\/]|$)/.test(at) || isAbsolute(at);

/**
 * Whether a written path holds a `..` segment. One that does not reaches, through the filesystem, the place its name
 * reads as, links aside; one that does may not (`link/..` is beside the link's target), so a build refuses it.
 */
export const climbs = (path) => path.split(/[\\/]/).includes("..");

/**
 * Where `target`, an absolute path, really is: the platform's real path of the deepest part of it that exists, then the
 * rest of the name as written. A link that leads to nothing yet is followed, so a write that would create its target is
 * held to that place. A path that loops through links fails, naming it.
 */
export const realDestination = async (target) => {
  const rest = [];
  for (let at = target; ; at = dirname(at)) {
    try { return join(await realpath(at), ...rest); }
    catch (error) {
      if (error.code === "ELOOP") throw new Error(`${target} loops through links`, { cause: error });
      if (!["ENOENT", "ENOTDIR"].includes(error.code)) throw error;
    }
    // A link to nothing yet: its text is read from its real folder and left as written, never normalised, so the next
    // pass's realpath reads each `..` in it where the filesystem leads (`hop/..` beside hop's target, not beside hop).
    const link = await readlink(at).catch(() => undefined);
    if (link !== undefined) return realDestination([isAbsolute(link) ? link : `${await realpath(dirname(at))}${sep}${link}`, ...rest].join(sep));
    rest.unshift(basename(at));
  }
};

/**
 * `target`'s real destination, refused when it lies outside `realRoot`, the project's own real path. `what` starts the
 * message, naming the path. A build holds every path to it before it writes or removes anything.
 */
export const realInside = async (realRoot, target, what) => {
  const real = await realDestination(target);
  if (leaves(relative(realRoot, real))) throw new Error(`${what}, which leads outside the project through a link`);
  return real;
};
