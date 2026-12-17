// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// webScreen() and runtime --addon loading, through the real project loader and drawRead on fixtures.
import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { drawRead } from "../src/build.ts";
import { loadProject } from "../src/project.ts";
import { webScreen } from "../src/web.ts";

const core = join(import.meta.dir, "..");
const material = join(import.meta.dir, "../../material");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const SVG = (fill: string) => `<svg xmlns="http://www.w3.org/2000/svg"><rect fill="${fill}"/></svg>\n`;
const MODES = `[modes]\ndefault = "day"\nscheme = "light"\n\n[modes.night]\nscheme = "dark"\nmedia = "(prefers-color-scheme: dark)"\n`;

const project = (files: Record<string, string>) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-web-screen-"));
  dirs.push(dir);
  mkdirSync(join(dir, "node_modules/@breacan"), { recursive: true });
  symlinkSync(core, join(dir, "node_modules/breacan"));
  symlinkSync(material, join(dir, "node_modules/@breacan/material"));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  return dir;
};

test("webScreen wraps HTML/CSS with Web stylesheets, extracts anatomy and tracks reads", async () => {
  const dir = project({
    "theme.toml": `name = "harbour"\nfoundation = "material"\n${MODES}`,
    "breacan.config.ts": `import { defineAddon, defineConfig } from "breacan";
import web, { webScreen } from "breacan/web";
import material from "@breacan/material";
const app = defineAddon({
  name: "app-screens",
  own: true,
  parts: [],
  screens: [
    webScreen({
      name: "home",
      title: "Home",
      viewport: "desktop",
      html: "design/screens/home.html",
      css: ["design/screens/shared.css", "design/screens/home.css"],
    }),
  ],
});
export default defineConfig({
  addons: [material, web, app],
  options: { web: { stylesheet: "harbour.css" } },
});
`,
    "design/screens/home.html": '<article class="bc-card" data-component="card" data-variant="" data-state=""><h3 class="bc-card__headline">Hello</h3></article>',
    "design/screens/shared.css": "body { margin: 0; }",
    "design/screens/home.css": ".bc-card { padding: 16px; }",
  });

  const loaded = await loadProject(dir);
  const { page, reads } = await drawRead(loaded, "screen", "home", "night");

  expect(page.html).toContain('<html lang="en" data-theme="night">');
  expect(page.html).toContain("<title>Home</title>");
  expect(page.html).toContain('<link rel="stylesheet" href="harbour.css">');
  expect(page.html).toContain('<link rel="stylesheet" href="md-sys.css">');
  expect(page.html).toContain('<link rel="stylesheet" href="components.css">');
  // Cascade order: stylesheet -> system webFiles -> components.css
  expect(page.html.indexOf("harbour.css")).toBeLessThan(page.html.indexOf("md-sys.css"));
  expect(page.html.indexOf("md-sys.css")).toBeLessThan(page.html.indexOf("components.css"));
  expect(page.html).toContain("body { margin: 0; }");
  expect(page.html).toContain(".bc-card { padding: 16px; }");
  expect(page.files?.map((f) => f.path)).toEqual(expect.arrayContaining(["harbour.css", "md-sys.css", "components.css"]));
  expect(Object.keys(page.anatomy ?? {})).toEqual(["card"]);
  expect(reads).toEqual(expect.arrayContaining(["design/screens/home.html", "design/screens/shared.css", "design/screens/home.css"]));
});

