// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// Design systems apart from outputs, and a project's own addon with no output: a system's base draws a platform and
// gives its layers with no output of its addon installed, and an own addon lists screens, panels, checks, rules and
// actions with none. Each runs through the real CLI on a project in a temp folder.
import { afterAll, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const core = join(import.meta.dir, "..");
const dirs: string[] = [];
afterAll(() => { for (const dir of dirs) rmSync(dir, { recursive: true, force: true }); });

const THEME = 'name = "p"\n\n[roles]\nspace.md = "99px"\n';
// `fruit`, a design system whose addon has a base and nothing else: the default for iOS, with its own renderer for
// iOS and its own web layer and files. `HOOKS` replaces the hooks, so a test can break one. `app` is the project's own
// output, on Web and iOS, which writes whatever the system's layers give it, so the layers run in a real build.
const FRUIT = (hooks = `
    webLayer: ({ platform }) => \`/* fruit layer for \${platform} */\`,
    webFiles: () => [{ path: "fruit-sys.css", content: ":root { --fruit: 1; }" }],
    dtcgFiles: () => [{ path: "fruit.tokens.json", content: "{}" }],`, render = `render: (context) => {
      const page = renderTartan(context);
      return { ...page, html: page.html.replace("<body", \`<body data-drawn-by="fruit" data-platform="\${context.platform}"\`) };
    },`) => `import { defineAddon, defineBase } from "breacan";
import { renderTartan } from "breacan/web";
export default defineAddon({ name: "fruit-system", parts: [
  defineBase({
    name: "fruit", base: "tartan", system: true, defaultFor: ["ios"], draws: ["ios"],
    tokens: () => ({ tokens: { space: { $type: "dimension", md: { $value: { value: 11, unit: "px" } } } } }),
    ${render}${hooks}
  }),
] });
`;
const APP = `import { defineAddon, defineCommand, defineOutput } from "breacan";
export default defineAddon({ name: "app", own: true, parts: [
  defineOutput({ name: "app", platforms: ["web", "ios"], write: async ({ layer }) => {
    const web = layer("web");
    return [
      { path: "app/layer.css", content: await web.webLayer() },
      ...(await web.webFiles()).map((file) => ({ ...file, path: \`app/web/\${file.path}\` })),
      ...(await web.dtcgFiles()).map((file) => ({ ...file, path: \`app/dtcg/\${file.path}\` })),
    ];
  } }),
  defineCommand({ name: "probe", summary: "s", run: async ({ args, render, renderers, drawer, outputs, rules }) => {
    const [call, name, platform] = args;
    const out = call === "render" ? await render(name, platform).then((page) => ({ html: page.html }), (error) => ({ error: error.message }))
      : call === "drawer" ? await drawer(name).catch((error) => ({ error: error.message }))
        : call === "outputs" ? (await outputs()).map((each) => [each.name, each.addon])
          : call === "rules" ? rules().map((rule) => rule.name)
            : renderers();
    console.log(JSON.stringify(out));
  } }),
] });
`;
const project = ({ fruit = FRUIT(), app = APP, config = "addons: [fruit, app]" }: { fruit?: string; app?: string; config?: string } = {}) => {
  const dir = mkdtempSync(join(tmpdir(), "breacan-systems-"));
  dirs.push(dir);
  mkdirSync(join(dir, "node_modules"));
  symlinkSync(core, join(dir, "node_modules/breacan"));
  writeFileSync(join(dir, "theme.toml"), THEME);
  writeFileSync(join(dir, "fruit.ts"), fruit);
  writeFileSync(join(dir, "app.ts"), app);
  writeFileSync(join(dir, "breacan.config.ts"), `import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport fruit from "./fruit.ts";\nimport app from "./app.ts";\nexport default defineConfig({ ${config} });\n`);
  return dir;
};
const breacan = (dir: string, ...args: string[]) => {
  // A run that never returns (a hook that waits on itself) is killed, so the test fails rather than hangs.
  const { exitCode, stdout, stderr } = Bun.spawnSync(["bun", join(core, "bin/breacan.mjs"), ...args], { cwd: dir, timeout: 60_000 });
  return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
};
const probe = (dir: string, ...args: string[]) => JSON.parse(breacan(dir, "probe", ...args).stdout);
const read = (dir: string, file: string) => readFileSync(join(dir, file), "utf8");

// APP with no output: its probe command alone.
const PROBE = APP.replace(/  defineOutput\(\{[\s\S]*?\n  \} \}\),\n/, "");

