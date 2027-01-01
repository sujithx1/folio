import { tryGetContext } from "hono/context-storage";
import { env } from "../env";

/**
 * Which websites may use the API.
 *
 * WEB_URL set: only that frontend and the mobile app. CORS, CSRF, sign-in origin checks and
 * live-editing sockets are held to them; auth redirect links (password reset, email verification,
 * Google sign-in) must point at WEB_URL.
 *
 * WEB_URL empty ("open origins"): any website may call the API with the user's cookies, and auth
 * redirect links are not checked at all. That means anyone can request a password-reset email for
 * a user that sends the reset token to their own site. Set WEB_URL in production to close this.
 */
export const openOrigins = !env.WEB_URL;

/**
 * The mobile app keeps its files inside the app, so its pages don't come from a website. They
 * have these fixed origins instead: capacitor://localhost on iOS, https://localhost on Android.
 * Only something running on the user's own device can have them. The app signs in with the login
 * token (see auth/index.ts), so these origins never carry a cookie from the web app.
 */
export const APP_ORIGINS: readonly string[] = ["capacitor://localhost", "https://localhost"];

export function isAllowedOrigin(origin: string | null | undefined) {
  return openOrigins || origin === env.WEB_URL || (!!origin && APP_ORIGINS.includes(origin));
}

/**
 * The address links point at (invites, public pages, share emails): WEB_URL if set, otherwise the
 * address of the website that made this request, otherwise the API's own address. The mobile app's
 * origin is not a website anyone else can open, so it is never used for links.
 */
export function webUrl() {
  if (env.WEB_URL) return env.WEB_URL;
  const origin = tryGetContext()?.req.header("origin");
  if (origin && /^https?:\/\/[^/]+$/.test(origin) && !APP_ORIGINS.includes(origin)) return origin;
  return env.API_URL;
}
