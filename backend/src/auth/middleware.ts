import { createMiddleware } from "hono/factory";
import { unauthorized } from "../lib/errors";
import type { AppEnv, AuthedEnv } from "../lib/types";
import { auth } from "./index";

/** Reads the session cookie and puts the user (or null) on the request. */
export const sessionMiddleware = createMiddleware<AppEnv>(async (c, next) => {
  const result = await auth.api.getSession({ headers: c.req.raw.headers });
  c.set("user", result?.user ?? null);
  c.set("sessionId", result?.session.id ?? null);
  await next();
});

/** Rejects requests without a signed-in user. */
export const requireAuth = createMiddleware<AuthedEnv>(async (c, next) => {
  if (!c.get("user")) throw unauthorized();
  await next();
});

/** Gets the session for a raw request, used by the WebSocket server. */
export async function getSessionUser(headers: Headers) {
  const result = await auth.api.getSession({ headers });
  return result?.user ?? null;
}
