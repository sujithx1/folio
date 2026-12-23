/**
 * The login token from the API, kept in this browser.
 *
 * Signing in returns the session as a token (the set-auth-token header). The app sends it back as
 * "Authorization: Bearer ..." on every request, and as ?token= on live sockets. Unlike the session
 * cookie, browsers send it to an API on another site too, so the app can live on e.g. *.pages.dev.
 *
 * Any script running on this page can read localStorage, so only load scripts you trust here.
 */
const KEY = "folio-auth-token";

export const authToken = {
  get: () => localStorage.getItem(KEY) ?? "",
  set: (token: string) => localStorage.setItem(KEY, token),
  clear: () => localStorage.removeItem(KEY),
};

/** The token as a query string for a WebSocket URL, or "" when signed out. */
export function tokenQuery(prefix: "?" | "&" = "?") {
  const token = authToken.get();
  return token ? `${prefix}token=${encodeURIComponent(token)}` : "";
}
