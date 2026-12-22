import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { childrenQuery, useCreatePage } from "@/features/pages/queries";

export const Route = createFileRoute("/_app/w/$workspaceId/")({ component: WorkspaceHome });

/** Opens the first page in the sidebar, or offers to create one. */
function WorkspaceHome() {
  const { workspace } = Route.useRouteContext();
  const shared = useQuery(childrenQuery(workspace.id, null, "workspace"));
  const priv = useQuery(childrenQuery(workspace.id, null, "private"));
  const create = useCreatePage(workspace.id);
  const first = shared.data?.[0] ?? priv.data?.[0];

  if (first)
    return (
      <Navigate
        to="/w/$workspaceId/p/$pageId"
        params={{ workspaceId: workspace.id, pageId: first.id }}
        replace
      />
    );
  if (shared.isPending || priv.isPending) return null;
  return (
    <div className="grid h-full place-items-center text-center">
      <div>
        <h1 className="text-xl font-semibold">{workspace.name} has no pages yet</h1>
        <Button
          className="mt-4"
          onClick={() => create.mutate({ isPrivate: workspace.role === "guest" })}
          disabled={create.isPending}
        >
          <FilePlus2 className="size-4" /> New page
        </Button>
      </div>
    </div>
  );
}
