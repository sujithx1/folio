import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { authClient, sessionQuery } from "@/lib/auth-client";
import { clearOfflineData } from "@/lib/offline-cache";

/** Signs out and removes everything this account saved on the device. */
export function useSignOut() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  return async () => {
    await authClient.signOut();
    // Leave the app first: open screens would put their data straight back in the cache.
    qc.setQueryData(sessionQuery.queryKey, null);
    await navigate({ to: "/login" });
    // Then nothing from this account stays on the device: cached data and offline page copies.
    await clearOfflineData(qc);
  };
}
