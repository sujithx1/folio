import { queryOptions, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { API_URL } from "@/api/client";
import type { CellContext } from "@/features/database/cells";
import { BoardView, CalendarView, GalleryView, ListView } from "@/features/database/other-views";
import type { Database, RowsResult } from "@/features/database/queries";
import { TableView } from "@/features/database/table-view";
import { VIEW_META } from "@/features/database/toolbar";
import { cn } from "@/lib/utils";

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_URL}${path}`);
  if (!res.ok)
    throw new Error(
      res.status === 404 ? "This link is off or the page was removed." : `Request failed (${res.status})`,
    );
  return res.json() as Promise<T>;
}

export type PublicPageData = {
  rootId: string;
  id: string;
  type: "page" | "database" | "row";
  title: string;
  icon: string | null;
  cover: string | null;
  fullWidth: boolean;
  updatedAt: string;
  content: string | null;
  breadcrumbs: { id: string; title: string; icon: string | null }[];
  children: { id: string; title: string; icon: string | null; type: "page" | "database" | "row" }[];
};

export const publicPageQuery = (token: string, pageId?: string) =>
  queryOptions({
    queryKey: ["public", token, pageId ?? "root"],
    queryFn: () => getJson<PublicPageData>(`/public/share/${token}${pageId ? `?pageId=${pageId}` : ""}`),
    retry: false,
  });

/** A read-only database inside a public page. */
export function PublicDatabase({ token, databaseId }: { token: string; databaseId: string }) {
  const [viewId, setViewId] = useState<string | undefined>();
  const { data, isError } = useQuery({
    queryKey: ["public", token, "db", databaseId, viewId ?? ""],
    queryFn: () =>
      getJson<{ database: Database; rows: RowsResult }>(
        `/public/share/${token}/databases/${databaseId}${viewId ? `?viewId=${viewId}` : ""}`,
      ),
    retry: false,
  });
  if (isError)
    return <p className="text-sm text-muted-foreground">This database isn't part of the shared page.</p>;
  if (!data) return <div className="h-32 animate-pulse rounded-md bg-muted/40" />;
  const db = data.database;
  const view = db.views.find((v) => v.id === viewId) ?? db.views[0]!;
  const ctx: CellContext = {
    databaseId,
    workspaceId: db.workspaceId,
    linked: data.rows.linked,
    editable: false,
    onChange: () => {},
  };
  const props = { db, view, rows: data.rows.rows, ctx, onOpen: () => {}, onNew: () => {} };
  return (
    <div className="my-2">
      <div className="mb-2 flex gap-1 border-b pb-1.5">
        {db.views.map((v) => {
          const Icon = VIEW_META[v.type].icon;
          return (
            <button
              type="button"
              key={v.id}
              onClick={() => setViewId(v.id)}
              className={cn(
                "flex h-7 items-center gap-1.5 rounded-md px-2 text-sm",
                v.id === view.id ? "bg-accent font-medium" : "text-muted-foreground",
              )}
            >
              <Icon className="size-3.5" /> {v.name}
            </button>
          );
        })}
      </div>
      {view.type === "board" ? (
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
    </div>
  );
}
