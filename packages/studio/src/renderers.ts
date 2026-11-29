// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The platforms studio draws, each by its output's renderer: web by the core's (breacan/web), Material and Apple by
// their addons' when the project has them installed. A renderer is a module that exports `page`, with the shape the
// web renderer's has: `page({ name, variables, components, modes })` returns a whole HTML document that marks each
// component's specimen with `data-component` and each screen with `data-screen`, and pins a mode with
// `data-theme="<mode>"` on its root. A platform whose addon is missing, or exports no `page`, gets an empty frame
// that says so.
import { pathToFileURL } from "node:url";
import { page as webPage, type ComponentMode } from "breacan/web";
import type { Token } from "breacan";

/** What a renderer draws from: the theme's name, the css output's stylesheet, and the component tokens by mode. */
export interface RendererInput { name: string; variables: string; components: Token[]; modes: ComponentMode[] }
export type Renderer = (input: RendererInput) => string;

/** One platform's frame: a renderer, or why there is none. */
export type Platform = { id: string; label: string; addon: string } & ({ renderer: Renderer } | { empty: string });

const PLATFORMS = [
  { id: "web", label: "Web", addon: "breacan/web" },
  { id: "material", label: "Material", addon: "@breacan/material" },
  { id: "apple", label: "Apple", addon: "@breacan/apple" },
];

/** Each platform's renderer, the addon resolved from the project root, as the project installed it. */
export const loadPlatforms = async (root: string): Promise<Platform[]> => Promise.all(PLATFORMS.map(async (platform): Promise<Platform> => {
  if (platform.id === "web") return { ...platform, renderer: webPage };
  let file: string;
  try { file = Bun.resolveSync(platform.addon, root); }
  catch { return { ...platform, empty: `${platform.addon} is not installed. Run breacan add ${platform.id} to draw this frame.` }; }
  let module: Record<string, unknown>;
  try { module = await import(pathToFileURL(file).href); }
  catch (error) { throw new Error(`studio: ${platform.addon} did not load (${(error as Error).message})`, { cause: error }); }
  if (typeof module.page !== "function") return { ...platform, empty: `${platform.addon} has no renderer yet: it exports no page().` };
  return { ...platform, renderer: module.page as Renderer };
}));

/** Text made safe inside HTML. */
export const esc = (value: string) => value.replace(/[&<>"]/g, (char) => `&${({ "&": "amp", "<": "lt", ">": "gt", '"': "quot" })[char]};`);

/** A frame's document: the renderer's page, or an empty frame that names what is missing. */
export const frame = (platform: Platform, input: RendererInput): string => {
  if ("renderer" in platform) return platform.renderer(input);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(platform.label)}: no renderer</title>
<style>:root { color-scheme: light dark; } body { margin: 0; display: grid; place-items: center; min-block-size: 100vh; font: 1rem/1.5 system-ui, sans-serif; color: color-mix(in srgb, CanvasText 75%, Canvas); background: Canvas; } p { max-inline-size: 22rem; margin: 1rem; text-align: center; }</style>
</head>
<body data-empty="${esc(platform.id)}"><p>${esc(platform.empty)}</p></body>
</html>
`;
};
