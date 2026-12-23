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

export const WEB_URL = window.location.origin;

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
    // The server answered "no session": a saved token has expired or was revoked.
    if (!data && !error) authToken.clear();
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

/** Fetches the session again, ignoring the cache. Call after signing in or out. */
export function refreshSession(qc: import("@tanstack/react-query").QueryClient) {
  return qc.fetchQuery({ ...sessionQuery, staleTime: 0 });
}
