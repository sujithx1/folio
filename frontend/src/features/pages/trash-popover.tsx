import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SidebarItem } from "@/features/shell/sidebar";
import { PageIcon } from "./page-tree";
import { trashQuery, useDeleteForever, useRestorePage } from "./queries";

export function TrashPopover({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const trash = useQuery({ ...trashQuery(workspaceId), enabled: open });
  const restore = useRestorePage(workspaceId);
  const del = useDeleteForever(workspaceId);
  const navigate = useNavigate();
  const items = (trash.data ?? []).filter((t) =>
    (t.title || "Untitled").toLowerCase().includes(q.toLowerCase()),
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div>
          <SidebarItem icon={Trash2} label="Trash" />
        </div>
      </PopoverTrigger>
      <PopoverContent side="right" align="end" className="w-96 p-2">
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search pages in trash"
          className="h-8"
        />
        <ScrollArea className="mt-2 h-72">
          {trash.isPending && <p className="p-4 text-center text-sm text-muted-foreground">Loading…</p>}
          {trash.data && items.length === 0 && (
            <p className="p-8 text-center text-sm text-muted-foreground">
              {q ? "No matches" : "Trash is empty"}
            </p>
          )}
          {items.map((t) => (
            <div key={t.id} className="group flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-accent">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
                onClick={() => {
                  setOpen(false);
                  navigate({ to: "/w/$workspaceId/p/$pageId", params: { workspaceId, pageId: t.id } });
                }}
              >
                <PageIcon page={t} />
                <span className="min-w-0">
                  <span className="block truncate text-sm">{t.title || "Untitled"}</span>
                  {t.parentTitle !== null && (
                    <span className="block truncate text-xs text-muted-foreground">
                      in {t.parentTitle || "Untitled"}
                    </span>
                  )}
                </span>
              </button>
              <button
                type="button"
                title="Restore"
                className="grid size-7 place-items-center rounded hover:bg-foreground/10"
                onClick={() => restore.mutate(t.id, { onSuccess: () => toast.success("Page restored") })}
              >
                <RotateCcw className="size-4 text-muted-foreground" />
              </button>
              <button
                type="button"
                title="Delete forever"
                className="grid size-7 place-items-center rounded hover:bg-destructive/10"
                onClick={() => {
                  if (
                    confirm(
                      `Delete "${t.title || "Untitled"}" and everything inside it forever? This can't be undone.`,
                    )
                  ) {
                    del.mutate(t.id, { onSuccess: () => toast.success("Deleted forever") });
                  }
                }}
              >
                <Trash2 className="size-4 text-muted-foreground" />
              </button>
            </div>
          ))}
        </ScrollArea>
        <p className="border-t px-2 pt-2 text-xs text-muted-foreground">
          Pages stay here until you delete them forever.
        </p>
      </PopoverContent>
    </Popover>
  );
}
