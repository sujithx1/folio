import { useNavigate } from "@tanstack/react-router";
import { ChevronsLeft, Search, Settings, SquarePen, UserPlus } from "lucide-react";
import { type ReactNode, useCallback, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useCreatePage } from "@/features/pages/queries";
import type { Workspace } from "@/features/workspace/queries";
import { WorkspaceSwitcher } from "@/features/workspace/workspace-switcher";
import type { SessionUser } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { useUi } from "@/stores/ui";

export function SidebarItem({
  icon: Icon,
  label,
  onClick,
  shortcut,
  active,
}: {
  icon: typeof Search;
  label: string;
  onClick?: () => void;
  shortcut?: string;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-[14px] text-sidebar-foreground transition-colors hover:bg-sidebar-accent",
        active && "bg-sidebar-accent text-sidebar-accent-foreground",
      )}
    >
      <Icon className="size-[18px] shrink-0 text-sidebar-foreground/65" strokeWidth={1.75} />
      <span className="flex-1 truncate text-left">{label}</span>
      {shortcut && <kbd className="font-sans text-[11px] text-muted-foreground/80">{shortcut}</kbd>}
    </button>
  );
}

export function Sidebar({
  workspace,
  user,
  children,
  footer,
}: {
  workspace: Workspace;
  user: SessionUser;
  children?: ReactNode;
  footer?: ReactNode;
}) {
  const { sidebarOpen, sidebarWidth, setSidebarWidth, toggleSidebar, openSettings, setSearchOpen } = useUi();
  const dragging = useRef(false);
  const create = useCreatePage(workspace.id);
  const navigate = useNavigate();
  const newPage = async () => {
    const { id } = await create.mutateAsync({ isPrivate: workspace.role === "guest" });
    navigate({ to: "/w/$workspaceId/p/$pageId", params: { workspaceId: workspace.id, pageId: id } });
  };

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    dragging.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  }, []);
  const onPointerMove = useCallback(
    (e: React.PointerEvent) => {
      if (dragging.current) setSidebarWidth(e.clientX);
    },
    [setSidebarWidth],
  );

  return (
    <>
      {sidebarOpen && (
        <button
          type="button"
          aria-label="Close sidebar"
          onClick={toggleSidebar}
          className="fixed inset-0 z-30 bg-black/40 md:hidden"
        />
      )}
      <aside
        style={{ width: sidebarOpen ? sidebarWidth : 0 }}
        className={cn(
          "group/sidebar flex h-svh shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] duration-200",
          "max-md:fixed max-md:inset-y-0 max-md:left-0 max-md:z-40 max-md:border-r max-md:shadow-xl md:relative",
          !sidebarOpen && "overflow-hidden max-md:border-r-0",
        )}
      >
        <div className="flex items-center gap-1 px-2.5 pt-3 pb-2">
          <WorkspaceSwitcher workspace={workspace} user={user} />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="size-7 opacity-0 transition-opacity group-hover/sidebar:opacity-100 pointer-coarse:opacity-100"
                onClick={toggleSidebar}
                aria-label="Close sidebar"
              >
                <ChevronsLeft className="size-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Close sidebar (⌘\)</TooltipContent>
          </Tooltip>
        </div>
        <nav className="space-y-px px-2.5">
          <SidebarItem icon={Search} label="Search" shortcut="⌘K" onClick={() => setSearchOpen(true)} />
          <SidebarItem icon={Settings} label="Settings" onClick={() => openSettings("account")} />
          <SidebarItem icon={SquarePen} label="New page" onClick={newPage} />
        </nav>
        <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-2.5 pb-4">{children}</div>
        <div className="space-y-px px-2.5 pt-1 pb-3">
          {footer}
          {(workspace.role === "owner" || workspace.role === "admin") && (
            <SidebarItem icon={UserPlus} label="Invite members" onClick={() => openSettings("members")} />
          )}
        </div>
        {/* biome-ignore lint/a11y/useSemanticElements: a drag handle for resizing, not a divider <hr> */}
        <div
          role="separator"
          aria-orientation="vertical"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={() => {
            dragging.current = false;
          }}
          onDoubleClick={() => setSidebarWidth(260)}
          className="absolute inset-y-0 -right-1 w-2 cursor-col-resize hover:bg-ring/20 max-md:hidden"
        />
      </aside>
    </>
  );
}
