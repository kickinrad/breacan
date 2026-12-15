// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Claude Design's bundle stands alone, in Chrome: on a Material-founded project, a page that links only
// components/bundle.css draws a Material button and field from the --md-sys-* values, leaves no custom property a
// component reads unset, and holds the same role values, the harmonized status colours among them, as a page of the
// Web output's own files. A page without md-sys.css leaves the --md-sys-* values unset, which is why the bundle carries it. Studio's harness gives the
// fixture, the CLI and Chrome.
import { expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "playwright-core";
import { ROLES } from "breacan";
import { SPEC } from "breacan/components";
import { cssVar } from "breacan/css";
import { renderComponent } from "breacan/web";
import { breacan, browser, setup, tokyoKit, unresolved } from "../../studio/test/harness.ts";

setup();

const BUNDLE = "plugins/tokyo-material/claude-design/project/components/bundle.css";
const WEB = "docs/playground";
// A filled button and an outlined field, as an app marks them up.
const MARKUP = ["button", "text-field"].map((name) => renderComponent(name, SPEC.components[name]!.example)).join("\n");
const VARIABLES = ROLES.map((role) => cssVar({ segments: role.path.split(".") }));

// Serves the project's files at their paths, and a page that links `sheets` and holds MARKUP.
const serve = (dir: string, sheets: string[]) => {
  const html = `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>proof</title>\n${sheets.map((sheet) => `<link rel="stylesheet" href="/${sheet}">`).join("\n")}\n</head>\n<body>\n${MARKUP}\n</body>\n</html>\n`;
  return Bun.serve({ port: 0, fetch: (request) => {
    const path = decodeURIComponent(new URL(request.url).pathname).slice(1);
    if (path === "proof.html") return new Response(html, { headers: { "Content-Type": "text/html" } });
    return sheets.includes(path) || path.startsWith(`${WEB}/fonts/`) ? new Response(Bun.file(join(dir, path))) : new Response("Not found", { status: 404 });
  } });
};
// The page, with each request that is not to the local server refused: the bundle's faces are Google Fonts imports,
// which change no colour or corner, and the test stays offline.
const open = async (dir: string, sheets: string[]) => {
  const server = serve(dir, sheets);
  const page = await browser.newPage();
  const missing: string[] = [];
  page.on("response", (response) => { if (!response.ok()) missing.push(response.url()); });
  await page.route("**/*", (route) => (route.request().url().startsWith(server.url.href) ? route.continue() : route.abort()));
  await page.goto(`${server.url}proof.html`);
  return { page, missing, stop: () => { server.stop(); return page.close(); } };
};
// Every role variable's value on the root.
const roles = (page: Page) => page.evaluate((names: string[]) => Object.fromEntries(names.map((name) => [name, getComputedStyle(document.documentElement).getPropertyValue(name).trim()])), VARIABLES);

// Tokyo Material as the kit sets it, at the theme blend, and with Web's blend taking Material's colour, where
// md-sys.css harmonizes the status colours toward the primary (docs/blend.md) and the stylesheet holds them as the theme
// sets them.
for (const [label, blend] of [["at the kit's own blend", undefined], ["with Material's colour", "theme, colour=material"]] as const) test(`${label}, a page linking only Claude Design's bundle draws Material's button and field, every variable set, with the Web page's role values`, async () => {
  const dir = tokyoKit();
  const config = join(dir, "breacan.config.ts");
  if (blend) writeFileSync(config, readFileSync(config, "utf8").replace("paths: {", `platforms: { web: ${JSON.stringify(blend)} },\n  paths: {`));
  const built = breacan(dir, "build");
  expect(built.exitCode, built.out).toBe(0);

  const bundled = await open(dir, [BUNDLE]);
  expect(await bundled.page.evaluate(() => document.styleSheets[0]!.cssRules.length > 0)).toBe(true);
  const drawn = await bundled.page.evaluate(() => {
    const button = document.querySelector<HTMLElement>('[data-component="button"][data-variant]')!;
    // What a --md-sys-* value computes to, read through an element that takes it.
    const probe = (property: string, name: string) => {
      const each = document.createElement("div");
      each.style.setProperty(property, `var(${name})`);
      document.body.append(each);
      const value = getComputedStyle(each).getPropertyValue(property);
      each.remove();
      return value;
    };
    const style = getComputedStyle(button);
    // Only Material's layer places the outlined field's label on its top border, over an 8px notch.
    const field = document.querySelector<HTMLElement>('[data-component="text-field"]')!;
    return {
      variant: button.dataset.variant,
      background: style.backgroundColor, color: style.color, radius: style.borderTopLeftRadius,
      primary: probe("background-color", "--md-sys-color-primary"), onPrimary: probe("color", "--md-sys-color-on-primary"), full: probe("border-top-left-radius", "--md-sys-shape-corner-full"),
      labelPosition: getComputedStyle(field.querySelector<HTMLElement>(".bc-text-field__label")!).position, fieldPadding: getComputedStyle(field).paddingTop,
    };
  });
  // Material's filled button: md.comp.filled-button.container-color is md.sys.color.primary, label-text-color is
  // md.sys.color.on-primary, and md.comp.button-small.container-shape-round is md.sys.shape.corner.full (9999px), in
  // the vendored androidx tokens (packages/material/material.tokens.json).
  expect(drawn.variant).toBe("emphasis=filled tone=neutral");
  expect(drawn.primary).toMatch(/^rgb\(/);
  expect(drawn.background).toBe(drawn.primary);
  expect(drawn.color).toBe(drawn.onPrimary);
  expect(drawn.full).toBe("9999px");
  expect(drawn.radius).toBe(drawn.full);
  expect(drawn.labelPosition).toBe("absolute");
  expect(drawn.fieldPadding).toBe("8px");
  // No role, component token or md.sys name the bundle reads is left unset.
  expect(await unresolved(bundled.page.mainFrame())).toEqual([]);
  const fromBundle = await roles(bundled.page);
  expect(bundled.missing).toEqual([]);
  await bundled.stop();

  // The Web output's own files, as an app links them: the same role values, each status colour included.
  const web = await open(dir, [`${WEB}/fonts/fonts.css`, `${WEB}/tokyo-material.css`, `${WEB}/md-sys.css`, `${WEB}/components.css`]);
  const fromWeb = await roles(web.page);
  expect(web.missing).toEqual([]);
  await web.stop();
  const status = Object.keys(fromWeb).filter((name) => /^--color-(on-)?status-/.test(name));
  expect(status.length).toBeGreaterThan(0);
  for (const name of status) expect(fromWeb[name], name).toMatch(/^#|^rgb/);
  expect(fromBundle).toEqual(fromWeb);

  // Without md-sys.css a page holds the stylesheet's status colours: where Web takes Material's colour they are not
  // the harmonized ones, so a bundle without the file would not match the Web page.
  const bare = await open(dir, [`${WEB}/tokyo-material.css`, `${WEB}/components.css`]);
  const fromBare = await roles(bare.page);
  await bare.stop();
  const unharmonized = status.filter((name) => fromBare[name] !== fromWeb[name]);
  if (blend) expect(unharmonized).toContain("--color-status-danger-default");
  else expect(unharmonized).toEqual([]);
});