test("webScreen supports html loader, extra files, omitted anatomy and inherited kit-package assets", async () => {
  const pkg = mkdtempSync(join(tmpdir(), "breacan-kit-assets-"));
  dirs.push(pkg);
  mkdirSync(join(pkg, "design/assets"), { recursive: true });
  writeFileSync(join(pkg, "package.json"), JSON.stringify({ name: "kit-brand", exports: { "./theme.toml": "./design/theme.toml" } }));
  writeFileSync(join(pkg, "design/theme.toml"), `name = "kit-brand"
[assets]
mark = { path = "assets/mark-day.svg", alt = "Kit Mark" }
"texture.grain" = { path = "assets/grain.jpg", tile = true }
${MODES}[modes.night.assets]
mark = "assets/mark-night.svg"
`);
  writeFileSync(join(pkg, "design/assets/mark-day.svg"), SVG("white"));
  writeFileSync(join(pkg, "design/assets/mark-night.svg"), SVG("black"));
  writeFileSync(join(pkg, "design/assets/grain.jpg"), "grain-binary");

  const dir = project({
    "theme.toml": 'name = "consumer"\ntheme = "kit-brand"\n',
    "breacan.config.ts": `import { defineAddon, defineConfig } from "breacan";
import web, { webScreen } from "breacan/web";
const app = defineAddon({
  name: "consumer-screens",
  own: true,
  parts: [],
  screens: [
    webScreen({
      name: "mapped",
      title: "Mapped",
      html: ({ mode }) => \`<img src="{{mark.src}}" alt="{{mark.alt}}" data-mode="\${mode.name}">\`,
      css: "design/screen.css",
      assets: { mark: "mark.svg", "texture.grain": "grain.jpg" },
      files: [{ path: "extra.txt", content: "ok" }],
    }),
    webScreen({
      name: "all-assets",
      title: "All",
      html: () => '<img src="{{asset.mark.src}}" alt="{{asset.mark.alt}}">',
      assets: true,
    }),
  ],
});
export default defineConfig({ addons: [web, app] });
`,
    "design/screen.css": "body { background-image: url({{texture.grain.src}}); }",
  });
  symlinkSync(pkg, join(dir, "node_modules/kit-brand"));

  const loaded = await loadProject(dir);
  const mappedDay = await drawRead(loaded, "screen", "mapped", "day");
  expect(mappedDay.page.html).toContain('<img src="mark-day.svg" alt="Kit Mark" data-mode="day">');
  expect(mappedDay.page.html).toContain("background-image: url(grain.jpg);");
  expect(mappedDay.page.anatomy).toBeUndefined();
  expect(mappedDay.page.files?.map((f) => f.path)).toEqual(expect.arrayContaining(["mark-day.svg", "mark-night.svg", "grain.jpg", "extra.txt"]));

  const mappedNight = await drawRead(loaded, "screen", "mapped", "night");
  expect(mappedNight.page.html).toContain('<img src="mark-night.svg" alt="Kit Mark" data-mode="night">');

  const allNight = await drawRead(loaded, "screen", "all-assets", "night");
  expect(allNight.page.html).toContain('<img src="assets/mark-night.svg" alt="Kit Mark">');
  expect(allNight.page.files?.map((f) => f.path)).toEqual(expect.arrayContaining(["assets/mark-day.svg", "assets/mark-night.svg", "assets/texture.grain.jpg"]));
});

test("webScreen resolves relative paths from root and records them for live watching", async () => {
  const external = mkdtempSync(join(tmpdir(), "breacan-ext-app-"));
  dirs.push(external);
  mkdirSync(join(external, "design/screens"), { recursive: true });
  mkdirSync(join(external, "node_modules"), { recursive: true });
  symlinkSync(core, join(external, "node_modules/breacan"));
  writeFileSync(join(external, "design/screens/dash.html"), '<section class="dash">External Dash</section>');
  writeFileSync(join(external, "design/screens/dash.css"), ".dash { color: var(--color-text-default); }");
  writeFileSync(join(external, "design/addon.ts"), `import { resolve } from "node:path";
import { defineAddon } from "breacan";
import { webScreen } from "breacan/web";
export default defineAddon({
  name: "external-app",
  own: true,
  parts: [],
  screens: [
    webScreen({
      name: "dash",
      title: "External Dash",
      viewport: "desktop",
      root: resolve(import.meta.dirname, ".."),
      html: "design/screens/dash.html",
      css: "design/screens/dash.css",
    }),
  ],
});
`);

  const dir = project({
    "theme.toml": 'name = "kit"\n',
    "breacan.config.ts": 'import { defineConfig } from "breacan";\nimport web from "breacan/web";\nexport default defineConfig({ addons: [web] });\n',
  });

  const loaded = await loadProject(dir, undefined, [join(external, "design/addon.ts")]);
  const { page, reads } = await drawRead(loaded, "screen", "dash", undefined);
  expect(page.html).toContain("External Dash");
  expect(page.html).toContain(".dash { color: var(--color-text-default); }");
  expect(reads).toEqual(expect.arrayContaining([
    join(external, "design/screens/dash.html"),
    join(external, "design/screens/dash.css"),
  ]));
});

