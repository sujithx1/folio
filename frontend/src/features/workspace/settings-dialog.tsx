import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Building2, Trash2, UserRound, Users } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { toast } from "sonner";
import { EmojiPicker } from "@/components/pickers/emoji-picker";
import { useTheme } from "@/components/theme";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { UserAvatar, WorkspaceIcon } from "@/components/user-avatar";
import { authClient, refreshSession, type SessionUser } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { type SettingsTab, useUi } from "@/stores/ui";
import {
  invitationsQuery,
  membersQuery,
  type Role,
  useDeleteWorkspace,
  useInvite,
  useRemoveMember,
  useRevokeInvite,
  useUpdateMember,
  useUpdateWorkspace,
  type Workspace,
} from "./queries";

const TABS: { id: SettingsTab; label: string; icon: typeof UserRound }[] = [
  { id: "account", label: "My account", icon: UserRound },
  { id: "workspace", label: "Workspace", icon: Building2 },
  { id: "members", label: "Members", icon: Users },
];

export function SettingsDialog({ workspace, user }: { workspace: Workspace; user: SessionUser }) {
  const { settingsOpen, setSettingsOpen, settingsTab, setSettingsTab } = useUi();
  return (
    <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
      {/* On phones the menu becomes a row of tabs above the content. */}
      <DialogContent className="flex h-[min(640px,85vh)] max-w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-4xl sm:flex-row">
        <DialogTitle className="sr-only">Settings</DialogTitle>
        <nav className="flex shrink-0 gap-1 overflow-x-auto border-b bg-muted/40 p-2 pr-12 sm:block sm:w-52 sm:border-r sm:border-b-0 sm:pr-2">
          <p className="hidden px-2 pt-2 pb-1 text-xs text-muted-foreground sm:block">Settings</p>
          {TABS.map((t) => (
            <button
              type="button"
              key={t.id}
              onClick={() => setSettingsTab(t.id)}
              className={cn(
                "flex shrink-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm whitespace-nowrap hover:bg-accent sm:w-full",
                settingsTab === t.id && "bg-accent font-medium",
              )}
            >
              <t.icon className="hidden size-4 text-muted-foreground sm:block" /> {t.label}
            </button>
          ))}
        </nav>
        <div className="min-h-0 flex-1 overflow-y-auto p-5 sm:p-8">
          {settingsTab === "account" && <AccountTab user={user} />}
          {settingsTab === "workspace" && <WorkspaceTab workspace={workspace} />}
          {settingsTab === "members" && <MembersTab workspace={workspace} user={user} />}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-8">
      <h3 className="text-sm font-medium">{title}</h3>
      {description && <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>}
      <Separator className="my-3" />
      {children}
    </section>
  );
}

function AccountTab({ user }: { user: SessionUser }) {
  const qc = useQueryClient();
  const [name, setName] = useState(user.name);
  const { theme, setTheme } = useTheme();
  const [saving, setSaving] = useState(false);

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const { error } = await authClient.updateUser({ name: name.trim() });
    setSaving(false);
    if (error) return toast.error(error.message ?? "Couldn't save");
    await refreshSession(qc);
    toast.success("Profile updated");
  }

  return (
    <>
      <Section title="Profile">
        <form onSubmit={save} className="flex items-end gap-4">
          <UserAvatar user={user} className="size-14 text-base" />
          <div className="grid flex-1 gap-2">
            <Label htmlFor="profile-name">Preferred name</Label>
            <Input
              id="profile-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              required
            />
          </div>
          <Button type="submit" disabled={saving || name.trim() === user.name || !name.trim()}>
            Save
          </Button>
        </form>
        <p className="mt-3 text-sm text-muted-foreground">Email: {user.email}</p>
      </Section>
      <Section title="Appearance" description="Choose how Folio looks on this device.">
        <Select value={theme} onValueChange={(v) => setTheme(v as typeof theme)}>
          <SelectTrigger className="w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="system">Use system setting</SelectItem>
            <SelectItem value="light">Light</SelectItem>
            <SelectItem value="dark">Dark</SelectItem>
          </SelectContent>
        </Select>
      </Section>
    </>
  );
}

