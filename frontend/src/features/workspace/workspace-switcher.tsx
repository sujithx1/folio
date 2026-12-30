import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Check, ChevronsUpDown, LogOut, Monitor, Moon, Plus, Settings, Sun } from "lucide-react";
import { useTheme } from "@/components/theme";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WorkspaceIcon } from "@/components/user-avatar";
import { authClient, type SessionUser, sessionQuery } from "@/lib/auth-client";
import { clearOfflineData } from "@/lib/offline-cache";
import { useUi } from "@/stores/ui";
import { type Workspace, workspacesQuery } from "./queries";

export function WorkspaceSwitcher({ workspace, user }: { workspace: Workspace; user: SessionUser }) {
  const { data: list = [] } = useQuery(workspacesQuery);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const openSettings = useUi((s) => s.openSettings);
  const { theme, setTheme } = useTheme();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="group/ws flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[15px] font-semibold text-sidebar-accent-foreground outline-none hover:bg-sidebar-accent focus-visible:bg-sidebar-accent focus-visible:ring-1 focus-visible:ring-ring/40 data-[state=open]:bg-sidebar-accent">
        <WorkspaceIcon ws={workspace} />
        <span className="truncate">{workspace.name}</span>
        <ChevronsUpDown className="ml-auto size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover/ws:opacity-100" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel className="truncate text-xs font-normal text-muted-foreground">
          {user.email}
        </DropdownMenuLabel>
        {list.map((ws) => (
          <DropdownMenuItem
            key={ws.id}
            onSelect={() => navigate({ to: "/w/$workspaceId", params: { workspaceId: ws.id } })}
          >
            <WorkspaceIcon ws={ws} />
            <span className="flex-1 truncate">{ws.name}</span>
            {ws.id === workspace.id && <Check className="size-4" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem onSelect={() => navigate({ to: "/onboarding" })}>
          <Plus className="size-4" /> New workspace
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => openSettings("account")}>
          <Settings className="size-4" /> Settings
        </DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            {theme === "dark" ? (
              <Moon className="size-4" />
            ) : theme === "light" ? (
              <Sun className="size-4" />
            ) : (
              <Monitor className="size-4" />
            )}
            Theme
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {(["light", "dark", "system"] as const).map((t) => (
              <DropdownMenuItem key={t} onSelect={() => setTheme(t)} className="capitalize">
                {t} {theme === t && <Check className="ml-auto size-4" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onSelect={async () => {
            await authClient.signOut();
            // Leave the app first: open screens would put their data straight back in the cache.
            qc.setQueryData(sessionQuery.queryKey, null);
            await navigate({ to: "/login" });
            // Then nothing from this account stays on the device: cached data and offline page copies.
            await clearOfflineData(qc);
          }}
        >
          <LogOut className="size-4" /> Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
