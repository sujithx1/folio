import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileHome } from "@/features/mobile/mobile-home";
import { childrenQuery, useCreatePage } from "@/features/pages/queries";
import { workspaceQuery } from "@/features/workspace/queries";
import { sessionQuery } from "@/lib/auth-client";
import { useIsPhone } from "@/lib/platform";

export const Route = createFileRoute("/_app/w/$workspaceId/")({ component: WorkspaceIndex });

/** A phone starts on its home screen; a desktop, with the sidebar always there, on a page. */
function WorkspaceIndex() {
  const phone = useIsPhone();
  return phone ? <PhoneHome /> : <WorkspaceHome />;
}

function PhoneHome() {
  const ctx = Route.useRouteContext();
  const workspace = useQuery({ ...workspaceQuery(ctx.workspace.id), initialData: ctx.workspace }).data;
  const user = useQuery({ ...sessionQuery }).data?.user ?? ctx.user;
  return <MobileHome workspace={workspace} user={user} />;
}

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
