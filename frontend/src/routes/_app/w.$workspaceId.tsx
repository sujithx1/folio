import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { ChevronsRight } from "lucide-react";
import { useEffect } from "react";
import { ApiError } from "@/api/client";
import { Button } from "@/components/ui/button";
import { RowPeek } from "@/features/database/row-peek";
import { MobileSearch } from "@/features/mobile/mobile-search";
import { ImportItem, TemplatesItem } from "@/features/pages/import-templates";
import { PageTree } from "@/features/pages/page-tree";
import { TrashPopover } from "@/features/pages/trash-popover";
import { useWorkspaceEvents } from "@/features/realtime/use-workspace-events";
import { SearchDialog } from "@/features/search/search-dialog";
import { Sidebar } from "@/features/shell/sidebar";
import { lastWorkspace, workspaceQuery } from "@/features/workspace/queries";
import { SettingsDialog } from "@/features/workspace/settings-dialog";
import { sessionQuery } from "@/lib/auth-client";
import { ensureCached, notSavedOffline } from "@/lib/offline-cache";
import { useIsPhone } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useUi } from "@/stores/ui";

export const Route = createFileRoute("/_app/w/$workspaceId")({
  beforeLoad: async ({ context, params }) => {
    try {
      const workspace = await ensureCached(
        context.queryClient,
        workspaceQuery(params.workspaceId),
        notSavedOffline("workspace"),
      );
      lastWorkspace.set(workspace.id);
      return { workspace };
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 400)) throw redirect({ to: "/" });
      throw e;
    }
  },
  component: WorkspaceLayout,
});

function WorkspaceLayout() {
  const { workspaceId } = Route.useParams();
  const ctx = Route.useRouteContext();
  const workspace = useQuery({ ...workspaceQuery(workspaceId), initialData: ctx.workspace }).data;
  const user = useQuery({ ...sessionQuery }).data?.user ?? ctx.user;
  const { sidebarOpen, toggleSidebar } = useUi();
  const phone = useIsPhone();
  useWorkspaceEvents(workspaceId);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "\\") {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggleSidebar]);

  // Phones get one screen at a time: the home screen or a page, each filling the display.
  if (phone)
    return (
      <div className="h-svh overflow-hidden bg-background">
        <main className="relative h-full overflow-x-hidden overflow-y-auto overscroll-y-contain">
          <Outlet />
        </main>
        <SettingsDialog workspace={workspace} user={user} />
        <RowPeek user={user} />
        <MobileSearch workspaceId={workspace.id} canCreateShared={workspace.role !== "guest"} />
      </div>
    );

  return (
    // The sidebar sits on the warm frame; the page is a white card inset beside it.
    <div className="flex h-svh overflow-hidden bg-sidebar">
      <Sidebar
        workspace={workspace}
        user={user}
        footer={
          <>
            <TemplatesItem workspaceId={workspace.id} privateOnly={workspace.role === "guest"} />
            <ImportItem workspaceId={workspace.id} privateOnly={workspace.role === "guest"} />
            <TrashPopover workspaceId={workspace.id} />
          </>
        }
      >
        <PageTree workspaceId={workspace.id} canEditWorkspace={workspace.role !== "guest"} />
      </Sidebar>
      <main
        className={cn(
          "relative min-w-0 flex-1 overflow-y-auto bg-background [--pane-h:100svh]",
          "md:my-2 md:mr-2 md:rounded-xl md:border md:border-sidebar-border md:shadow-[0_1px_3px_oklch(0.3_0.02_70/0.06)] md:[--pane-h:calc(100svh-1rem-2px)]",
          !sidebarOpen && "md:ml-2",
        )}
      >
        {!sidebarOpen && (
          <Button
            variant="ghost"
            size="icon"
            className="absolute top-2 left-2 z-20 size-7"
            onClick={toggleSidebar}
            aria-label="Open sidebar"
          >
            <ChevronsRight className="size-4" />
          </Button>
        )}
        <Outlet />
      </main>
      <SettingsDialog workspace={workspace} user={user} />
      <RowPeek user={user} />
      <SearchDialog workspaceId={workspace.id} canCreateShared={workspace.role !== "guest"} />
    </div>
  );
}
