import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Check, LogOut, Monitor, Moon, Plus, Settings, Sun, Users } from "lucide-react";
import { type Theme, useTheme } from "@/components/theme";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { UserAvatar, WorkspaceIcon } from "@/components/user-avatar";
import { type Workspace, workspacesQuery } from "@/features/workspace/queries";
import { useSignOut } from "@/features/workspace/use-sign-out";
import type { SessionUser } from "@/lib/auth-client";
import { haptic } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useUi } from "@/stores/ui";
import { ListGroup, ListRow } from "./action-sheet";

const THEMES: { id: Theme; label: string; icon: typeof Sun }[] = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "Auto", icon: Monitor },
];

/** Who you are and where you are: switch workspace, open settings, pick a theme, log out. */
export function AccountSheet({
  workspace,
  user,
  open,
  onOpenChange,
}: {
  workspace: Workspace;
  user: SessionUser;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: list = [] } = useQuery(workspacesQuery);
  const navigate = useNavigate();
  const openSettings = useUi((s) => s.openSettings);
  const { theme, setTheme } = useTheme();
  const signOut = useSignOut();
  const canInvite = workspace.role === "owner" || workspace.role === "admin";

  // Close first, then act, so the next screen or sheet isn't fighting this one for focus.
  const then = (fn: () => void) => () => {
    haptic.tap();
    onOpenChange(false);
    setTimeout(fn, 140);
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <div className="overflow-y-auto overscroll-contain px-4 pt-4 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <div className="flex items-center gap-3 px-1">
            <UserAvatar user={user} className="size-11 [&_[data-slot=avatar-fallback]]:text-[15px]" />
            <div className="min-w-0">
              <DrawerTitle className="truncate">{user.name}</DrawerTitle>
              <DrawerDescription className="truncate">{user.email}</DrawerDescription>
            </div>
          </div>

          <h3 className="mt-5 px-1 pb-2 text-[13.5px] font-medium text-muted-foreground">Workspaces</h3>
          <ListGroup>
            {list.map((ws) => (
              <button
                key={ws.id}
                type="button"
                onClick={then(() => navigate({ to: "/w/$workspaceId", params: { workspaceId: ws.id } }))}
                className="flex min-h-[56px] w-full items-center gap-3 px-4 text-left text-[16px] active:bg-foreground/[0.06]"
              >
                <WorkspaceIcon ws={ws} className="size-8 text-[13px]" />
                <span className="min-w-0 flex-1 truncate">{ws.name}</span>
                {ws.id === workspace.id && <Check className="size-5 text-primary" strokeWidth={2.25} />}
              </button>
            ))}
            <ListRow
              icon={Plus}
              label="New workspace"
              onClick={then(() => navigate({ to: "/onboarding" }))}
            />
          </ListGroup>

          <ListGroup className="mt-3">
            <ListRow icon={Settings} label="Settings" onClick={then(() => openSettings("account"))} />
            {canInvite && (
              <ListRow icon={Users} label="Members" onClick={then(() => openSettings("members"))} />
            )}
          </ListGroup>

          <h3 className="mt-5 px-1 pb-2 text-[13.5px] font-medium text-muted-foreground">Appearance</h3>
          <div
            role="radiogroup"
            aria-label="Appearance"
            className="grid grid-cols-3 gap-1 rounded-2xl bg-foreground/[0.06] p-1"
          >
            {THEMES.map((t) => (
              // biome-ignore lint/a11y/useSemanticElements: a segmented control, styled as buttons.
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={theme === t.id}
                onClick={() => {
                  haptic.tap();
                  setTheme(t.id);
                }}
                className={cn(
                  "flex h-11 items-center justify-center gap-2 rounded-xl text-[15px] font-medium text-muted-foreground transition-colors",
                  theme === t.id &&
                    "bg-card text-foreground shadow-[0_1px_3px_oklch(0.2_0.02_70/0.12)] dark:bg-foreground/[0.14]",
                )}
              >
                <t.icon className="size-[18px]" strokeWidth={1.9} /> {t.label}
              </button>
            ))}
          </div>

          <ListGroup className="mt-5">
            <ListRow icon={LogOut} label="Log out" destructive onClick={then(() => void signOut())} />
          </ListGroup>
        </div>
      </DrawerContent>
    </Drawer>
  );
}
