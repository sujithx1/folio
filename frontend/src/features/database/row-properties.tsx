import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import type { Page } from "@/features/pages/queries";
import { type CellContext, EditableCell } from "./cells";
import { AddPropertyButton, PropIcon } from "./property-menu";
import { databaseQuery, rowsQuery, useUpdateRow } from "./queries";

/** The list of a row's values, shown at the top of the row's page. */
export function RowProperties({ page, editable }: { page: Page; editable: boolean }) {
  const databaseId = page.parentId!;
  const db = useQuery(databaseQuery(databaseId));
  const rows = useQuery(rowsQuery(databaseId, undefined));
  const update = useUpdateRow(databaseId);
  const row = rows.data?.rows.find((r) => r.id === page.id);
  if (!db.data || !row) return <div className="my-4 h-24 animate-pulse rounded-md bg-muted/40" />;

  const canEdit = editable && !db.data.locked && (db.data.access === "edit" || db.data.access === "full");
  const ctx: CellContext = {
    databaseId,
    workspaceId: db.data.workspaceId,
    linked: rows.data?.linked ?? {},
    editable: canEdit,
    onChange: (rowId, patch) =>
      update.mutate({ rowId, ...patch }, { onError: (e) => toast.error(e.message) }),
  };

  return (
    <div className="my-4 grid gap-0.5 border-b pb-4">
      {db.data.properties
        .filter((p) => p.type !== "title")
        .map((p) => (
          <div key={p.id} className="flex min-h-9 items-start gap-2">
            <div className="flex w-40 shrink-0 items-center gap-1.5 pt-2 text-sm text-muted-foreground">
              <PropIcon type={p.type} /> <span className="truncate">{p.name}</span>
            </div>
            <div className="min-w-0 flex-1 rounded-md">
              <EditableCell prop={p} row={row} ctx={ctx} compact className="rounded-md" />
            </div>
          </div>
        ))}
      {canEdit && (
        <div className="flex items-center gap-1 text-sm text-muted-foreground">
          <AddPropertyButton db={db.data} className="w-auto px-2" /> Add a property
        </div>
      )}
    </div>
  );
}
