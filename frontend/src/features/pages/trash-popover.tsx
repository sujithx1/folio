import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { SidebarItem } from "@/features/shell/sidebar";
import { cn } from "@/lib/utils";
import { PageIcon } from "./page-tree";
import { trashQuery, useDeleteForever, useRestorePage } from "./queries";

/** The pages in the trash, with search, restore and delete forever. `touch` makes the rows finger-sized. */
function TrashList({
  workspaceId,
  enabled,
  touch,
  onOpenPage,
}: {
  workspaceId: string;
  enabled: boolean;
  touch?: boolean;
  onOpenPage: () => void;
}) {
  const [q, setQ] = useState("");
  const trash = useQuery({ ...trashQuery(workspaceId), enabled });
  const restore = useRestorePage(workspaceId);
  const del = useDeleteForever(workspaceId);
  const navigate = useNavigate();
  const items = (trash.data ?? []).filter((t) =>
    (t.title || "Untitled").toLowerCase().includes(q.toLowerCase()),
  );
  const action = cn("grid place-items-center rounded-md", touch ? "size-10" : "size-7");

  return (
    <>
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search pages in trash"
        className={touch ? "h-11 rounded-xl bg-card px-3.5" : "h-8"}
      />
      <ScrollArea className={cn("mt-2", touch ? "h-[46svh]" : "h-72")}>
        {trash.isPending && <p className="p-4 text-center text-sm text-muted-foreground">Loading…</p>}
        {trash.data && items.length === 0 && (
          <p className="p-8 text-center text-sm text-muted-foreground">
            {q ? "No matches" : "Trash is empty"}
          </p>
        )}
        {items.map((t) => (
          <div
            key={t.id}
            className={cn(
              "group flex items-center gap-2 rounded-md hover:bg-accent",
              touch ? "min-h-[52px] px-1" : "px-2 py-1.5",
            )}
          >
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
              onClick={() => {
                onOpenPage();
                navigate({ to: "/w/$workspaceId/p/$pageId", params: { workspaceId, pageId: t.id } });
              }}
            >
              <PageIcon page={t} />
              <span className="min-w-0">
                <span className={cn("block truncate", touch ? "text-[16px]" : "text-sm")}>
                  {t.title || "Untitled"}
                </span>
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
              aria-label="Restore"
              className={cn(action, "hover:bg-foreground/10")}
              onClick={() => restore.mutate(t.id, { onSuccess: () => toast.success("Page restored") })}
            >
              <RotateCcw className={cn("text-muted-foreground", touch ? "size-5" : "size-4")} />
            </button>
            <button
              type="button"
              title="Delete forever"
              aria-label="Delete forever"
              className={cn(action, "hover:bg-destructive/10")}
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
              <Trash2 className={cn("text-muted-foreground", touch ? "size-5" : "size-4")} />
            </button>
          </div>
        ))}
      </ScrollArea>
      <p className="border-t px-2 pt-2 text-xs text-muted-foreground">
        Pages stay here until you delete them forever.
      </p>
    </>
  );
}

export function TrashPopover({ workspaceId }: { workspaceId: string }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div>
          <SidebarItem icon={Trash2} label="Trash" />
        </div>
      </PopoverTrigger>
      <PopoverContent side="right" align="end" className="w-96 p-2">
        <TrashList workspaceId={workspaceId} enabled={open} onOpenPage={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

/** The trash as a sheet from the bottom, for phones. */
export function TrashSheet({
  workspaceId,
  open,
  onOpenChange,
}: {
  workspaceId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <div className="px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <DrawerTitle className="px-1 pb-3">Trash</DrawerTitle>
          <DrawerDescription className="sr-only">Pages you moved to the trash</DrawerDescription>
          <TrashList workspaceId={workspaceId} enabled={open} touch onOpenPage={() => onOpenChange(false)} />
        </div>
      </DrawerContent>
    </Drawer>
  );
}