test("a system's base draws a platform that only the config switched on, with zero outputs", () => {
  const dir = project({ app: PROBE, config: 'addons: [fruit, app], platforms: { ios: "branded", web: "theme" }' });
  expect(breacan(dir, "build").stderr).toBe("");
  // Tartan's renderer is the core's own and comes first; fruit's is its base's. Neither is an output.
  expect(probe(dir, "renderers")).toEqual(["tartan", "fruit"]);
  expect(probe(dir, "outputs")).toEqual([]);
  // iOS follows fruit, its default, so fruit's renderer draws it; Web follows Tartan, whose renderer draws it.
  expect(probe(dir, "drawer", "ios")).toBe("fruit");
  expect(probe(dir, "drawer", "web")).toBe("tartan");
  const page = probe(dir, "render", "fruit", "ios").html;
  expect(page).toContain('data-drawn-by="fruit" data-platform="ios"');
  // In iOS's family at its branded blend: fruit's spacing, not the theme's.
  expect(page).toContain("--space-md: 11px;");
  // With no platform named, it draws the first it draws that is on.
  expect(probe(dir, "render", "fruit").html).toBe(page);
  expect(probe(dir, "render", "tartan", "web").html).toContain("--space-md: 99px;");
  // A platform it does not draw, or one that is off, fails by name.
  expect(probe(dir, "render", "fruit", "web").error).toBe('the renderer of the system "fruit" does not draw web (it draws: ios)');
  expect(probe(dir, "render", "fruit", "android").error).toBe("android is not on here: no output runs on it and breacan.config.ts does not name it, or breacan.config.ts switches it off");
  expect(probe(dir, "render", "nope").error).toBe('there is no renderer "nope" (renderers: tartan, fruit)');
});

test("a system's renderer that draws no platform that is on, throws, breaks the page contract or asks for an output fails, naming the system", () => {
  const off = project({ config: 'addons: [fruit, app], platforms: { ios: false }' });
  expect(probe(off, "render", "fruit").error).toBe('the renderer of the system "fruit" draws ios, and none of them is on here');
  const throws = project({ fruit: FRUIT(undefined, 'render: () => { throw new Error("no ink"); },') });
  expect(probe(throws, "render", "fruit", "ios").error).toBe('the renderer of the system "fruit" failed: no ink');
  const bare = project({ fruit: FRUIT(undefined, 'render: () => ({ html: "<p>x</p>", anatomy: {} }),') });
  expect(probe(bare, "render", "fruit", "ios").error).toBe('the renderer of the system "fruit" gives no selector for button\'s root in its anatomy table');
  const asks = project({ fruit: FRUIT(undefined, 'render: ({ output }) => output("app"),') });
  expect(probe(asks, "render", "fruit", "ios").error).toBe('the renderer of the system "fruit" failed: the system fruit asks for the output "app": a design system\'s renderer and layers cannot ask for an output');
  const layers = project({ fruit: FRUIT(undefined, 'render: ({ layer }) => layer("ios"),') });
  expect(probe(layers, "render", "fruit", "ios").error).toBe('the renderer of the system "fruit" failed: the system fruit asks for layer("ios"): a design system\'s renderer and layers cannot ask for a layer');
  // Web's renderer is Tartan's now: asking for the old name says which to write.
  expect(probe(layers, "render", "web").error).toBe('there is no renderer "web": Tartan draws Web now, so write render("tartan") (renderers: tartan, fruit)');
});

test("an output gets the layers of the system a platform follows, each from the nearest base in its chain that has it", () => {
  // Web follows fruit: its web layer and files are fruit's.
  const dir = project({ config: 'addons: [web, fruit, app], platforms: { web: { follows: "fruit" } }' });
  expect(breacan(dir, "build").stderr).toBe("");
  expect(read(dir, "app/layer.css")).toContain("/* fruit layer for web */");
  expect(read(dir, "src/styles/components.css")).toContain("/* fruit layer for web */");
  expect(read(dir, "app/web/fruit-sys.css")).toContain("--fruit: 1;");
  // The Web output writes the system's web files in its own folder, beside components.css.
  expect(read(dir, "src/styles/fruit-sys.css")).toContain("--fruit: 1;");
  expect(read(dir, "app/dtcg/fruit.tokens.json")).toContain("{}");
  // Web follows Tartan: Tartan's layer, which the web output writes as before, and no files of a system's own.
  const plain = project({ config: "addons: [web, fruit, app]" });
  expect(breacan(plain, "build").stderr).toBe("");
  expect(read(plain, "app/layer.css")).toContain(".bc-button");
  const body = (file: string) => read(plain, file).replace(/^\/\* Generated by [^\n]*\*\/\n/, "");
  expect(body("app/layer.css")).toBe(body("src/styles/components.css"));
  expect(() => read(plain, "app/web/fruit-sys.css")).toThrow();
  expect(() => read(plain, "src/styles/fruit-sys.css")).toThrow();
  // A system with no layer of its own takes Tartan's, the base its chain starts from.
  const bare = project({ fruit: FRUIT(""), config: 'addons: [fruit, app], platforms: { web: { follows: "fruit" } }' });
  expect(breacan(bare, "build").stderr).toBe("");
  expect(read(bare, "app/layer.css")).toContain(".bc-button");
});

