import { tryGetContext } from "hono/context-storage";
import { env } from "../env";

/**
 * Which websites may use the API.
 *
 * WEB_URL set: only that frontend. CORS, CSRF, sign-in origin checks, live-editing sockets and
 * auth redirect links (password reset, email verification, Google sign-in) are all held to it.
 *
 * WEB_URL empty ("open origins"): any website may call the API with the user's cookies, and auth
 * redirect links are not checked at all. That means anyone can request a password-reset email for
 * a user that sends the reset token to their own site. Set WEB_URL in production to close this.
 */
export const openOrigins = !env.WEB_URL;

export function isAllowedOrigin(origin: string | null | undefined) {
  return openOrigins || origin === env.WEB_URL;
}

/**
 * The address links point at (invites, public pages, share emails): WEB_URL if set, otherwise the
 * address of the app that made this request, otherwise the API's own address.
 */
export function webUrl() {
  if (env.WEB_URL) return env.WEB_URL;
  const origin = tryGetContext()?.req.header("origin");
  if (origin && /^https?:\/\/[^/]+$/.test(origin)) return origin;
  return env.API_URL;
}
