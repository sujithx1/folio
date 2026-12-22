import { env } from "../env";

/**
 * The path API_URL lives under: "/folio" for https://example.com/folio, "" at the root of a domain.
 *
 * Folio's own routes (/api, /public, /collab, ...) never include it. A proxy in front may pass the
 * prefix on (/folio/api/...) or strip it (/api/...); both work, because it is removed on the way in.
 */
export const BASE_PATH = new URL(env.API_URL).pathname.replace(/\/+$/, "");

/** A path without BASE_PATH in front. */
export function stripBasePath(pathname: string) {
  if (!BASE_PATH) return pathname;
  if (pathname === BASE_PATH) return "/";
  return pathname.startsWith(`${BASE_PATH}/`) ? pathname.slice(BASE_PATH.length) : pathname;
}

/** The request with BASE_PATH removed from its URL, ready for Folio's routes. */
export function withoutBasePath(req: Request) {
  const url = new URL(req.url);
  const pathname = stripBasePath(url.pathname);
  if (pathname === url.pathname) return req;
  url.pathname = pathname;
  return new Request(url.href, req);
}

/** The request with BASE_PATH added back, for Better Auth, which routes on its public URL. */
export function withBasePath(req: Request) {
  if (!BASE_PATH) return req;
  const url = new URL(req.url);
  url.pathname = `${BASE_PATH}${url.pathname}`;
  return new Request(url.href, req);
}