test("a layer hook that throws, gives the wrong shape, leaves the output's folder or asks for an output fails the build, naming the system", () => {
  const fails = (hooks: string) => breacan(project({ fruit: FRUIT(hooks), config: 'addons: [fruit, app], platforms: { web: { follows: "fruit" } }' }), "build").stderr;
  expect(fails('webLayer: () => { throw new Error("no paint"); },')).toContain("the webLayer of the system fruit failed: no paint");
  expect(fails("webLayer: () => 42,")).toContain("the webLayer of the system fruit must return the stylesheet's text, not 42");
  expect(fails('webFiles: () => "fruit.css",')).toContain("the webFiles of the system fruit must return a list of { path, content }: path is a string, and content is a string or bytes");
  expect(fails('dtcgFiles: () => [{ path: "../out.json", content: "{}" }],')).toContain('the dtcgFiles of the system fruit gives the path "../out.json", which is not inside the output\'s folder; give a path from it, such as "md-sys.css"');
  // A `..` that a join would make vanish is still refused, before any join reads it.
  expect(fails('webFiles: () => [{ path: "ordinary/../made.txt", content: "" }],')).toContain('the webFiles of the system fruit gives the path "ordinary/../made.txt", which holds ".."; give the path without it');
  expect(fails('webFiles: () => [{ path: "/etc/x.css", content: "" }],')).toContain('the webFiles of the system fruit gives the path "/etc/x.css", which is not inside the output\'s folder');
  // An absolute path is refused even when it lies inside the project, since it names no place in the output's folder.
  expect(fails('webFiles: () => [{ path: process.cwd() + "/inside.css", content: "" }],')).toMatch(/the webFiles of the system fruit gives the path "\/[^"]*\/inside\.css", which is not inside the output's folder/);
  expect(fails('webFiles: () => [{ path: "a/..", content: "" }],')).toContain('the webFiles of the system fruit gives the path "a/..", which is not inside the output\'s folder');
  expect(fails('webFiles: () => [{ path: "./", content: "" }],')).toContain('the webFiles of the system fruit gives the path "./", which is not inside the output\'s folder');
  expect(fails('webFiles: () => [{ path: "sys/", content: "" }],')).toContain('the webFiles of the system fruit gives the path "sys/", which is not inside the output\'s folder');
  // A hook that asks for a layer would ask for itself and never return: it is refused by name.
  expect(fails('webLayer: ({ layer }) => layer("web").webLayer(),')).toContain('the webLayer of the system fruit failed: the system fruit asks for layer("web"): a design system\'s renderer and layers cannot ask for a layer');
  expect(fails('webFiles: ({ output }) => output("app"),')).toContain('the webFiles of the system fruit failed: the system fruit asks for the output "app": a design system\'s renderer and layers cannot ask for an output');
  // A platform that is off has no layer.
  const off = project({ app: APP.replace('const web = layer("web");', 'const web = layer("android");') });
  expect(breacan(off, "build").stderr).toContain('layer("android"): android is not on here: no output runs on it and breacan.config.ts does not name it, or breacan.config.ts switches it off');
  // A standalone system, whose chain never reaches Tartan and which has no layer or renderer of its own, takes Tartan's:
  // here it holds Tartan's values itself.
  const whole = FRUIT("", "").replace('base: "tartan", ', "").replace(' draws: ["ios"],', "")
    .replace(/tokens: \(\) => .*\n/, "tokens: ({ scheme }) => ({ tokens: tartanTokens(scheme) }),\n")
    .replace('import { renderTartan } from "breacan/web";', `import { tartanTokens } from "${join(core, "src/tartan.ts")}";`);
  const alone = project({ fruit: whole, app: APP.replace('const web = layer("web");', 'const web = layer("ios");') });
  expect(breacan(alone, "build").stderr).toBe("");
  expect(read(alone, "app/layer.css")).toContain(".bc-button");
  expect(probe(alone, "drawer", "ios")).toBe("tartan");
});

