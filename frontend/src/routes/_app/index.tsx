import { createFileRoute, redirect } from "@tanstack/react-router";
import { lastWorkspace, workspacesQuery } from "@/features/workspace/queries";

/** Sends you to your last workspace, or to setup when you have none. */
export const Route = createFileRoute("/_app/")({
  beforeLoad: async ({ context }) => {
    const list = await context.queryClient.fetchQuery(workspacesQuery);
    if (list.length === 0) throw redirect({ to: "/onboarding" });
    const last = lastWorkspace.get();
    const target = list.find((w) => w.id === last) ?? list[0]!;
    throw redirect({ to: "/w/$workspaceId", params: { workspaceId: target.id } });
  },
});
