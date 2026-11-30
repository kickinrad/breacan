// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Fails when studio's visible text has a prose error. It starts studio on the test fixture, opens each page the
// navigator lists (and a component with its inspector open), and pipes the page's text through `prose check` as the
// docs/guide type. It skips with one line when the prose tool is missing, as the hook does for contributors and CI.
import { launch, stop, browser, project, studio, open } from "../packages/studio/test/harness.ts";

const prose = Bun.which("prose") ?? `${process.env.HOME}/projects/markets/core/plugins/prose/bin/prose`;
if (!(await Bun.file(prose).exists())) { console.log("studio-prose: skipped, the prose tool is not installed"); process.exit(0); }

let failed = false;
try {
  try { await launch(); } catch (error) {
    if (!String(error.message).startsWith("Chrome not found")) throw error;
    console.log("studio-prose: skipped, Chrome is not installed");
    process.exit(0);
  }
  const { url } = await studio(project());
  const first = await open(url);
  const links = await first.$$eval("#navigator a[data-view]", (list) => list.map((each) => each.getAttribute("href")));
  await first.close();
  const routes = [...new Set([...links, "#view=component&name=button&part=root"])];
  for (const route of routes) {
    const page = await open(`${url}${route}`);
    await page.waitForTimeout(500);
    // innerText leaves out the frames, which draw the theme's own sample screens, not studio's text.
    const text = (await page.evaluate(() => document.body.innerText)).replace(/\n+/g, "\n\n");
    await page.close();
    const run = Bun.spawnSync([prose, "check", "-", "--type", "docs/guide"], { stdin: new TextEncoder().encode(text) });
    const out = `${run.stdout}${run.stderr}`.trim();
    if (run.exitCode !== 0) failed = true;
    if (out.split("\n").some((line) => /:(error|warning):/.test(line)) || run.exitCode !== 0) console.log(`${route}\n${out}\n`);
  }
} finally {
  await stop();
}
process.exit(failed ? 1 : 0);