test("a base's renderer and layers belong to a design system's base, with draws beside render, and a renderer's name is its own", () => {
  const fails = (fruit: string) => breacan(project({ fruit }), "build").stderr;
  expect(fails(FRUIT().replace("system: true, ", "").replace('defaultFor: ["ios"], ', ""))).toContain('fruit-system: the base "fruit" has render, webLayer, webFiles, dtcgFiles, draws, which only a design system\'s base has; set system: true');
  expect(fails(FRUIT().replace(' draws: ["ios"],', ""))).toContain('fruit-system: the base "fruit" has render but no draws; name the platforms its renderer draws, such as draws: ["ios"]');
  expect(fails(FRUIT(undefined, ""))).toContain('fruit-system: the base "fruit" names draws, which only a base with a renderer has; give it render or remove draws');
  expect(fails(FRUIT("webLayer: \"/* css */\","))).toContain('fruit-system: the base "fruit": its webLayer must be a function of its context');
  expect(fails(FRUIT().replace('draws: ["ios"]', 'draws: ["tv"]'))).toContain('fruit-system: the draws of the base "fruit" must list platforms, each once (platforms: web, ios, android), not ["tv"]');
  const twin = FRUIT().replace("  }),\n] });", '  }),\n  defineOutput({ name: "fruit", write: () => [], render: () => ({ html: "", anatomy: {} }) }),\n] });').replace("import { defineAddon, defineBase }", "import { defineAddon, defineBase, defineOutput }");
  expect(fails(twin)).toContain('fruit-system: the base "fruit" and the output "fruit" both have a renderer, and render(name) finds one by its name; keep one');
});

test("a design system's own check gets the blends of the platforms it draws that are on, and a failing one refuses build before it writes, and check", () => {
  // fruit's check fails while dim.txt is there, naming each platform it was given with its blend.
  const checked = FRUIT().replace("    render: (context)", '    checks: [{ name: "dim", run: async ({ platforms, read }) => (await read("dim.txt").then(() => true, () => false)) ? [{ message: "too dim on " + Object.entries(platforms).map(([name, each]) => name + " at " + each.blend).join(", ") }] : [] }],\n    render: (context)');
  const dir = project({ fruit: checked, config: 'addons: [fruit, app], platforms: { ios: "branded" }' });
  expect(breacan(dir, "build").stderr).toBe("");
  const receipt = read(dir, "breacan.receipt.json");
  unlinkSync(join(dir, "app/layer.css"));
  writeFileSync(join(dir, "dim.txt"), "");
  const built = breacan(dir, "build");
  expect(built.exitCode).toBe(1);
  // Web is on too, but fruit draws iOS alone, so its check gets iOS's blend and no other.
  expect(built.stderr).toContain("fruit-system/dim: too dim on ios at branded");
  // Refused before anything is written: the file it removed is not back, and the receipt is the last build's.
  expect(existsSync(join(dir, "app/layer.css"))).toBe(false);
  expect(read(dir, "breacan.receipt.json")).toBe(receipt);
  const checkedRun = breacan(dir, "check");
  expect(checkedRun.exitCode).toBe(1);
  expect(checkedRun.stderr).toContain("fruit-system/dim: too dim on ios at branded");
});

test("a system whose platforms are all off adds nothing to the build, and its family resolves when its renderer is asked", () => {
  // fruit's family does not hold: its black surface puts the theme's text below its contrast floor.
  const broken = FRUIT().replace(/tokens: \(\) => .*\n/, 'tokens: () => ({ tokens: { color: { $type: "color", surface: { default: { $value: "#000000" } } } } }),\n');
  // Its check fails wherever it runs, and it draws iOS alone: with iOS off, neither build nor check runs it.
  const failing = broken.replace("    render: (context)", '    checks: [{ name: "dim", run: () => [{ message: "too dim" }] }],\n    render: (context)');
  const off = project({ fruit: failing, config: "addons: [fruit, app], platforms: { ios: false }" });
  expect(breacan(off, "build").stderr).toBe("");
  expect(breacan(off, "check").exitCode).toBe(0);
  // The same system with iOS on: its check refuses both.
  const on = project({ fruit: failing, config: 'addons: [fruit, app], platforms: { ios: { follows: "tartan" } }' });
  expect(breacan(on, "build").stderr).toContain("fruit-system/dim: too dim");
  expect(breacan(on, "check").stderr).toContain("fruit-system/dim: too dim");
  // iOS is on and follows Tartan, so nothing needs fruit's family until its renderer is asked to draw.
  const elsewhere = project({ fruit: broken, config: 'addons: [fruit, app], platforms: { ios: { follows: "tartan" } }' });
  expect(breacan(elsewhere, "build").stderr).toBe("");
  expect(probe(elsewhere, "render", "fruit", "ios").error).toContain(`the mode "default" of the system fruit does not hold`);
  const drawn = FRUIT(undefined, "render: (context) => { const page = renderTartan(context); return { ...page, html: page.html.replace(\"<body\", `<body data-systems=\"${Object.keys(context.systems).join(\",\")}\"`) }; },");
  const lazy = project({ fruit: drawn, config: 'addons: [fruit, app], platforms: { ios: { follows: "tartan" } }' });
  expect(probe(lazy, "render", "fruit", "ios").html).toContain('data-systems="fruit"');
});