describe("webScreen and --addon failure paths", () => {
  test("webScreen rejects invalid options immediately", () => {
    expect(() => webScreen({ name: "", title: "T", html: "a.html" })).toThrow("name must be a non-empty string");
    expect(() => webScreen({ name: "s", title: " ", html: "a.html" })).toThrow("title must be a non-empty string");
    expect(() => webScreen({ name: "s", title: "T", html: "" })).toThrow("html must be a file path or a function");
    expect(() => webScreen({ name: "s", title: "T", html: "a.html", css: [""] })).toThrow("css must be a file path or a list of file paths");
    expect(() => webScreen({ name: "s", title: "T", html: "a.html", root: "" })).toThrow("root must be a non-empty directory path");
    expect(() => webScreen({ name: "s", title: "T", html: "a.html", assets: { mark: "../escape.svg" } })).toThrow("must be a relative file path");
    expect(() => webScreen({ name: "s", title: "T", html: "a.html", assets: { mark: "/abs.svg" } })).toThrow("must be a relative file path");
  });

  test("webScreen fails clearly when Web output is missing", async () => {
    const dir = project({
      "theme.toml": 'name = "no-web"\n',
      "breacan.config.ts": `import { defineAddon, defineConfig } from "breacan";
import { webScreen } from "breacan/web";
const app = defineAddon({ name: "app", own: true, parts: [], screens: [webScreen({ name: "home", title: "Home", html: () => "<p>hi</p>" })] });
export default defineConfig({ addons: [app] });
`,
    });
    const loaded = await loadProject(dir);
    await expect(drawRead(loaded, "screen", "home", undefined)).rejects.toThrow('screen "home" reads the Web output\'s stylesheet');
  });

  test("webScreen fails clearly when a requested asset key is missing", async () => {
    const dir = project({
      "theme.toml": 'name = "no-mark"\n',
      "breacan.config.ts": `import { defineAddon, defineConfig } from "breacan";
import web, { webScreen } from "breacan/web";
const app = defineAddon({ name: "app", own: true, parts: [], screens: [webScreen({ name: "home", title: "Home", html: () => "<p>hi</p>", assets: { mark: "mark.svg" } })] });
export default defineConfig({ addons: [web, app] });
`,
    });
    const loaded = await loadProject(dir);
    await expect(drawRead(loaded, "screen", "home", undefined)).rejects.toThrow('webScreen "home": theme.toml\'s [assets] names no "mark"');
  });

  test("loadProject rejects missing, invalid, or mismatched --addon modules", async () => {
    const dir = project({
      "theme.toml": 'name = "kit"\n',
      "breacan.config.ts": 'import { defineConfig } from "breacan";\nexport default defineConfig({ addons: [] });\n',
      "bad-export.ts": "export default { nope: true };\n",
      "bad-contract.ts": 'export default { name: "old", contract: 1, parts: [] };\n',
    });
    await expect(loadProject(dir, undefined, ["./missing.ts"])).rejects.toThrow("--addon ./missing.ts: file not found");
    await expect(loadProject(dir, undefined, ["./bad-export.ts"])).rejects.toThrow("--addon ./bad-export.ts must export default defineAddon");
    await expect(loadProject(dir, undefined, ["./bad-contract.ts"])).rejects.toThrow("old is written for addon contract 1");
  });
});
