import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, MessageSquare, MoreHorizontal, RotateCcw, TextQuote, X } from "lucide-react";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { api, unwrap } from "@/api/client";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Textarea } from "@/components/ui/textarea";
import { UserAvatar } from "@/components/user-avatar";
import type { Page } from "@/features/pages/queries";
import type { SessionUser } from "@/lib/auth-client";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useActiveEditor } from "@/stores/editor";

const commentsKey = (pageId: string) => ["comments", pageId] as const;

export function useThreads(pageId: string, enabled = true) {
  return useQuery({
    queryKey: commentsKey(pageId),
    queryFn: () => unwrap(api.GET("/api/pages/{pageId}/comments", { params: { path: { pageId } } })),
    enabled,
  });
}

/** The comments button in the page header, with the number of open threads. */
export function CommentsButton({
  page,
  open,
  onToggle,
}: {
  page: Page;
  open: boolean;
  onToggle: () => void;
}) {
  const threads = useThreads(page.id);
  const openCount = threads.data?.filter((t) => !t.resolvedAt).length ?? 0;
  return (
    <Button
      variant={open ? "secondary" : "ghost"}
      size="sm"
      className="h-8 min-w-8 px-2 text-foreground/75"
      onClick={onToggle}
      aria-label="Comments"
    >
      <MessageSquare className="size-[18px]" strokeWidth={1.75} />
      {openCount > 0 && <span className="text-xs tabular-nums">{openCount}</span>}
    </Button>
  );
}

function Composer({
  placeholder,
  onSubmit,
  autoFocus,
  initial = "",
  onCancel,
}: {
  placeholder: string;
  onSubmit: (body: string) => Promise<unknown>;
  autoFocus?: boolean;
  initial?: string;
  onCancel?: () => void;
}) {
  const [body, setBody] = useState(initial);
  const [busy, setBusy] = useState(false);
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    if (!body.trim()) return;
    setBusy(true);
    try {
      await onSubmit(body.trim());
      setBody("");
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="grid gap-2">
      <Textarea
        value={body}
        autoFocus={autoFocus}
        onChange={(e) => setBody(e.target.value)}
        placeholder={placeholder}
        rows={2}
        className="min-h-0 resize-none text-sm"
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void submit();
          if (e.key === "Escape") onCancel?.();
        }}
      />
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" className="h-7" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" size="sm" className="h-7" disabled={busy || !body.trim()}>
          {initial ? "Save" : "Comment"}
        </Button>
      </div>
    </form>
  );
}

