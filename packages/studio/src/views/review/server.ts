// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

// The Review page's server part: GET /api/review lists every problem the check finds with the fix and the approval each
// takes, and POST /api/review fixes or approves one through the core's own write, the one `breacan review` makes.
// A person approves in studio, so an approval always carries the reason they typed; studio never answers for them.
import { applyReview } from "breacan";
import { fromPage, json, type Studio, type View } from "../../respond.ts";

export default ({ context, live }: Studio): View => ({
  async route(request, url) {
    if (url.pathname !== "/api/review") return undefined;
    if (request.method === "GET") return json({ problems: await live.review() });
    if (request.method !== "POST") return undefined;
    if (!fromPage(request)) return json({ error: "A review comes from a page this server serves" }, 403);
    try {
      const body = await request.json() as Record<string, unknown> | null;
      if (body === null || typeof body !== "object") throw new Error("a review is { fix: <id> } or { approve: <id>, reason }");
      for (const key of ["fix", "approve", "reason"]) if (body[key] !== undefined && typeof body[key] !== "string") throw new Error(`${key} must be text, not ${JSON.stringify(body[key])}`);
      const { fix, approve, reason } = body as { fix?: string; approve?: string; reason?: string };
      if ((fix === undefined) === (approve === undefined)) throw new Error("review a problem by its fix or by its approval, one at a time");
      const lines = await live.serial(async () => {
        const written = await applyReview(context, { fix, approve, reason });
        await live.adopt();
        // A build that still fails leaves the write, as `breacan review` does, and says why.
        await live.built().catch((error) => { live.fail(`${live.file} does not build, so the outputs are as they were: ${(error as Error).message}`); });
        return written;
      });
      return json({ written: lines });
    } catch (error) { return json({ error: (error as Error).message }, 400); }
  },
});