// A project's own addon with no part at all: a screen, a panel, a check, a lint rule and an action, on the addon itself.
const OWN = `import { defineAddon, defineCommand } from "breacan";
const page = (label) => ({ page: ({ mode, platforms }) => ({ html: \`<p>\${label} \${mode.name} \${Object.keys(platforms).join(",")}</p>\` }) });
export default defineAddon({
  name: "my-app", own: true, parts: [],
  screens: [{ name: "home", title: "Home", ...page("home") }],
  panels: [{ name: "notes", title: "Notes", ...page("notes") }, { name: "broken", title: "Broken", page: () => { throw new Error("no page"); } }],
  checks: [{ name: "brand", run: ({ platforms }) => [{ message: \`the brand mark is missing on \${Object.keys(platforms).join(",")}\`, file: "theme.toml" }] }],
  rules: [{ name: "no-red", extensions: [".css"], check: (text) => [...text.matchAll(/red/g)].map((match) => ({ index: match.index, value: "red" })) }],
  actions: [{ name: "wave", summary: "Wave at the theme.", run: () => "waved" }],
});
export const probe = defineAddon({ name: "probe", parts: [defineCommand({ name: "probe", summary: "s", run: async ({ screens, panels, screen, panel, outputs, actions }) => {
  console.log(JSON.stringify({
    screens: screens(), panels: panels(), actions: actions(), outputs: (await outputs()).map((each) => each.addon),
    home: await screen("home"), notes: await panel("notes"),
    errors: await Promise.all([screen("nope"), panel("broken"), screen("home", "dusk")].map((each) => each.then(() => "drew", (error) => error.message))),
  }));
} })] });
`;
const own = (text = OWN) => {
  const dir = project();
  writeFileSync(join(dir, "own.ts"), text);
  writeFileSync(join(dir, "breacan.config.ts"), 'import { defineConfig } from "breacan";\nimport web from "breacan/web";\nimport mine, { probe } from "./own.ts";\nexport default defineConfig({ addons: [web, mine, probe], options: { web: { components: false } } });\n');
  return dir;
};

test("a project's own addon lists a screen, a panel, a check, a rule and an action with no output, and outputs() holds no entry of it", () => {
  const dir = own();
  expect(breacan(dir, "build").stderr).toBe("");
  const out = JSON.parse(breacan(dir, "probe").stdout);
  expect(out.screens).toEqual([{ name: "home", title: "Home", addon: "my-app", own: true }]);
  expect(out.panels).toEqual([{ name: "notes", title: "Notes", addon: "my-app", own: true }, { name: "broken", title: "Broken", addon: "my-app", own: true }]);
  expect(out.actions).toEqual([{ name: "wave", summary: "Wave at the theme.", addon: "my-app", own: true }]);
  // The addon writes nothing, so it adds no output: only the Web output is listed.
  expect(out.outputs).toEqual(["web"]);
  // Its pages get every platform that is on.
  expect(out.home).toEqual({ html: "<p>home default web</p>" });
  expect(out.notes).toEqual({ html: "<p>notes default web</p>" });
  expect(out.errors).toEqual([
    'there is no screen "nope" (screens: home)',
    'the panel "broken" of my-app failed: no page',
    'the screen "home" of my-app was asked for the mode "dusk", which the theme lacks (modes: default)',
  ]);
  // Its check joins breacan check's, its rule breacan lint's, and its action breacan action's.
  const checked = breacan(dir, "check");
  expect(checked.exitCode).toBe(1);
  expect(checked.stderr).toContain("my-app/brand: the brand mark is missing on web");
  writeFileSync(join(dir, "site.css"), "a { color: red; }\n");
  expect(breacan(dir, "lint", "site.css").stdout).toContain("site.css:1: no-red: red");
  expect(breacan(dir, "action", "wave", "--yes").stdout).toBe("ran wave: waved\n");
});

