import { CollaborationExtension } from "@blocknote/core/yjs";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import * as Y from "yjs";
import { api, unwrap } from "@/api/client";
import { useTheme } from "@/components/theme";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { schema } from "@/features/editor/blocks";
import { syntaxHighlighting } from "@/features/editor/highlighter";
import { FRAGMENT } from "@/features/editor/use-collab-doc";
import { cn } from "@/lib/utils";
import type { Page } from "./queries";

function Preview({ content }: { content: string }) {
  const { resolvedTheme } = useTheme();
  const doc = useMemo(() => {
    const d = new Y.Doc();
    Y.applyUpdate(
      d,
      Uint8Array.from(atob(content), (c) => c.charCodeAt(0)),
    );
    return d;
  }, [content]);
  const editor = useCreateBlockNote(
    {
      schema,
      extensions: [
        CollaborationExtension({
          fragment: doc.getXmlFragment(FRAGMENT),
          user: { name: "Preview", color: "#999999" },
        }),
        syntaxHighlighting(),
      ],
    },
    [doc],
  );
  return <BlockNoteView editor={editor} editable={false} theme={resolvedTheme} className="folio-editor" />;
}

/** Earlier versions of a page, saved automatically every 10 minutes of editing. */
export function HistoryDialog({
  page,
  open,
  onOpenChange,
}: {
  page: Page;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const versions = useQuery({
    queryKey: ["versions", page.id],
    queryFn: () => unwrap(api.GET("/api/pages/{pageId}/versions", { params: { path: { pageId: page.id } } })),
    enabled: open,
  });
  const [selected, setSelected] = useState<string | null>(null);
  const active = selected ?? versions.data?.[0]?.id ?? null;
  const version = useQuery({
    queryKey: ["version", page.id, active],
    queryFn: () =>
      unwrap(
        api.GET("/api/pages/{pageId}/versions/{versionId}", {
          params: { path: { pageId: page.id, versionId: active! } },
        }),
      ),
    enabled: open && Boolean(active),
  });
  const restore = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/api/pages/{pageId}/versions/{versionId}/restore", {
          params: { path: { pageId: page.id, versionId: active! } },
        }),
      ),
    onSuccess: () => {
      toast.success("Version restored. The version before it was saved to history.");
      onOpenChange(false);
    },
    onError: (e) => toast.error(e.message),
  });
  const canRestore = !page.inTrash && !page.isLocked && (page.access === "edit" || page.access === "full");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(720px,85vh)] max-w-[calc(100%-2rem)] gap-0 overflow-hidden p-0 sm:max-w-5xl">
        <DialogTitle className="sr-only">Page history</DialogTitle>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto px-8 py-6">
            {version.data ? (
              <>
                <h1 className="mb-4 text-3xl font-bold">{version.data.title || "Untitled"}</h1>
                <Preview key={version.data.id} content={version.data.content} />
              </>
            ) : versions.data?.length === 0 ? (
              <p className="pt-24 text-center text-sm text-muted-foreground">
                No versions yet. Folio saves one every 10 minutes while a page is being edited.
              </p>
            ) : (
              <div className="h-40 animate-pulse rounded-md bg-muted/40" />
            )}
          </div>
          <div className="flex justify-end gap-2 border-t p-3">
            <Button variant="ghost" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            {canRestore && (
              <Button disabled={!active || restore.isPending} onClick={() => restore.mutate()}>
                Restore this version
              </Button>
            )}
          </div>
        </div>
        <aside className="w-64 shrink-0 overflow-y-auto border-l bg-muted/30 p-2">
          <p className="px-2 py-1.5 text-xs text-muted-foreground">Versions</p>
          {versions.data?.map((v) => (
            <button
              type="button"
              key={v.id}
              onClick={() => setSelected(v.id)}
              className={cn(
                "block w-full rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent",
                v.id === active && "bg-accent font-medium",
              )}
            >
              {new Date(v.createdAt).toLocaleString(undefined, {
                month: "short",
                day: "numeric",
                hour: "numeric",
                minute: "2-digit",
              })}
              {v.createdBy && (
                <span className="block text-xs font-normal text-muted-foreground">{v.createdBy}</span>
              )}
            </button>
          ))}
        </aside>
      </DialogContent>
    </Dialog>
  );
}
