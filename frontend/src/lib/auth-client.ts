import { queryOptions } from "@tanstack/react-query";
import { createAuthClient } from "better-auth/react";
import { API_URL } from "@/api/client";
import { authToken } from "@/lib/auth-token";

// The full auth address. Better Auth ignores basePath when the base URL has a path of its own
// (an API under a sub-path, e.g. https://example.com/folio), so the path is spelled out here.
export const authClient = createAuthClient({
  baseURL: `${API_URL || window.location.origin}/api/auth`,
  fetchOptions: {
    // Token login (see auth-token.ts): send the saved token, and save a new one after signing in.
    auth: { type: "Bearer", token: () => authToken.get() || undefined },
    onSuccess(ctx) {
      const token = ctx.response.headers.get("set-auth-token");
      if (token) authToken.set(token);
    },
    onResponse(ctx) {
      // Signed out (even if the server already forgot the session): drop the token too.
      if (String(ctx.request.url).endsWith("/sign-out")) authToken.clear();
    },
  },
});

/** Where links in emails (verify, reset password) lead: the website, also when sent from the app. */
export { WEB_URL } from "@/lib/platform";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  emailVerified: boolean;
};

export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: async () => {
    const { data, error } = await authClient.getSession();
    // Couldn't reach the server: fail, so a saved session is kept instead of signing you out.
    if (error && (!error.status || error.status >= 500)) {
      throw new Error("Can't reach Folio right now. Check your connection and try again.");
    }
    // The server answered "no session": a saved token has expired or was revoked.
    if (!data) authToken.clear();
    return data ? { user: data.user as SessionUser } : null;
  },
  staleTime: 60_000,
});

export const authFeaturesQuery = queryOptions({
  queryKey: ["auth-features"],
  queryFn: async () => {
    const res = await fetch(`${API_URL}/api/auth-features`);
    return (await res.json()) as { google: boolean; emailVerificationRequired: boolean };
  },
  staleTime: Number.POSITIVE_INFINITY,
});

/**
 * The session for route guards. Online, it is checked with the server (at most once a minute);
 * offline, or when the server can't be reached, the copy saved on this device is used.
 */
export async function loadSession(qc: import("@tanstack/react-query").QueryClient) {
  const saved = qc.getQueryData(sessionQuery.queryKey);
  if (!navigator.onLine) {
    if (saved === undefined) throw new Error("You're offline. Connect to the internet to sign in.");
    return saved;
  }
  try {
    // A saved "signed out" is always checked again: you may have signed in in another tab.
    return await qc.fetchQuery({ ...sessionQuery, staleTime: saved === null ? 0 : sessionQuery.staleTime });
  } catch {
    if (saved !== undefined) return saved;
    throw new Error("Can't reach Folio right now. Check your connection and try again.");
  }
}

/** Fetches the session again, ignoring the cache. Call after signing in or out. */
export function refreshSession(qc: import("@tanstack/react-query").QueryClient) {
  return qc.fetchQuery({ ...sessionQuery, staleTime: 0 });
}