/** Side panel listing the page's comment threads. */
export function CommentsPanel({
  page,
  user,
  onClose,
  sheet,
}: {
  page: Page;
  user: SessionUser;
  onClose: () => void;
  /** Shown in a sheet from the bottom (phones): fills it, and closes when you jump to a block. */
  sheet?: boolean;
}) {
  const qc = useQueryClient();
  const threads = useThreads(page.id);
  const [showResolved, setShowResolved] = useState(false);
  const [anchor, setAnchor] = useState<{ blockId: string; quote: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const editor = useActiveEditor((s) => s.byPage[page.id]);
  const canComment = !page.inTrash && page.access !== "view";
  const refresh = () => qc.invalidateQueries({ queryKey: commentsKey(page.id) });
  const onError = (e: Error) => toast.error(e.message);

  const add = useMutation({
    mutationFn: (body: {
      body: string;
      blockId?: string | null;
      quote?: string | null;
      parentId?: string | null;
    }) => unwrap(api.POST("/api/pages/{pageId}/comments", { params: { path: { pageId: page.id } }, body })),
    onSuccess: refresh,
    onError,
  });
  const resolve = useMutation({
    mutationFn: ({ id, resolved }: { id: string; resolved: boolean }) =>
      unwrap(
        api.PUT("/api/comments/{commentId}/resolved", {
          params: { path: { commentId: id } },
          body: { resolved },
        }),
      ),
    onSuccess: refresh,
    onError,
  });
  const edit = useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      unwrap(api.PATCH("/api/comments/{commentId}", { params: { path: { commentId: id } }, body: { body } })),
    onSuccess: () => {
      setEditing(null);
      refresh();
    },
    onError,
  });
  const del = useMutation({
    mutationFn: (id: string) =>
      unwrap(api.DELETE("/api/comments/{commentId}", { params: { path: { commentId: id } } })),
    onSuccess: refresh,
    onError,
  });

  const commentOnSelection = () => {
    if (!editor) return;
    const text = editor.getSelectedText().trim();
    const block = editor.getSelection()?.blocks[0] ?? editor.getTextCursorPosition().block;
    if (!text && !block) return toast.info("Select some text in the page first.");
    setAnchor({ blockId: block.id, quote: text.slice(0, 300) });
  };

  const jumpTo = (blockId: string | null) => {
    if (!blockId) return;
    const el = document.querySelector(`[data-id="${CSS.escape(blockId)}"]`);
    if (!el) return toast.info("That text was removed from the page.");
    if (sheet) onClose();
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    el.classList.add("folio-flash");
    setTimeout(() => el.classList.remove("folio-flash"), 1600);
  };

  const list = (threads.data ?? []).filter((t) => showResolved || !t.resolvedAt);
  const resolvedCount = threads.data?.filter((t) => t.resolvedAt).length ?? 0;

  return (
    <aside
      className={cn(
        "flex shrink-0 flex-col",
        sheet ? "min-h-0 w-full flex-1" : "h-full w-80 border-l bg-background",
      )}
      aria-label="Comments"
    >
      <div className="flex h-11 items-center gap-2 border-b px-3">
        <span className="flex-1 text-sm font-medium">Comments</span>
        {resolvedCount > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7 text-xs"
            onClick={() => setShowResolved(!showResolved)}
          >
            {showResolved ? "Hide" : "Show"} resolved ({resolvedCount})
          </Button>
        )}
        <Button variant="ghost" size="icon" className="size-7" onClick={onClose} aria-label="Close comments">
          <X className="size-4" />
        </Button>
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {canComment && (
          <div className="rounded-lg border p-2">
            {anchor ? (
              <>
                <p className="mb-2 flex items-start gap-1.5 border-l-2 border-amber-400 pl-2 text-xs text-muted-foreground">
                  <span className="line-clamp-3 flex-1">{anchor.quote || "This block"}</span>
                  <button type="button" onClick={() => setAnchor(null)} aria-label="Remove quote">
                    <X className="size-3" />
                  </button>
                </p>
                <Composer
                  autoFocus
                  placeholder="Comment on this…"
                  onSubmit={(body) => add.mutateAsync({ body, ...anchor }).then(() => setAnchor(null))}
                  onCancel={() => setAnchor(null)}
                />
              </>
            ) : (
              <>
                <Composer
                  placeholder="Add a comment to the page…"
                  onSubmit={(body) => add.mutateAsync({ body })}
                />
                {editor && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="mt-1 h-7 text-xs text-muted-foreground"
                    onClick={commentOnSelection}
                  >
                    <TextQuote className="size-3.5" /> Comment on selected text
                  </Button>
                )}
              </>
            )}
          </div>
        )}
        {threads.isPending && <div className="h-24 animate-pulse rounded-lg bg-muted/40" />}
        {threads.data && list.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            {resolvedCount ? "All threads resolved." : "No comments yet."}
          </p>
        )}
        {list.map((t) => (
          <article key={t.id} className={cn("rounded-lg border p-3", t.resolvedAt && "opacity-60")}>
            {t.quote && (
              <button
                type="button"
                onClick={() => jumpTo(t.blockId)}
                className="mb-2 block w-full border-l-2 border-amber-400 pl-2 text-left text-xs text-muted-foreground hover:text-foreground"
              >
                <span className="line-clamp-2">{t.quote}</span>
              </button>
            )}
            {t.comments.map((c, i) => (
              <div key={c.id} className={cn("group/c", i > 0 && "mt-3")}>
                <div className="flex items-center gap-2">
                  <UserAvatar user={c.author} className="size-5" />
                  <span className="text-sm font-medium">{c.author.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {timeAgo(c.createdAt)}
                    {c.editedAt && " · edited"}
                  </span>
                  <span className="ml-auto flex items-center gap-0.5">
                    {i === 0 && canComment && (
                      <button
                        type="button"
                        title={t.resolvedAt ? "Re-open" : "Resolve"}
                        onClick={() => resolve.mutate({ id: t.id, resolved: !t.resolvedAt })}
                        className="grid size-6 place-items-center rounded hover:bg-accent"
                      >
                        {t.resolvedAt ? <RotateCcw className="size-3.5" /> : <Check className="size-3.5" />}
                      </button>
                    )}
                    {(c.author.id === user.id || page.access === "full") && (
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          className="grid size-6 place-items-center rounded opacity-0 hover:bg-accent group-hover/c:opacity-100 pointer-coarse:opacity-100"
                          aria-label="Comment options"
                        >
                          <MoreHorizontal className="size-3.5" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {c.author.id === user.id && (
                            <DropdownMenuItem onSelect={() => setEditing(c.id)}>Edit</DropdownMenuItem>
                          )}
                          <DropdownMenuItem variant="destructive" onSelect={() => del.mutate(c.id)}>
                            Delete {i === 0 ? "thread" : "comment"}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </span>
                </div>
                {editing === c.id ? (
                  <div className="mt-2">
                    <Composer
                      autoFocus
                      initial={c.body}
                      placeholder="Edit comment"
                      onSubmit={(body) => edit.mutateAsync({ id: c.id, body })}
                      onCancel={() => setEditing(null)}
                    />
                  </div>
                ) : (
                  <p className="mt-1 text-sm whitespace-pre-wrap">{c.body}</p>
                )}
              </div>
            ))}
            {canComment && !t.resolvedAt && (
              <div className="mt-3">
                <Composer
                  placeholder="Reply…"
                  onSubmit={(body) => add.mutateAsync({ body, parentId: t.id })}
                />
              </div>
            )}
          </article>
        ))}
      </div>
    </aside>
  );
}
