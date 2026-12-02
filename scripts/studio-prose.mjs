// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Fails when studio's visible text has a prose error. It starts studio on the test fixture and on the Tokyo kit, opens
// each page the navigator lists (and the Library's pages, one component with its inspector open), and pipes the page's text through
// `prose check` as the docs/guide type. Off CI it skips with one line when the prose tool or Chrome is missing, as the
// hook does for contributors; on CI (CI is set) a missing one fails.
import { launch, stop, project, studio, open, tokyo } from "../packages/studio/test/harness.ts";

const ci = Boolean(process.env.CI);
const missing = (what) => {
  console.log(`studio-prose: ${ci ? "failed" : "skipped"}, ${what} is not installed`);
  process.exit(ci ? 1 : 0);
};

const prose = Bun.which("prose") ?? `${process.env.HOME}/projects/markets/core/plugins/prose/bin/prose`;
if (!(await Bun.file(prose).exists())) missing("the prose tool");

let failed = false;
try {
  try { await launch(); } catch (error) {
    if (!String(error.message).startsWith("Chrome not found")) throw error;
    missing("Chrome");
  }
  for (const [label, dir] of [["fixture", project()], ["tokyo-material", tokyo()]]) {
    const { url } = await studio(dir);
    const first = await open(url);
    const links = await first.$$eval("#navigator a[data-view]", (list) => list.map((each) => each.getAttribute("href")));
    await first.close();
    // The Library's pages sit in its own panel: a component with its inspector open, a screen and a preview.
    const routes = [...new Set([...links, "#view=component&name=button&part=root", "#view=screen&name=settings", "#view=preview&name=material.elevation"])];
    for (const route of routes) {
      const page = await open(`${url}${route}`);
      await page.waitForTimeout(500);
      // innerText leaves out the frames, which draw the theme's own sample screens, not studio's text.
      const text = (await page.evaluate(() => document.body.innerText)).replace(/\n+/g, "\n\n");
      await page.close();
      const run = Bun.spawnSync([prose, "check", "-", "--type", "docs/guide"], { stdin: new TextEncoder().encode(text) });
      const out = `${run.stdout}${run.stderr}`.trim();
      if (run.exitCode !== 0) failed = true;
      if (out.split("\n").some((line) => /:(error|warning):/.test(line)) || run.exitCode !== 0) console.log(`${label} ${route}\n${out}\n`);
    }
  }
} finally {
  await stop();
}
process.exit(failed ? 1 : 0);
