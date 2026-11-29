// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Fails on a broken relative link in the repo's Markdown: a file that does not exist, or a #heading that the file
// does not hold. It reads only files git tracks, skips the frozen kit fixtures under tests/, and makes no network call.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const files = Bun.spawnSync(["git", "ls-files", "*.md"], { cwd: root }).stdout.toString().split("\n")
  .filter((file) => file && !file.startsWith("tests/") && !file.startsWith("packages/material/test/") && existsSync(join(root, file)));

// GitHub's heading anchor: lowercase, punctuation dropped, spaces to hyphens.
const slug = (heading) => heading.trim().toLowerCase().replace(/`/g, "").replace(/[^\p{L}\p{N} _-]/gu, "").replace(/ /g, "-");
const anchors = (file) => {
  const seen = new Map();
  return new Set([...readFileSync(file, "utf8").replace(/^```[\s\S]*?^```/gm, "").matchAll(/^#{1,6} +(.+?) *#*$/gm)].map(([, heading]) => {
    const base = slug(heading), count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    return count ? `${base}-${count}` : base;
  }));
};

const problems = [];
for (const file of files) {
  const text = readFileSync(join(root, file), "utf8").replace(/^```[\s\S]*?^```/gm, "").replace(/`[^`\n]*`/g, "");
  for (const [, target] of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    const [path, anchor] = target.split("#");
    const to = path ? resolve(dirname(join(root, file)), decodeURI(path)) : join(root, file);
    if (!existsSync(to)) problems.push(`${file}: ${target} does not exist`);
    else if (anchor && to.endsWith(".md") && !anchors(to).has(anchor)) problems.push(`${file}: ${target} has no such heading`);
  }
}
if (problems.length) { console.error(problems.join("\n")); process.exit(1); }
console.log(`${files.length} Markdown files, every relative link resolves`);
