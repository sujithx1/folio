import { createFileRoute, redirect } from "@tanstack/react-router";
import { lastWorkspace, workspacesQuery } from "@/features/workspace/queries";
import { ensureCached, notSavedOffline } from "@/lib/offline-cache";

/** Sends you to your last workspace, or to setup when you have none. */
export const Route = createFileRoute("/_app/")({
  beforeLoad: async ({ context }) => {
    // Offline, the saved list will do; online, get a fresh one.
    const list = navigator.onLine
      ? await context.queryClient.fetchQuery(workspacesQuery)
      : await ensureCached(context.queryClient, workspacesQuery, notSavedOffline("workspace list"));
    if (list.length === 0) throw redirect({ to: "/onboarding" });
    const last = lastWorkspace.get();
    const target = list.find((w) => w.id === last) ?? list[0]!;
    throw redirect({ to: "/w/$workspaceId", params: { workspaceId: target.id } });
  },
});