test("only a project's own addon carries screens, panels, checks, rules and actions itself, each well formed and named once", () => {
  const fails = (text: string) => breacan(own(text), "build").stderr;
  expect(fails(OWN.replace("own: true, ", ""))).toContain("my-app carries screens, panels, checks, rules, actions itself, which only a project's own addon (own: true) does; put them on a part");
  expect(fails(OWN.replace('title: "Home", ', ""))).toContain('my-app: each of its screens must be { name, title, page }: name keys it, title names its entry in studio, and page(context) draws it ("home")');
  expect(fails(OWN.replace('screens: [{ name: "home", title: "Home", ...page("home") }]', 'screens: { name: "home" }'))).toContain("my-app: its screens must be a list of { name, title, page }");
  expect(fails(OWN.replace('{ name: "broken"', '{ name: "notes"'))).toContain('my-app: two panels are named "notes", and panel(name) finds one by its name');
  expect(fails(OWN.replace('name: "brand"', 'name: "the brand"'))).toContain('my-app: a check of the addon my-app must be { name, run }, its name letters, digits and "-" ("the brand")');
  expect(fails(OWN.replace('name: "no-red", ', ""))).toContain("my-app: the rules of the addon my-app must be a list of { name, check }");
  expect(fails(OWN.replace('summary: "Wave at the theme.", ', ""))).toContain('my-app: an action of the addon my-app must be { name, summary, run }');
  expect(fails(OWN.replace(/checks: \[.*\],\n/, 'checks: { name: "brand" },\n'))).toContain("my-app: the checks of the addon my-app must be a list of { name, run }");
  expect(fails(OWN.replace(/actions: \[.*\],\n/, 'actions: "wave",\n'))).toContain("my-app: the actions of the addon my-app must be a list of { name, summary, run }");
  // A check or an action of the own addon's that an output already has is refused: its name keys it.
  const output = (field: string) => OWN.replace("parts: [],", `parts: [defineOutput({ name: "site", write: () => [], ${field} })],`).replace("import { defineAddon, defineCommand }", "import { defineAddon, defineCommand, defineOutput }");
  expect(fails(output('checks: [{ name: "brand", run: () => [] }]'))).toContain('my-app has two checks named "brand", and a check\'s name is its problems\' kind, my-app/brand');
  expect(fails(output('actions: [{ name: "wave", summary: "Wave.", run: () => {} }]'))).toContain('my-app has two actions named "wave"');
  const waves = own();
  writeFileSync(join(waves, "late.ts"), 'import { defineAddon, defineOutput } from "breacan";\nexport default defineAddon({ name: "late", parts: [defineOutput({ name: "site", write: () => [], actions: [{ name: "wave", summary: "Wave.", run: () => {} }] })] });\n');
  writeFileSync(join(waves, "breacan.config.ts"), 'import { defineConfig } from "breacan";\nimport mine, { probe } from "./own.ts";\nimport late from "./late.ts";\nexport default defineConfig({ addons: [mine, probe, late] });\n');
  expect(breacan(waves, "build").stderr).toContain('late and my-app both provide an action named "wave"');
  // An own entry takes a name an output's panel already has: panel(name) could not tell them apart.
  const clash = OWN.replace("parts: [],", 'parts: [defineOutput({ name: "notes", write: () => [], panel: { title: "Notes", page: () => ({ html: "" }) } })],').replace("import { defineAddon, defineCommand }", "import { defineAddon, defineCommand, defineOutput }");
  expect(fails(clash)).toContain('my-app: two panels are named "notes", and panel(name) finds one by its name');
  // The same when the own addon comes first and an output's panel follows it.
  const later = own();
  writeFileSync(join(later, "late.ts"), 'import { defineAddon, defineOutput } from "breacan";\nexport default defineAddon({ name: "late", parts: [defineOutput({ name: "notes", write: () => [], panel: { title: "Notes", page: () => ({ html: "" }) } })] });\n');
  writeFileSync(join(later, "breacan.config.ts"), 'import { defineConfig } from "breacan";\nimport mine, { probe } from "./own.ts";\nimport late from "./late.ts";\nexport default defineConfig({ addons: [mine, probe, late] });\n');
  expect(breacan(later, "build").stderr).toContain('late: two panels are named "notes", and panel(name) finds one by its name');
});

