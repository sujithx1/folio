import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";

export type Database = Omit<components["schemas"]["Database"], "views"> & { views: View[] };
export type Property = components["schemas"]["Property"];
export type PropertyType = components["schemas"]["PropertyType"];
export type ViewType = components["schemas"]["ViewType"];
export type Row = components["schemas"]["Row"];
export type Sort = components["schemas"]["Sort"];
export type Condition = { propertyId: string; operator: string; value?: unknown };
export type FilterGroup = { op: "and" | "or"; conditions: (Condition | FilterGroup)[] };
export type View = Omit<components["schemas"]["View"], "filters"> & { filters: FilterGroup | null };
export type SelectOption = {
  id: string;
  name: string;
  color: string;
  group?: "todo" | "in_progress" | "done";
};
export type DateValue = { start: string; end?: string; time?: boolean };
export type RowsResult = {
  total: number;
  rows: Row[];
  linked: Record<string, { title: string; icon: string | null }>;
};

export const dbKeys = {
  db: (id: string) => ["database", id] as const,
  rows: (id: string, viewId: string | undefined, q: string) =>
    ["database", id, "rows", viewId ?? "", q] as const,
};

export const databaseQuery = (databaseId: string) =>
  queryOptions({
    queryKey: dbKeys.db(databaseId),
    queryFn: async () =>
      (await unwrap(
        api.GET("/api/databases/{databaseId}", { params: { path: { databaseId } } }),
      )) as unknown as Database,
  });

export const rowsQuery = (databaseId: string, viewId: string | undefined, q = "") =>
  queryOptions({
    queryKey: dbKeys.rows(databaseId, viewId, q),
    queryFn: async () =>
      (await unwrap(
        api.POST("/api/databases/{databaseId}/query", {
          params: { path: { databaseId } },
          body: { viewId, q: q || undefined, limit: 1000, offset: 0 },
        }),
      )) as RowsResult,
    placeholderData: keepPreviousData,
  });

export const optionsOf = (p: Property) => (p.config.options as SelectOption[] | undefined) ?? [];

function useDb(databaseId: string) {
  const qc = useQueryClient();
  const invalidate = () => qc.invalidateQueries({ queryKey: dbKeys.db(databaseId) });
  return { qc, invalidate };
}

export function useCreateProperty(databaseId: string) {
  const { invalidate } = useDb(databaseId);
  return useMutation({
    mutationFn: (body: {
      name: string;
      type: PropertyType;
      config?: Record<string, unknown>;
      afterId?: string | null;
    }) =>
      unwrap(api.POST("/api/databases/{databaseId}/properties", { params: { path: { databaseId } }, body })),
    onSuccess: invalidate,
  });
}

export function useUpdateProperty(databaseId: string) {
  const { qc, invalidate } = useDb(databaseId);
  return useMutation({
    mutationFn: ({
      propertyId,
      ...body
    }: {
      propertyId: string;
      name?: string;
      type?: PropertyType;
      config?: Record<string, unknown>;
      afterId?: string | null;
      first?: boolean;
    }) =>
      unwrap(
        api.PATCH("/api/databases/{databaseId}/properties/{propertyId}", {
          params: { path: { databaseId, propertyId } },
          body,
        }),
      ),
    onMutate: ({ propertyId, name, config }) => {
      qc.setQueryData<Database>(dbKeys.db(databaseId), (d) =>
        d
          ? {
              ...d,
              properties: d.properties.map((p) =>
                p.id === propertyId
                  ? {
                      ...p,
                      ...(name ? { name } : {}),
                      ...(config ? { config: { ...p.config, ...config } } : {}),
                    }
                  : p,
              ),
            }
          : d,
      );
    },
    onSettled: (_d, _e, vars) => {
      invalidate();
      if (vars.type) qc.invalidateQueries({ queryKey: ["database", databaseId, "rows"] });
    },
  });
}

export function useDeleteProperty(databaseId: string) {
  const { qc, invalidate } = useDb(databaseId);
  return useMutation({
    mutationFn: (propertyId: string) =>
      unwrap(
        api.DELETE("/api/databases/{databaseId}/properties/{propertyId}", {
          params: { path: { databaseId, propertyId } },
        }),
      ),
    onSuccess: () => {
      invalidate();
      qc.invalidateQueries({ queryKey: ["database", databaseId, "rows"] });
    },
  });
}

