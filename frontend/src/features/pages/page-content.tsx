import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { hexColorFor } from "@/components/user-avatar";
import { CommentsButton, CommentsPanel } from "@/features/comments/comments-panel";
import { DatabaseView } from "@/features/database/database-view";
import { RowProperties } from "@/features/database/row-properties";
import type { EditorHandle } from "@/features/editor/editor";
import { Presence } from "@/features/editor/presence";
import { useCollabDoc } from "@/features/editor/use-collab-doc";
import { RelatedPages } from "@/features/search/related-pages";
import type { SessionUser } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { useRecent } from "@/stores/recent";
import { canEdit, PageHeaderBar, PageTitleBlock, TrashBanner } from "./page-view";
import { pageQuery } from "./queries";

// The editor is most of the page code, so it loads in its own chunk. loadEditor() starts the
// download as soon as we know the page has a body, while the live document is still syncing.
const loadEditor = () => import("@/features/editor/editor");
const PageEditor = lazy(() => loadEditor().then((m) => ({ default: m.PageEditor })));

function PageSkeleton() {
  return (
    <div role="status" className="space-y-3 pt-2" aria-label="Loading page">
      <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
      <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
      <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
    </div>
  );
}

/** Everything below the app chrome for one page: header, title, and the body for its type. */
export function PageContent({
  pageId,
  user,
  variant = "full",
  headerExtra,
}: {
  pageId: string;
  user: SessionUser;
  variant?: "full" | "peek";
  headerExtra?: ReactNode;
}) {
  const { data: page } = useQuery(pageQuery(pageId));
  const me = useMemo(
    () => ({ id: user.id, name: user.name, color: hexColorFor(user.id) }),
    [user.id, user.name],
  );
  const isDatabase = page?.type === "database";
  // Databases have no free-form body, so they don't need a live document.
  const collab = useCollabDoc(isDatabase ? "" : pageId, me, !isDatabase && Boolean(page));
  const editorRef = useRef<EditorHandle>(null);
  const visit = useRecent((s) => s.visit);
  const [commentsOpen, setCommentsOpen] = useState(false);

  useEffect(() => {
    if (page && !isDatabase) loadEditor();
  }, [page, isDatabase]);

  useEffect(() => {
    if (page && !page.inTrash && variant === "full") {
      visit({
        id: page.id,
        workspaceId: page.workspaceId,
        title: page.title,
        icon: page.icon,
        type: page.type,
      });
    }
  }, [page?.id, page?.title, page?.icon, page?.inTrash, visit, variant, page]);

  if (!page) return null;
  const wide = page.fullWidth || isDatabase;

  const commentsButton = (
    <CommentsButton page={page} open={commentsOpen} onToggle={() => setCommentsOpen((o) => !o)} />
  );

  return (
    <div className="flex min-h-full">
      <div className="flex min-w-0 flex-1 flex-col">
        {variant === "full" && (
          <PageHeaderBar
            page={page}
            actions={
              <>
                {headerExtra}
                <Presence collab={collab} />
                {commentsButton}
              </>
            }
          />
        )}
        {variant === "peek" && (
          <div className="flex h-11 items-center justify-end gap-2 px-3">
            {headerExtra}
            <Presence collab={collab} />
            {commentsButton}
          </div>
        )}
        <TrashBanner page={page} />
        <PageTitleBlock
          key={page.id}
          page={page}
          onEnter={() => editorRef.current?.focusStart()}
          compact={variant === "peek"}
        />
        <div
          className={cn(
            // --editor-gutter matches the side padding wherever it is under the editor's 54px.
            variant === "peek" || isDatabase
              ? "px-6 [--editor-gutter:24px] sm:px-12 sm:[--editor-gutter:48px]"
              : "px-12 [--editor-gutter:48px] sm:px-24 sm:[--editor-gutter:54px]",
            "mx-auto w-full flex-1 pb-32",
            wide ? "max-w-none" : "max-w-[52rem]",
          )}
        >
          {page.type === "row" && <RowProperties page={page} editable={canEdit(page)} />}
          {isDatabase ? (
            <DatabaseView databaseId={page.id} />
          ) : collab?.ready ? (
            <Suspense fallback={<PageSkeleton />}>
              <PageEditor
                key={pageId}
                ref={editorRef}
                collab={collab}
                user={me}
                editable={canEdit(page)}
                pageId={page.id}
                workspaceId={page.workspaceId}
              />
            </Suspense>
          ) : (
            <PageSkeleton />
          )}
          {variant === "full" && !isDatabase && (
            <RelatedPages pageId={page.id} workspaceId={page.workspaceId} />
          )}
        </div>
      </div>
      {commentsOpen && (
        <div className="sticky top-0 h-[var(--pane-h,100svh)]">
          <CommentsPanel page={page} user={user} onClose={() => setCommentsOpen(false)} />
        </div>
      )}
    </div>
  );
}
