import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Copy, Globe, Lock, Users } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { api, unwrap } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { UserAvatar, WorkspaceIcon } from "@/components/user-avatar";
import type { Page } from "@/features/pages/queries";
import { workspaceQuery } from "@/features/workspace/queries";

type Level = "view" | "comment" | "edit" | "full";
const LEVELS: { value: Level; label: string; hint: string }[] = [
  { value: "full", label: "Full access", hint: "Edit, share and delete" },
  { value: "edit", label: "Can edit", hint: "Edit content, not sharing" },
  { value: "comment", label: "Can comment", hint: "Read and comment" },
  { value: "view", label: "Can view", hint: "Read only" },
];

function LevelSelect({
  value,
  onChange,
  disabled,
  allowRemove,
  allowInherit,
}: {
  value: Level | "inherit";
  onChange: (v: Level | null | "inherit") => void;
  disabled?: boolean;
  allowRemove?: boolean;
  allowInherit?: string;
}) {
  return (
    <Select
      value={value}
      onValueChange={(v) => onChange(v === "remove" ? null : (v as Level | "inherit"))}
      disabled={disabled}
    >
      <SelectTrigger className="h-7 w-32 border-none text-xs shadow-none">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {allowInherit && <SelectItem value="inherit">{allowInherit}</SelectItem>}
        {LEVELS.map((l) => (
          <SelectItem key={l.value} value={l.value} title={l.hint}>
            {l.label}
          </SelectItem>
        ))}
        {allowRemove && (
          <SelectItem value="remove" className="text-destructive">
            Remove
          </SelectItem>
        )}
      </SelectContent>
    </Select>
  );
}