export function useCreateView(databaseId: string) {
  const { invalidate } = useDb(databaseId);
  return useMutation({
    mutationFn: (body: { name: string; type: ViewType; duplicateOf?: string }) =>
      unwrap(api.POST("/api/databases/{databaseId}/views", { params: { path: { databaseId } }, body })),
    onSuccess: invalidate,
  });
}

export function useUpdateView(databaseId: string) {
  const { qc, invalidate } = useDb(databaseId);
  return useMutation({
    mutationFn: ({
      viewId,
      ...body
    }: {
      viewId: string;
      name?: string;
      type?: ViewType;
      filters?: FilterGroup | null;
      sorts?: Sort[];
      groupBy?: string | null;
      config?: Record<string, unknown>;
    }) =>
      unwrap(
        api.PATCH("/api/databases/{databaseId}/views/{viewId}", {
          params: { path: { databaseId, viewId } },
          body,
        }),
      ),
    onMutate: ({ viewId, ...patch }) => {
      qc.setQueryData<Database>(dbKeys.db(databaseId), (d) =>
        d
          ? {
              ...d,
              views: d.views.map((v) =>
                v.id === viewId
                  ? ({
                      ...v,
                      ...patch,
                      config: patch.config ? { ...v.config, ...patch.config } : v.config,
                    } as View)
                  : v,
              ),
            }
          : d,
      );
    },
    onSettled: (_d, _e, vars) => {
      invalidate();
      if (vars.filters !== undefined || vars.sorts !== undefined)
        qc.invalidateQueries({ queryKey: ["database", databaseId, "rows", vars.viewId] });
    },
  });
}

export function useDeleteView(databaseId: string) {
  const { invalidate } = useDb(databaseId);
  return useMutation({
    mutationFn: (viewId: string) =>
      unwrap(
        api.DELETE("/api/databases/{databaseId}/views/{viewId}", {
          params: { path: { databaseId, viewId } },
        }),
      ),
    onSuccess: invalidate,
  });
}

export function useCreateRow(databaseId: string) {
  const { qc } = useDb(databaseId);
  return useMutation({
    mutationFn: (body: {
      title?: string;
      properties?: Record<string, unknown>;
      afterId?: string | null;
      first?: boolean;
    }) => unwrap(api.POST("/api/databases/{databaseId}/rows", { params: { path: { databaseId } }, body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["database", databaseId, "rows"] }),
  });
}

/** Edits a row, updating every cached view of the database right away. */
export function useUpdateRow(databaseId: string) {
  const { qc } = useDb(databaseId);
  return useMutation({
    mutationFn: ({
      rowId,
      ...body
    }: {
      rowId: string;
      title?: string;
      icon?: string | null;
      properties?: Record<string, unknown>;
    }) => unwrap(api.PATCH("/api/rows/{rowId}", { params: { path: { rowId } }, body })),
    onMutate: ({ rowId, title, icon, properties }) => {
      qc.setQueriesData<RowsResult>({ queryKey: ["database", databaseId, "rows"] }, (r) =>
        r
          ? {
              ...r,
              rows: r.rows.map((row) =>
                row.id === rowId
                  ? {
                      ...row,
                      ...(title !== undefined ? { title } : {}),
                      ...(icon !== undefined ? { icon } : {}),
                      properties: { ...row.properties, ...(properties ?? {}) },
                    }
                  : row,
              ),
            }
          : r,
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["database", databaseId, "rows"] }),
  });
}

export function useDeleteRows(databaseId: string) {
  const { qc } = useDb(databaseId);
  return useMutation({
    mutationFn: (ids: string[]) =>
      unwrap(
        api.POST("/api/databases/{databaseId}/rows/delete", {
          params: { path: { databaseId } },
          body: { ids },
        }),
      ),
    onMutate: (ids) => {
      qc.setQueriesData<RowsResult>({ queryKey: ["database", databaseId, "rows"] }, (r) =>
        r ? { ...r, total: r.total - ids.length, rows: r.rows.filter((row) => !ids.includes(row.id)) } : r,
      );
    },
    onSettled: () => qc.invalidateQueries({ queryKey: ["database", databaseId, "rows"] }),
  });
}

export function useMoveRow(databaseId: string) {
  const { qc } = useDb(databaseId);
  return useMutation({
    mutationFn: ({ rowId, ...body }: { rowId: string; afterId?: string | null; beforeId?: string | null }) =>
      unwrap(api.POST("/api/rows/{rowId}/move", { params: { path: { rowId } }, body })),
    onSettled: () => qc.invalidateQueries({ queryKey: ["database", databaseId, "rows"] }),
  });
}
