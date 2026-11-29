// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// @breacan/studio: `breacan studio`, the preview and editor. It shows the theme's web, Material and Apple frames side
// by side, every shared component and screen in every mode, and edits palette colours and roles back into theme.toml.
import { parseArgs } from "node:util";
import { defineAddon, defineCommand } from "breacan";
import { serve } from "./server.ts";

const FLAGS = { port: { type: "string" }, dev: { type: "string" } } as const;

export const STUDIO_HELP = `usage: breacan studio [--port <n>] [--dev <url>]

Serve the studio on 127.0.0.1: the theme's web, Material and Apple frames side by side, each with every shared
component and screen, in each mode, and an editor that writes palette colours and roles back into theme.toml.
Each edit rebuilds; an edit whose build fails leaves theme.toml as it was.

  --port <n>    The port to listen on (default 4400; 0 picks a free one).
  --dev <url>   Add a frame that shows the project's own pages from a dev server, such as http://localhost:5173.`;

// The flags, read and checked: an unknown flag, a bad port or a dev URL that is not http(s) fails, naming it.
export const readStudioFlags = (args: string[]) => {
  let values;
  try { ({ values } = parseArgs({ args, options: FLAGS, allowPositionals: false })); }
  catch (error) {
    const given = (error as Error).message.match(/'(-[^']*)'/)?.[1];
    throw new Error(given ? `studio: unknown option "${given}"; the known options are --port, --dev` : `studio: ${(error as Error).message}`, { cause: error });
  }
  const port = values.port === undefined ? 4400 : Number(values.port);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error(`studio: --port must be a port number from 0 to 65535, not ${JSON.stringify(values.port)}`);
  let dev: string | undefined;
  if (values.dev !== undefined) {
    let url: URL;
    try { url = new URL(values.dev); } catch { throw new Error(`studio: --dev must be a URL such as http://localhost:5173, not ${JSON.stringify(values.dev)}`); }
    if (!["http:", "https:"].includes(url.protocol)) throw new Error(`studio: --dev must be an http or https URL, not ${JSON.stringify(values.dev)}`);
    dev = url.href;
  }
  return { port, dev };
};

export default defineAddon({
  name: "@breacan/studio",
  parts: [defineCommand({
    name: "studio",
    summary: "Preview every platform and edit the theme.",
    help: STUDIO_HELP,
    run: async (context) => {
      const server = await serve(context, readStudioFlags(context.args));
      console.log(`studio: http://127.0.0.1:${server.port}/`);
    },
  })],
});
