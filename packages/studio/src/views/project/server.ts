// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Project place's server part: the project's actions for the page, and POST /api/act, which runs one only after a
// person answered the question it asks. The page sends the question it showed, and the core's confirm step says yes only
// when it is the action's own, so a request that skips the dialog runs nothing. Screens and panels are served by the
// panels view, which holds the sandbox.
import { fromPage, json, type Studio, type View } from "../../respond.ts";

export default ({ context }: Studio): View => ({
  state: () => ({ actions: context.actions() }),
  async route(request, url) {
    if (url.pathname !== "/api/act" || request.method !== "POST") return undefined;
    if (!fromPage(request)) return json({ error: "An action runs from a page this server serves" }, 403);
    try {
      const { name, asked } = await request.json() as { name?: unknown; asked?: unknown };
      if (typeof name !== "string") throw new Error("an action is run by its name");
      const run = await context.act(name, (summary) => asked === summary);
      return json(run);
    } catch (error) { return json({ error: (error as Error).message }, 400); }
  },
});
