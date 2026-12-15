// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The one way a file is replaced whole: theme.toml, breacan.config.ts and the receipt.
import { chmod, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

/**
 * Replaces `real`, a path with no link left to follow, keeping its mode: the bytes go to a new file beside it, which
 * takes its place, so a crash or a failed write never leaves it empty or half written. A link or a file already at the
 * temporary path is refused, never written through.
 */
export const replaceFile = async (real: string, content: string | Uint8Array) => {
  const temporary = join(dirname(real), `.${basename(real)}.${process.pid}.tmp`);
  const held = await stat(real).catch((error: NodeJS.ErrnoException) => { if (error.code === "ENOENT") return undefined; throw error; });
  try {
    await writeFile(temporary, content, { flag: "wx" });
    // Set after the write, since the umask narrows a mode given at creation.
    if (held) await chmod(temporary, held.mode & 0o7777);
    await rename(temporary, real);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") await rm(temporary, { force: true });
    throw error;
  }
};