export function SharePopover({ page }: { page: Page }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const key = ["permissions", page.id];
  const sharing = useQuery({
    queryKey: key,
    queryFn: () => unwrap(api.GET("/api/pages/{pageId}/sharing", { params: { path: { pageId: page.id } } })),
    enabled: open,
  });
  const ws = useQuery(workspaceQuery(page.workspaceId));
  const [email, setEmail] = useState("");
  const [level, setLevel] = useState<Level>("edit");
  const [copied, setCopied] = useState(false);
  const refresh = () => {
    qc.invalidateQueries({ queryKey: key });
    qc.invalidateQueries({ queryKey: ["page", page.id] });
  };
  const onError = (e: Error) => toast.error(e.message);
  const params = { params: { path: { pageId: page.id } } };

  const invite = useMutation({
    mutationFn: () =>
      unwrap(api.POST("/api/pages/{pageId}/sharing/people", { ...params, body: { email, level } })),
    onSuccess: (r) => {
      toast.success(r.status === "invited" ? `Invite sent to ${email}` : `Shared with ${email}`);
      setEmail("");
      refresh();
    },
    onError,
  });
  const setPerson = useMutation({
    mutationFn: ({ id, level }: { id: string; level: Level | null }) =>
      unwrap(
        api.PATCH("/api/pages/{pageId}/sharing/people/{permissionId}", {
          params: { path: { pageId: page.id, permissionId: id } },
          body: { level },
        }),
      ),
    onSuccess: refresh,
    onError,
  });
  const setWorkspace = useMutation({
    mutationFn: (level: Level | null) =>
      unwrap(api.PUT("/api/pages/{pageId}/sharing/workspace", { ...params, body: { level } })),
    onSuccess: refresh,
    onError,
  });
  const setLink = useMutation({
    mutationFn: (enabled: boolean) =>
      unwrap(api.PUT("/api/pages/{pageId}/sharing/link", { ...params, body: { enabled } })),
    onSuccess: (s) => qc.setQueryData(key, s),
    onError,
  });
  const revoke = useMutation({
    mutationFn: (inviteId: string) =>
      unwrap(
        api.DELETE("/api/pages/{pageId}/sharing/invites/{inviteId}", {
          params: { path: { pageId: page.id, inviteId } },
        }),
      ),
    onSuccess: refresh,
  });

  const s = sharing.data;
  const manage = s?.canManage ?? false;

  const onInvite = (e: FormEvent) => {
    e.preventDefault();
    if (email.trim()) invite.mutate();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-8 px-3 text-[14px] font-normal text-foreground/85">
          Share
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[26rem] p-0">
        {!s ? (
          <div className="h-40 animate-pulse" />
        ) : (
          <>
            {manage && (
              <form onSubmit={onInvite} className="flex gap-2 p-3">
                <Input
                  type="email"
                  placeholder="Add people by email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-8"
                />
                <Select value={level} onValueChange={(v) => setLevel(v as Level)}>
                  <SelectTrigger className="h-8 w-28 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LEVELS.map((l) => (
                      <SelectItem key={l.value} value={l.value}>
                        {l.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button type="submit" size="sm" className="h-8" disabled={!email.trim() || invite.isPending}>
                  Invite
                </Button>
              </form>
            )}
            <div className="max-h-72 overflow-y-auto px-3 pb-3">
              {s.isPrivate ? (
                <div className="flex items-center gap-3 py-2 text-sm">
                  <span className="grid size-7 place-items-center rounded-full bg-muted">
                    <Lock className="size-3.5" />
                  </span>
                  <span className="flex-1">
                    Private page
                    <span className="block text-xs text-muted-foreground">
                      Only you, and people added here, can open it.
                    </span>
                  </span>
                </div>
              ) : (
                ws.data && (
                  <div className="flex items-center gap-3 py-2 text-sm">
                    <WorkspaceIcon ws={ws.data} className="size-7 rounded-full" />
                    <span className="min-w-0 flex-1">
                      Everyone at {ws.data.name}
                      {s.workspace.inheritedFrom && (
                        <span className="block truncate text-xs text-muted-foreground">
                          Set on {s.titles[s.workspace.inheritedFrom] || "Untitled"}
                        </span>
                      )}
                    </span>
                    <LevelSelect
                      value={(s.workspace.level ?? "full") as Level}
                      disabled={!manage || ws.data.role === "guest"}
                      allowInherit={
                        s.workspace.inheritedFrom || page.parentId ? "Same as page above" : undefined
                      }
                      onChange={(v) => setWorkspace.mutate(v === "inherit" ? null : (v as Level))}
                    />
                  </div>
                )
              )}
              {s.people.map((p) => (
                <div key={p.id} className="flex items-center gap-3 py-2 text-sm">
                  <UserAvatar user={{ id: p.userId, name: p.name, image: p.image }} className="size-7" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">
                      {p.name}{" "}
                      {p.isGuest && (
                        <span className="rounded bg-amber-500/15 px-1 text-[10px] text-amber-700 dark:text-amber-400">
                          Guest
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {p.inheritedFrom ? `Access from ${s.titles[p.inheritedFrom] || "Untitled"}` : p.email}
                    </span>
                  </span>
                  <LevelSelect
                    value={p.level}
                    disabled={!manage || Boolean(p.inheritedFrom)}
                    allowRemove
                    onChange={(v) => v !== "inherit" && setPerson.mutate({ id: p.id, level: v })}
                  />
                </div>
              ))}
              {s.pendingInvites.map((i) => (
                <div key={i.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="grid size-7 place-items-center rounded-full bg-muted">
                    <Users className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    {i.email}
                    <span className="block text-xs text-muted-foreground">
                      Invited · {LEVELS.find((l) => l.value === i.level)?.label}
                    </span>
                  </span>
                  {manage && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 text-xs"
                      onClick={() => revoke.mutate(i.id)}
                    >
                      Cancel
                    </Button>
                  )}
                </div>
              ))}
            </div>
            <Separator />
            <div className="p-3">
              <div className="flex items-center gap-3 text-sm">
                <span className="grid size-7 place-items-center rounded-full bg-muted">
                  <Globe className="size-3.5" />
                </span>
                <span className="flex-1">
                  Publish to web
                  <span className="block text-xs text-muted-foreground">
                    Anyone with the link can read this page and its sub-pages.
                  </span>
                </span>
                <Switch
                  checked={s.link?.enabled ?? false}
                  disabled={!manage}
                  onCheckedChange={(v) => setLink.mutate(v)}
                />
              </div>
              {s.link?.enabled && (
                <div className="mt-3 flex gap-2">
                  <Input
                    readOnly
                    value={s.link.url}
                    className="h-8 text-xs"
                    onFocus={(e) => e.target.select()}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8"
                    onClick={() => {
                      navigator.clipboard.writeText(s.link!.url);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    }}
                  >
                    {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}{" "}
                    {copied ? "Copied" : "Copy"}
                  </Button>
                </div>
              )}
            </div>
            {!manage && (
              <p className="border-t px-3 py-2 text-xs text-muted-foreground">
                You need full access to change sharing.
              </p>
            )}
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
