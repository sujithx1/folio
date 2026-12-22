import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Maximize2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageIcon } from "@/features/pages/page-tree";
import { useRowPeek } from "@/stores/peek";
import type { CellContext } from "./cells";
import { BoardView, CalendarView, GalleryView, ListView } from "./other-views";
import { databaseQuery, rowsQuery, useCreateRow, useUpdateRow } from "./queries";
import { TableView } from "./table-view";
import { Toolbar, ViewTabs } from "./toolbar";

function useActiveView(databaseId: string, viewIds: string[]) {
  const key = `folio-view:${databaseId}`;
  const [id, setId] = useState(() => localStorage.getItem(key));
  const active = id && viewIds.includes(id) ? id : viewIds[0];
  const select = (v: string) => {
    localStorage.setItem(key, v);
    setId(v);
  };
  return [active, select] as const;
}

/** A database: view tabs, toolbar, and the chosen view. Used as a full page and inline inside pages. */
export function DatabaseView({ databaseId, inline = false }: { databaseId: string; inline?: boolean }) {
  const db = useQuery(databaseQuery(databaseId));
  const viewIds = useMemo(() => db.data?.views.map((v) => v.id) ?? [], [db.data?.views]);
  const [activeId, setActive] = useActiveView(databaseId, viewIds);
  const [q, setQ] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 200);
    return () => clearTimeout(t);
  }, [q]);
  const rows = useQuery({ ...rowsQuery(databaseId, activeId, debounced), enabled: Boolean(activeId) });
  const update = useUpdateRow(databaseId);
  const create = useCreateRow(databaseId);
  const openPeek = useRowPeek((s) => s.open);

  if (db.isError) {
    return (
      <p className="rounded-md border border-dashed p-4 text-sm text-muted-foreground">
        This database was deleted or you don't have access.
      </p>
    );
  }
  if (!db.data || !activeId) {
    return (
      <div
        role="status"
        className="h-40 animate-pulse rounded-md bg-muted/40"
        aria-label="Loading database"
      />
    );
  }
  const database = db.data;
  const view = database.views.find((v) => v.id === activeId)!;
  const editable = !database.locked && (database.access === "edit" || database.access === "full");

  const ctx: CellContext = {
    databaseId,
    workspaceId: database.workspaceId,
    linked: rows.data?.linked ?? {},
    editable,
    onChange: (rowId, patch) =>
      update.mutate({ rowId, ...patch }, { onError: (e) => toast.error(e.message) }),
  };
  const onOpen = (rowId: string) => openPeek({ rowId, workspaceId: database.workspaceId });
  const onNew = (properties?: Record<string, unknown>) =>
    create.mutate(
      { properties },
      { onSuccess: ({ id }) => onOpen(id), onError: (e) => toast.error(e.message) },
    );

  const props = { db: database, view, rows: rows.data?.rows ?? [], ctx, onOpen, onNew };

  return (
    <section className={inline ? "my-2" : undefined} aria-label={database.title || "Database"}>
      {inline && (
        <div className="mb-1 flex items-center gap-2">
          <Link
            to="/w/$workspaceId/p/$pageId"
            params={{ workspaceId: database.workspaceId, pageId: database.id }}
            className="group flex min-w-0 items-center gap-1.5 text-lg font-semibold"
          >
            <PageIcon page={{ icon: database.icon, type: "database" }} />
            <span className="truncate">{database.title || "Untitled database"}</span>
            <Maximize2 className="size-3.5 text-muted-foreground opacity-0 group-hover:opacity-100" />
          </Link>
        </div>
      )}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b pb-1.5">
        <ViewTabs db={database} activeId={activeId} onSelect={setActive} editable={editable} />
        <Toolbar db={database} view={view} q={q} setQ={setQ} editable={editable} onNew={() => onNew()} />
      </div>
      {rows.isPending ? (
        <div className="h-24 animate-pulse rounded-md bg-muted/40" />
      ) : view.type === "board" ? (
        <BoardView {...props} />
      ) : view.type === "list" ? (
        <ListView {...props} />
      ) : view.type === "gallery" ? (
        <GalleryView {...props} />
      ) : view.type === "calendar" ? (
        <CalendarView {...props} />
      ) : (
        <TableView {...props} />
      )}
    </section>
  );
}