// A project's own addon with screens drawn at a size of their own, one marking a card for studio's inspector.
const SCREENS = `import { defineAddon, defineCommand, defineOutput } from "breacan";
const CARD = '<article class="tile" data-component="card" data-variant="" data-state=""><h3 class="tile-title">Lights</h3><p class="tile-note">On</p></article>';
export const anatomy = { card: { root: [{ selector: ".tile" }], headline: [{ selector: ".tile-title" }], supporting: [{ selector: ".tile-note" }] } };
export default defineAddon({
  name: "my-app", own: true,
  parts: [defineOutput({ name: "site", write: () => [], screen: { title: "Site", viewport: "desktop", page: () => ({ html: CARD, anatomy }) } })],
  screens: [
    { name: "tv", title: "Living room", viewport: "tv", page: () => ({ html: CARD, anatomy }) },
    { name: "phone", title: "Phone", viewport: "phone", page: () => ({ html: "<p>phone</p>" }) },
    { name: "tablet", title: "Tablet", viewport: "tablet", page: () => ({ html: "<p>tablet</p>" }) },
    { name: "kiosk", title: "Kiosk", viewport: { width: 1080, height: 1920 }, page: () => ({ html: "<p>kiosk</p>" }) },
    { name: "plain", title: "Plain", page: () => ({ html: "<p>plain</p>" }) },
  ],
});
export const probe = defineAddon({ name: "probe", parts: [defineCommand({ name: "probe", summary: "s", run: async ({ screens, screen }) => {
  const drawn = await Promise.all(screens().map((each) => screen(each.name).then((page) => page.anatomy ?? null, (error) => error.message)));
  console.log(JSON.stringify({ screens: screens(), drawn }));
} })] });
`;

test("a screen names the size it is drawn at, a preset or a width and height, and screens() lists it without drawing it", () => {
  const dir = own(SCREENS);
  expect(breacan(dir, "build").stderr).toBe("");
  const out = probe(dir);
  expect(out.screens).toEqual([
    { name: "site", title: "Site", addon: "my-app", own: true, viewport: "desktop" },
    { name: "tv", title: "Living room", addon: "my-app", own: true, viewport: "tv" },
    { name: "phone", title: "Phone", addon: "my-app", own: true, viewport: "phone" },
    { name: "tablet", title: "Tablet", addon: "my-app", own: true, viewport: "tablet" },
    { name: "kiosk", title: "Kiosk", addon: "my-app", own: true, viewport: { width: 1080, height: 1920 } },
    { name: "plain", title: "Plain", addon: "my-app", own: true },
  ]);
  // A screen's anatomy table comes back with its page; a screen without one has none.
  const anatomy = { card: { root: [{ selector: ".tile" }], headline: [{ selector: ".tile-title" }], supporting: [{ selector: ".tile-note" }] } };
  expect(out.drawn).toEqual([anatomy, anatomy, null, null, null, null]);
});

test("a viewport that is no preset, or no positive width and height, fails as the project loads, as does one on a panel", () => {
  const fails = (viewport: string) => breacan(own(SCREENS.replace('viewport: "tv"', `viewport: ${viewport}`)), "build").stderr;
  const said = (shown: string) => `my-app: the screen "tv" must name its viewport as one of phone, tablet, desktop, tv, or as { width, height } in px, each a positive number, not ${shown}`;
  expect(fails('"watch"')).toContain(said('"watch"'));
  expect(fails('"TV"')).toContain(said('"TV"'));
  expect(fails("{ width: 0, height: 720 }")).toContain(said('{"width":0,"height":720}'));
  expect(fails("{ width: -1280, height: 720 }")).toContain(said('{"width":-1280,"height":720}'));
  expect(fails("{ width: 1280 }")).toContain(said('{"width":1280}'));
  expect(fails('{ width: "1280", height: 720 }')).toContain(said('{"width":"1280","height":720}'));
  expect(fails("{ width: Infinity, height: 720 }")).toContain(said('{"width":null,"height":720}'));
  expect(fails("{ width: 1280, height: 720, depth: 1 }")).toContain(said('{"width":1280,"height":720,"depth":1}'));
  expect(fails("null")).toContain(said("null"));
  expect(fails("undefined")).toContain(said("undefined"));
  // An output's screen is held to the same rule.
  expect(breacan(own(SCREENS.replace('viewport: "desktop"', 'viewport: "wide"')), "build").stderr).toContain('my-app: the screen "site" must name its viewport as one of phone, tablet, desktop, tv');
  // Only a screen is drawn at a size of its own.
  const panel = SCREENS.replace("screens: [", 'panels: [{ name: "notes", title: "Notes", viewport: "tv", page: () => ({ html: "" }) }],\n  screens: [');
  expect(breacan(own(panel), "build").stderr).toContain('my-app: the panel "notes" has a viewport, which only a screen has; remove it');
});