function WorkspaceTab({ workspace }: { workspace: Workspace }) {
  const update = useUpdateWorkspace(workspace.id);
  const del = useDeleteWorkspace(workspace.id);
  const navigate = useNavigate();
  const setOpen = useUi((s) => s.setSettingsOpen);
  const [name, setName] = useState(workspace.name);
  const [confirm, setConfirm] = useState("");
  const canEdit = workspace.role === "owner" || workspace.role === "admin";
  useEffect(() => setName(workspace.name), [workspace.name]);

  return (
    <>
      <Section
        title="Workspace"
        description={canEdit ? undefined : "Only admins can change workspace settings."}
      >
        <form
          className="flex items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            update.mutate(
              { name },
              { onSuccess: () => toast.success("Workspace updated"), onError: (e) => toast.error(e.message) },
            );
          }}
        >
          <EmojiPicker value={workspace.icon} onChange={(icon) => update.mutate({ icon })}>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="text-lg"
              disabled={!canEdit}
              aria-label="Workspace icon"
            >
              <WorkspaceIcon ws={workspace} className="bg-transparent text-lg" />
            </Button>
          </EmojiPicker>
          <div className="grid flex-1 gap-2">
            <Label htmlFor="ws-name">Name</Label>
            <Input
              id="ws-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!canEdit}
              maxLength={80}
            />
          </div>
          {canEdit && (
            <Button
              type="submit"
              disabled={update.isPending || name.trim() === workspace.name || !name.trim()}
            >
              Save
            </Button>
          )}
        </form>
      </Section>
      {workspace.role === "owner" && (
        <Section title="Danger zone">
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="destructive">
                <Trash2 className="size-4" /> Delete workspace
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {workspace.name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  Every page, database and comment in this workspace will be deleted for all members. This
                  can't be undone. Type the workspace name to confirm.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <Input
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                placeholder={workspace.name}
              />
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  variant="destructive"
                  disabled={confirm !== workspace.name}
                  onClick={async () => {
                    await del.mutateAsync();
                    setOpen(false);
                    navigate({ to: "/" });
                  }}
                >
                  Delete forever
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </Section>
      )}
    </>
  );
}

const ROLE_LABEL: Record<Role, string> = { owner: "Owner", admin: "Admin", member: "Member", guest: "Guest" };

function MembersTab({ workspace, user }: { workspace: Workspace; user: SessionUser }) {
  const members = useQuery(membersQuery(workspace.id));
  const isAdmin = workspace.role === "owner" || workspace.role === "admin";
  const invites = useQuery({ ...invitationsQuery(workspace.id), enabled: isAdmin });
  const invite = useInvite(workspace.id);
  const revoke = useRevokeInvite(workspace.id);
  const updateMember = useUpdateMember(workspace.id);
  const removeMember = useRemoveMember(workspace.id);
  const navigate = useNavigate();
  const setOpen = useUi((s) => s.setSettingsOpen);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Role>("member");

  async function onInvite(e: FormEvent) {
    e.preventDefault();
    try {
      const inv = await invite.mutateAsync({ email, role });
      setEmail("");
      await navigator.clipboard?.writeText(inv.url).catch(() => {});
      toast.success(`Invite sent to ${inv.email}. Link copied.`);
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  const assignable: Role[] = workspace.role === "owner" ? ["admin", "member", "guest"] : ["member", "guest"];

  return (
    <>
      {isAdmin && (
        <Section
          title="Invite people"
          description="They'll get an email with a link to join. Links expire after 7 days."
        >
          <form onSubmit={onInvite} className="flex flex-wrap gap-2">
            <Input
              className="min-w-56 flex-1"
              type="email"
              placeholder="name@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Select value={role} onValueChange={(v) => setRole(v as Role)}>
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {assignable.map((r) => (
                  <SelectItem key={r} value={r}>
                    {ROLE_LABEL[r]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="submit" disabled={invite.isPending}>
              Invite
            </Button>
          </form>
          {invites.data && invites.data.length > 0 && (
            <ul className="mt-4 divide-y rounded-md border">
              {invites.data.map((i) => (
                <li key={i.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <span className="flex-1 truncate">{i.email}</span>
                  <span className="text-muted-foreground">{ROLE_LABEL[i.role]} · pending</span>
                  <Button variant="ghost" size="sm" onClick={() => revoke.mutate(i.id)}>
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
      <Section title={`Members${members.data ? ` (${members.data.length})` : ""}`}>
        <ul className="divide-y">
          {members.data?.map((m) => {
            const isSelf = m.userId === user.id;
            const canEdit =
              isAdmin && !isSelf && m.role !== "owner" && (workspace.role === "owner" || m.role !== "admin");
            return (
              <li key={m.userId} className="flex items-center gap-3 py-2.5">
                <UserAvatar user={m} className="size-8" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {m.name} {isSelf && <span className="font-normal text-muted-foreground">(you)</span>}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">{m.email}</p>
                </div>
                {canEdit ? (
                  <Select
                    value={m.role}
                    onValueChange={(r) =>
                      updateMember.mutate(
                        { userId: m.userId, role: r as Role },
                        { onError: (e) => toast.error(e.message) },
                      )
                    }
                  >
                    <SelectTrigger className="h-8 w-28">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {assignable.map((r) => (
                        <SelectItem key={r} value={r}>
                          {ROLE_LABEL[r]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <span className="w-28 text-right text-sm text-muted-foreground">{ROLE_LABEL[m.role]}</span>
                )}
                {(canEdit || (isSelf && m.role !== "owner")) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      removeMember.mutate(m.userId, {
                        onSuccess: () => {
                          if (isSelf) {
                            setOpen(false);
                            navigate({ to: "/" });
                          }
                        },
                        onError: (e) => toast.error(e.message),
                      })
                    }
                  >
                    {isSelf ? "Leave" : "Remove"}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {!isAdmin && (
          <p className="mt-3 text-xs text-muted-foreground">Ask an admin to invite more people.</p>
        )}
      </Section>
    </>
  );
}
