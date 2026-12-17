// SPDX-FileCopyrightText: 2026 William Tierney
//
// SPDX-License-Identifier: Apache-2.0

import type { CommandContext } from "breacan";
import type { Live } from "./live.ts";

// The responses every studio view sends: never cached, and HTML that no other site may frame, so none can lay its
// own controls over the editor.
export const NO_STORE = { "Cache-Control": "no-store" };

/** A file's content as a response body: text as it is, bytes copied into a plain ArrayBuffer, which `Response` takes. */
export const bodyOf = (content: string | Uint8Array): string | Uint8Array<ArrayBuffer> => (typeof content === "string" ? content : new Uint8Array(content));

/** Text made safe inside HTML. */
export const esc = (value: string) => value.replace(/[&<>"]/g, (char) => `&${({ "&": "amp", "<": "lt", ">": "gt", '"': "quot" })[char]};`);

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });
export const html = (body: string) => new Response(body, { headers: { ...NO_STORE, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "frame-ancestors 'self'" } });

/**
 * A write from the studio page only: the browser sends Origin on a cross-site POST, and a JSON body needs a preflight
 * this server never grants, so no other site can write.
 */
export const fromPage = (request: Request) => request.headers.get("origin") === `http://${request.headers.get("host")}` && request.headers.get("content-type") === "application/json";

/** What a view's server part is made from: the command's context, the live project and studio's flags. */
export interface Studio {
  context: CommandContext<Record<string, never>>;
  live: Live;
  dev?: string;
  addons?: string[];
}

/**
 * One view's part of the server, the default export of `views/<view>/server.ts` as a function of `Studio`: what it
 * adds to /api/state, under keys of its own, and the requests it answers.
 */
export interface View {
  state?(): Record<string, unknown> | Promise<Record<string, unknown>>;
  /** A response for a request this view owns, or undefined to leave it to the next view. */
  route?(request: Request, url: URL): Response | undefined | Promise<Response | undefined>;
}