test("a screen's anatomy table follows a renderer's rules for each component it names, and a broken one fails its draw, naming the screen", () => {
  const drawn = (anatomy: string, html?: string) => {
    let text = SCREENS.replace("page: () => ({ html: CARD, anatomy }) },\n    { name: \"phone\"", `page: () => ({ html: ${html ?? "CARD"}, anatomy: ${anatomy} }) },\n    { name: "phone"`);
    expect(text).not.toBe(SCREENS);
    const dir = own(text);
    return probe(dir).drawn[1];
  };
  const where = 'the screen "tv" of my-app';
  expect(drawn('"card"')).toBe(`${where} returns an anatomy that is not a table: give each component it marks, by name, its parts, each with its selectors (docs/addons.md#screens)`);
  expect(drawn('{ tile: { root: [{ selector: ".tile" }] } }')).toStartWith(`${where} names "tile" in its anatomy table, which is no component (components: button,`);
  expect(drawn("{ card: {} }")).toBe(`${where} gives card no parts in its anatomy table: give each part it draws its selectors`);
  expect(drawn('{ card: { title: [{ selector: ".tile-title" }] } }')).toBe(`${where} names "title" of card in its anatomy table, which is no part of it (parts: root, headline, supporting)`);
  expect(drawn("{ card: { root: [] } }")).toBe(`${where} gives no selector for card's root in its anatomy table`);
  expect(drawn('{ card: { root: [{ selector: ".tile::after" }] } }')).toBe(`${where} gives card's root a selector that is not { selector, pseudo? }: selector finds the element, and pseudo carries the "::" part`);
  expect(drawn('{ card: { root: [".tile"] } }')).toBe(`${where} gives card's root a selector that is not { selector, pseudo? }: selector finds the element, and pseudo carries the "::" part`);
  // Each component it names has a marked instance, and an instance carries both marks.
  expect(drawn('{ card: { root: [{ selector: ".tile" }] }, button: { root: [{ selector: "button" }] } }')).toBe(`${where} names button in its anatomy table but marks no instance of it with data-component, data-variant and data-state (docs/addons.md#screens)`);
  expect(drawn('{ card: { root: [{ selector: ".tile" }] } }', `'<div data-component="card" data-variant="">x</div>'`)).toBe(`${where} marks an instance of card with no data-state`);
  // A part table that names only some of a component's parts is whole: a screen draws what it draws.
  expect(drawn('{ card: { root: [{ selector: ".tile", pseudo: "::before" }] } }')).toEqual({ card: { root: [{ selector: ".tile", pseudo: "::before" }] } });
});

test("the DTCG output writes the DTCG files of the system Web follows where Web is on, and none where it is off", () => {
  const withDtcg = (dir: string, config: string) => writeFileSync(join(dir, "breacan.config.ts"), `import { defineConfig } from "breacan";\nimport dtcg from "breacan/dtcg";\nimport web from "breacan/web";\nimport fruit from "./fruit.ts";\nexport default defineConfig({ ${config} });\n`);
  const written = (dir: string) => (JSON.parse(read(dir, "breacan.receipt.json")).outputs as { path: string }[]).map((each) => each.path).filter((path) => path.startsWith("ports/tokens/")).sort();
  // Web follows fruit: its DTCG files sit beside the theme's tokens.
  const on = project();
  withDtcg(on, 'addons: [web, dtcg, fruit], platforms: { web: { follows: "fruit" } }');
  expect(breacan(on, "build").stderr).toBe("");
  expect(written(on)).toEqual(["ports/tokens/fruit.tokens.json", "ports/tokens/p.resolver.json", "ports/tokens/p.tokens.json"]);
  // Web on and following Tartan: Tartan has no DTCG files.
  withDtcg(on, "addons: [web, dtcg, fruit]");
  expect(breacan(on, "build").stderr).toBe("");
  expect(written(on)).toEqual(["ports/tokens/p.resolver.json", "ports/tokens/p.tokens.json"]);
  // No output runs on Web and the config does not name it: Web is off, so no system adds a file.
  withDtcg(on, "addons: [dtcg, fruit]");
  expect(breacan(on, "build").stderr).toBe("");
  expect(written(on)).toEqual(["ports/tokens/p.resolver.json", "ports/tokens/p.tokens.json"]);
  // A system's DTCG files that fail fail the build, naming the system: only Web being off leaves them out.
  const broken = project({ fruit: FRUIT(`
    dtcgFiles: () => { throw new Error("no tokens"); },`) });
  withDtcg(broken, 'addons: [web, dtcg, fruit], platforms: { web: { follows: "fruit" } }');
  const said = breacan(broken, "build");
  expect(said.exitCode).toBe(1);
  expect(said.stderr).toContain("the dtcgFiles of the system fruit failed: no tokens");
});
