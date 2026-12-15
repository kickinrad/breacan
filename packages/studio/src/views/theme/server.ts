// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Theme page's server part. GET /api/theme gives the specimen: the foundation and the kits, each mode's colour
// roles and palette, where each value comes from, the type scale, corners and spacing, the guidance chain (the
// foundation's, the kits' and the theme's notes), the frame that draws the live components, and the check's problems grouped by role. GET /fonts.css and
// /fonts/<file> load the faces the type scale names. POST /api/rebuild builds again. GET /file/<path> opens a file an
// output wrote, and GET /asset/<slot>?mode=<mode> a brand asset's image. Each fact is read on its own, so one that fails says so and the others still show.
import { readFile, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, relative } from "node:path";
import { ROLES, type Problem, type Token, type TokenValues } from "breacan";
import { SPEC } from "breacan/components";
import { cssTypography, cssValue } from "breacan/css";
import { facesOf } from "breacan/fonts";
import { blocksOf, guidanceChain, mergeChain } from "breacan/guidance";
import { languageName, themeLabel } from "../../names.ts";
import { bodyOf, fromPage, json, NO_STORE, type Studio, type View } from "../../respond.ts";

/** A contrast problem's message: the pair, its ratio, and the floor, which a component token says belongs to a role. */
const PAIR = /^(\S+) \((#\w+)\) reads ([\d.]+):1 on (\S+) \((#\w+)\), below the ([\d.]+):1 (.*)$/;
const COLOURS = ROLES.filter((role) => role.type === "color").map((role) => role.path);
// The types a brand asset may be, as the core holds them.
const IMAGES: Record<string, string> = { svg: "image/svg+xml", png: "image/png", webp: "image/webp", jpg: "image/jpeg", jpeg: "image/jpeg" };
const byGroup = (group: string) => ROLES.filter((role) => role.path.startsWith(`${group}.`) && role.type === "dimension").map((role) => role.path);

/** The `@font-face` rules and font files of the served faces among `families`, from studio's own @fontsource packages.
 * A face whose package is missing fails naming it. GET /api/theme carries that error for the page to show, and the
 * font routes answer 500 with it, so the page never draws in system fonts without saying why. */
export const faceSheet = (families: string[], from = import.meta.dir, also?: string) => {
  const sheet = facesOf(families, "fonts", from, also);
  if (sheet.missing.length) throw new Error(`fonts: ${sheet.missing.join(", ")} is not installed, and the Theme page names its faces`);
  return sheet;
};

export const attempt = async <T>(work: () => Promise<T>): Promise<T | { error: string }> => {
  try { return await work(); } catch (error) { return { error: error instanceof Error ? error.message : String(error) }; }
};

/**
 * Who supplied each value, by mode, in the page's words: the theme's name, a kit by its name, or the foundation's name. A
 * report with no sources fails, so no value reads as the foundation's for want of one. `identify` also gives each
 * source's identity, which two sources never share: a kit named like the theme reads "<name> (kit)", beside the project's own.
 */
export const sourceWords = (report: Awaited<ReturnType<Studio["context"]["report"]>> | undefined, why = "the check gave no sources") => {
  if (!report) throw new Error(why);
  if (!report.theme?.sources) throw new Error(report.problems[0]?.message ?? "the check gave no sources");
  const foundation = languageName(report.theme.foundation);
  const named = [["theme", themeLabel(report.theme.name)], ["foundation", foundation], ...report.theme.kits.map((kit) => [`kit:${kit.file}`, kit.name] as const)];
  const labels = new Map<string, string>();
  for (const [id, name] of named) {
    const clash = named.some(([other, same]) => other !== id && same === name);
    const what = id === "foundation" ? "foundation" : "kit";
    let label = clash && id !== "theme" ? `${name} (${what})` : name;
    for (let n = 2; [...labels.values()].includes(label); n++) label = `${name} (${what} ${n})`;
    labels.set(id, label);
  }
  const identify = (mode: string) => (path: string) => {
    const source = report.theme!.sources![mode]?.[path];
    const id = !source ? "foundation" : source.source === "theme" ? "theme" : `kit:${source.kit}`;
    return { id, label: labels.get(id) ?? (source?.source === "kit" ? source.kit : id) };
  };
  return { foundation, identify, of: (mode: string) => (path: string) => identify(mode)(path).label };
};

/** Where a part of a component is in studio: the component's page and the part the inspector opens. */
const partLink = (token: string, mode: string) => {
  const [, component, ...rest] = token.split(".");
  const spec = SPEC.components[component as keyof typeof SPEC.components] as { parts: Record<string, unknown> } | undefined;
  const part = spec && rest.find((segment) => segment in spec.parts);
  return part ? { view: "component", name: component!, part, mode } : undefined;
};

// A path as `path.relative` gives it that leaves the project: the folder above, under it, or absolute; `..x.txt` is inside.
const leaves = (at: string) => /^\.\.([\\/]|$)/.test(at) || isAbsolute(at);

/** The contrast problems as one row per role pair, with the places each fails and the component parts it reaches. */
export const grouped = (problems: Problem[]) => {
  // Each place a pair fails in (a mode, a platform's mode) has its own ratio.
  type Place = { at: string; reads: number };
  const roles = new Map<string, { role: string; mode: string; pairs: Map<string, { on: string; floor: number; where: Place[] }>; parts: Map<string, { token: string; on: string; where: Place[]; link?: ReturnType<typeof partLink> }> }>();
  const others: Problem[] = [];
  for (const problem of problems) {
    const found = problem.kind === "contrast" ? PAIR.exec(problem.message) : null;
    if (!found) { others.push(problem); continue; }
    const [, fg, , reads, on, , floor, tail] = found;
    const role = /^that (\S+) needs$/.exec(tail!)?.[1] ?? fg!;
    const group = roles.get(role) ?? roles.set(role, { role, mode: problem.mode ?? "", pairs: new Map(), parts: new Map() }).get(role)!;
    const where = `${problem.mode ?? "default"}${problem.platform ? ` (${problem.platform})` : ""}`;
    const entry = role === fg
      ? group.pairs.get(on!) ?? group.pairs.set(on!, { on: on!, floor: Number(floor), where: [] }).get(on!)!
      : group.parts.get(`${fg}\0${on}`) ?? group.parts.set(`${fg}\0${on}`, { token: fg!, on: on!, where: [], link: partLink(fg!, problem.mode ?? "") }).get(`${fg}\0${on}`)!;
    // A part that two of a role's surfaces reach, or one that sits in two variants, is listed once for a place.
    if (!entry.where.some((each) => each.at === where)) entry.where.push({ at: where, reads: Number(reads) });
  }
  return {
    others,
    roles: [...roles.values()].map(({ role, mode, pairs, parts }) => ({ role, mode, pairs: [...pairs.values()], parts: [...parts.values()] })),
  };
};

export default ({ context, live }: Studio, fonts: { from?: string; also?: string } = {}): View => {
  const outputs = () => context.outputs();

  // The guidance chain DESIGN.md reads (`breacan/guidance`), with the theme's own notes.md beside theme.toml.
  const guidance = async () => {
    const { foundation, layers } = await context.theme();
    const own = join(dirname(relative(context.root, live.themeFile)), "notes.md");
    const standing = context.parts("base").find((base) => base.name === foundation)?.guidance;
    const chain = await guidanceChain({ root: context.root, foundation: { name: foundation, guidance: standing }, layers, own: { file: own, optional: true } }, (file) => readFile(join(context.root, file), "utf8"));
    return { files: chain.flatMap((layer) => layer.file ?? []), sections: [...mergeChain(chain).sections].map(([heading, text]) => ({ heading, blocks: blocksOf(text) })) };
  };

  const sources = async () => sourceWords(await context.report());

  // Each mode's colour roles and palette, the type scale, corners and spacing, from the build the frames show.
  const specimen = async () => {
    const { permutations, assets, unbuilt } = live.current();
    // With no build yet, there are no values to show.
    if (unbuilt !== undefined) throw new Error(unbuilt);
    // A theme whose sources cannot be read still shows its values, and says why it has no sources beside them.
    const said = await attempt(sources);
    const from = "error" in said ? undefined : said;
    const tokenMap = (tokens: Token[]) => new Map(tokens.map((token) => [token.path, token]));
    const modes = permutations.map(({ mode, tokens }) => {
      const at = tokenMap(tokens);
      const source = from?.of(mode.name);
      const value = (path: string) => { const token = at.get(path); return token && cssValue(token); };
      return {
        name: mode.name,
        scheme: mode.scheme,
        assets: assets.map(({ key, alt, tile }) => ({ key, ...(alt !== undefined && { alt }), ...(tile && { tile }), ...(source && { source: source(`assets.${key}`) }) })),
        roles: Object.fromEntries(COLOURS.flatMap((path) => (at.has(path) ? [[path, { value: value(path), ...(source && { source: source(path) }) }]] : []))),
        palette: Object.fromEntries(tokens.filter((token) => token.segments[0] === "palette" && token.type === "color")
          .map((token) => [token.segments.slice(1).join("."), { value: cssValue(token), ...(source && { source: source(token.path) }) }])),
      };
    });
    const first = tokenMap(permutations[0]?.tokens ?? []);
    const type = ROLES.filter((role) => role.type === "typography" && first.has(role.path)).map((role) => {
      const token = first.get(role.path)!;
      const fields = cssTypography(token.value as TokenValues["typography"]);
      return { name: role.path.split(".").slice(1).join("."), job: role.job, font: cssValue(token), tracking: String(fields.letterSpacing), size: String(fields.fontSize), weight: String(fields.fontWeight), lineHeight: String(fields.lineHeight) };
    });
    const sizes = (paths: string[]) => paths.filter((path) => first.has(path)).map((path) => ({ name: path.split(".").slice(1).join("."), value: cssValue(first.get(path)!) }));
    return { modes, type, corners: sizes(byGroup("corner")), spacing: sizes(byGroup("space")), ...(from ? { foundationName: from.foundation } : { sourcesError: (said as { error: string }).error }) };
  };

  // The faces the type scale names that studio can load, from the first mode's type styles.
  const faces = () => {
    const families = (live.current().permutations[0]?.tokens ?? []).filter((token) => token.type === "typography")
      .flatMap((token) => { const family = (token.value as TokenValues["typography"]).fontFamily; return Array.isArray(family) ? family : [family]; })
      .map(String);
    return faceSheet(families, fonts.from, fonts.also);
  };

  // The frame the live components draw in: the foundation's own renderer, else the output that draws the theme on its
  // foundation, else one that draws it as it is, else the first.
  const liveFrame = () => {
    const renderers = context.renderers();
    const foundation = live.current().foundation;
    const own = context.parts("base").some((base) => base.name === foundation && renderers.includes(base.name)) ? foundation : undefined;
    const outputs = context.parts("output").filter((output) => renderers.includes(output.name));
    const chosen = own ?? (outputs.find((output) => output.system && output.system === foundation) ?? outputs.find((output) => !output.system))?.name ?? renderers[0];
    return chosen && { renderer: chosen, components: ["button", "switch", "text-field"].filter((name) => name in SPEC.components) };
  };

  // The real path of a file inside the project, or undefined: a path that leads out of it, by `..` or by a link, opens nothing.
  const inside = async (path: string) => {
    const [root, real] = await Promise.all([realpath(context.root), realpath(join(context.root, path)).catch(() => undefined)]);
    if (real === undefined) return undefined;
    const at = relative(root, real);
    // A file inside the project, and a regular one: a pipe would hold the request open.
    return at && !leaves(at) && (await stat(real).then((each) => each.isFile(), () => false)) ? real : undefined;
  };

  // A brand asset's image, in the file its mode uses, from the build the page shows. The core held each path to its
  // rules at that read, so a file that has gone since, or now leads elsewhere (a link), is refused.
  const asset = async (slot: string, mode: string | null) => {
    const refused = (why: string) => new Response(why, { status: 404, headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff" } });
    const { assets, assetFiles, permutations } = live.current();
    const found = assets.find((each) => encodeURIComponent(each.key) === slot);
    if (!found) return refused("The theme has no such brand asset");
    if (mode !== null && !permutations.some((each) => each.mode.name === mode)) return refused("The theme has no such mode");
    const path = mode !== null && found.modes && Object.hasOwn(found.modes, mode) ? found.modes[mode]! : found.path;
    let bytes;
    try {
      const real = await realpath(join(context.root, path));
      if (real !== assetFiles.get(path)) return refused(`${path} now leads elsewhere, through a link`);
      bytes = await readFile(real);
    } catch (error) {
      return refused((error as NodeJS.ErrnoException).code === "ENOENT" ? `${path} is not there` : `${path} cannot be read (${(error as Error).message})`);
    }
    // Sandboxed, so a script in an SVG opened by its address never runs as studio's page.
    return new Response(bodyOf(bytes), { headers: { ...NO_STORE, "Content-Type": IMAGES[path.split(".").pop()!.toLowerCase()]!, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox; default-src 'none'; style-src 'unsafe-inline'" } });
  };

  return {
    // Whether theme.toml parses: the specimen comes from its build, so it is not read when it does not.
    state: () => ({ themeParsed: live.current().parsed }),
    async route(request, url) {
      // Builds again, as `breacan build` does, so outputs edited by hand, or out of date, match the theme again.
      if (url.pathname === "/api/rebuild" && request.method === "POST") {
        if (!fromPage(request)) return json({ error: "A rebuild comes from a page this server serves" }, 403);
        try { await live.serial(() => live.built()); return json({ rebuilt: true }); }
        catch (error) { return json({ error: error instanceof Error ? error.message : String(error) }, 400); }
      }
      if (url.pathname === "/api/theme") {
        const [shown, notes, problems] = await Promise.all([attempt(specimen), attempt(guidance), live.fresh()]);
        // `{}` when the faces load, `{ error }` naming the missing package when they cannot.
        const loaded = await attempt(async () => { faces(); return {}; });
        return json({ specimen: shown, fonts: loaded, guidance: notes ?? null, live: liveFrame() ?? null, check: grouped(problems) });
      }
      if (url.pathname === "/fonts.css") {
        try { return new Response(faces().css, { headers: { ...NO_STORE, "Content-Type": "text/css; charset=utf-8" } }); }
        catch (error) { return new Response(error instanceof Error ? error.message : String(error), { status: 500, headers: NO_STORE }); }
      }
      const font = url.pathname.match(/^\/fonts\/([\w.-]+\.woff2)$/);
      if (font) {
        let file;
        try { file = faces().files.find((each) => each.path === `fonts/${font[1]}`); }
        catch (error) { return new Response(error instanceof Error ? error.message : String(error), { status: 500, headers: NO_STORE }); }
        return file ? new Response(bodyOf(file.content), { headers: { ...NO_STORE, "Content-Type": "font/woff2" } }) : new Response("Not found", { status: 404 });
      }
      const image = url.pathname.match(/^\/asset\/([^/]+)$/);
      if (image) return asset(image[1]!, url.searchParams.get("mode"));
      const opened = url.pathname.match(/^\/file\/(.+)$/);
      if (!opened) return undefined;
      // Only a file an output wrote, as the receipt lists it, and only one inside the project: the route opens no other file.
      let path: string;
      try { path = decodeURIComponent(opened[1]!); } catch { return new Response("Not found", { status: 404 }); }
      const listed = await attempt(outputs);
      if (!Array.isArray(listed) || !listed.some((each) => each.files?.includes(path))) return new Response("Not found", { status: 404 });
      const real = await inside(path);
      const text = real === undefined ? undefined : await readFile(real, "utf8").catch(() => undefined);
      if (text === undefined) return new Response("Not found", { status: 404 });
      // Plain text, never run as a page, whatever the file is.
      return new Response(text, { headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox" } });
    },
  };
};
