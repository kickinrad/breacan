// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Project place's server part: the project's actions for the page, and the two requests that run one. POST /api/ask is
// the question: the page sends it when the dialog opens, and the server answers with a single-use token it keeps. POST
// /api/act runs the action only when it carries a fresh token for that action, and spends the token whether it runs or not,
// so a replayed request, or one that never asked, runs nothing. Screens and panels are served by the panels view, which
// holds the sandbox.
import { fromPage, json, type Studio, type View } from "../../respond.ts";

// A question stays open for ten minutes, which a person reading a dialog never needs more than.
const OPEN_FOR = 10 * 60_000;

export default ({ context }: Studio): View => {
  const asked = new Map<string, { name: string; until: number }>();
  const prune = () => { for (const [token, { until }] of asked) if (until < Date.now()) asked.delete(token); };
  const nameOf = async (request: Request) => {
    const { name, token } = await request.json() as { name?: unknown; token?: unknown };
    if (typeof name !== "string") throw new Error("an action is run by its name");
    return { name, token };
  };
  return {
    state: () => ({ actions: context.actions() }),
    async route(request, url) {
      if (!["/api/ask", "/api/act"].includes(url.pathname) || request.method !== "POST") return undefined;
      if (!fromPage(request)) return json({ error: "An action runs from a page this server serves" }, 403);
      try {
        const { name, token } = await nameOf(request);
        if (url.pathname === "/api/ask") {
          const action = context.actions().find((each) => each.name === name);
          if (!action) throw new Error(`there is no action "${name}" (actions: ${context.actions().map((each) => each.name).join(", ") || "none"})`);
          prune();
          const fresh = crypto.randomUUID();
          asked.set(fresh, { name, until: Date.now() + OPEN_FOR });
          return json({ token: fresh, summary: action.summary });
        }
        // The token is spent here, before anything runs. It guards against another website and against a replayed request,
        // not against local code: a process running as the same user can already run `breacan action --yes`, so it is inside
        // the boundary this dialog keeps.
        const held = typeof token === "string" ? asked.get(token) : undefined;
        if (typeof token === "string") asked.delete(token);
        if (!held || held.name !== name || held.until < Date.now()) throw new Error(`${name} runs only after its question is asked, once for each run`);
        return json(await context.act(name, () => true));
      } catch (error) { return json({ error: (error as Error).message }, 400); }
    },
  };
};
