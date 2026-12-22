import { type QueryClient, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";

export type TreeItem = components["schemas"]["TreeItem"];
export type Page = components["schemas"]["Page"];
export type TrashItem = components["schemas"]["TrashItem"];
export type Section = "workspace" | "private";

export const pageKeys = {
  all: (ws: string) => ["pages", ws] as const,
  children: (ws: string, parentId: string | null, section: Section) =>
    ["pages", ws, "children", parentId ?? `root:${section}`] as const,
  favorites: (ws: string) => ["pages", ws, "favorites"] as const,
  trash: (ws: string) => ["pages", ws, "trash"] as const,
  page: (id: string) => ["page", id] as const,
};

export const childrenQuery = (workspaceId: string, parentId: string | null, section: Section = "workspace") =>
  queryOptions({
    queryKey: pageKeys.children(workspaceId, parentId, section),
    queryFn: () =>
      unwrap(
        api.GET("/api/workspaces/{workspaceId}/pages", {
          params: { path: { workspaceId }, query: { parentId: parentId ?? undefined, section } },
        }),
      ),
  });

export const favoritesQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: pageKeys.favorites(workspaceId),
    queryFn: () =>
      unwrap(api.GET("/api/workspaces/{workspaceId}/favorites", { params: { path: { workspaceId } } })),
  });

export const trashQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: pageKeys.trash(workspaceId),
    queryFn: () =>
      unwrap(api.GET("/api/workspaces/{workspaceId}/trash", { params: { path: { workspaceId } } })),
  });

export const pageQuery = (pageId: string) =>
  queryOptions({
    queryKey: pageKeys.page(pageId),
    queryFn: () => unwrap(api.GET("/api/pages/{pageId}", { params: { path: { pageId } } })),
  });

/** Updates a page's title/icon everywhere it's cached (tree, favorites, breadcrumbs). */
export function patchPageInCaches(
  qc: QueryClient,
  pageId: string,
  patch: Partial<Pick<TreeItem, "title" | "icon">>,
) {
  qc.setQueriesData<TreeItem[]>({ queryKey: ["pages"] }, (list) =>
    Array.isArray(list) ? list.map((p) => (p.id === pageId ? { ...p, ...patch } : p)) : list,
  );
  qc.setQueriesData<Page>({ queryKey: ["page"] }, (p) =>
    p && typeof p === "object" && "breadcrumbs" in p
      ? {
          ...p,
          ...(p.id === pageId ? patch : {}),
          breadcrumbs: p.breadcrumbs.map((c) => (c.id === pageId ? { ...c, ...patch } : c)),
        }
      : p,
  );
}

export function useCreatePage(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      parentId?: string | null;
      title?: string;
      icon?: string | null;
      isPrivate?: boolean;
      type?: "page" | "database";
      afterId?: string | null;
    }) => unwrap(api.POST("/api/pages", { body: { workspaceId, ...body } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) }),
  });
}

export function useUpdatePage(pageId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      title?: string;
      icon?: string | null;
      cover?: string | null;
      isLocked?: boolean;
      fullWidth?: boolean;
    }) => unwrap(api.PATCH("/api/pages/{pageId}", { params: { path: { pageId } }, body })),
    onMutate: (body) => {
      qc.setQueryData<Page>(pageKeys.page(pageId), (p) => (p ? { ...p, ...body } : p));
      if (body.title !== undefined || body.icon !== undefined) {
        const patch: Partial<Pick<TreeItem, "title" | "icon">> = {};
        if (body.title !== undefined) patch.title = body.title;
        if (body.icon !== undefined) patch.icon = body.icon;
        patchPageInCaches(qc, pageId, patch);
      }
    },
    onSuccess: (page) => {
      qc.setQueryData(pageKeys.page(pageId), page);
      if (page.type === "row" && page.parentId)
        qc.invalidateQueries({ queryKey: ["database", page.parentId, "rows"] });
    },
  });
}

export function useMovePage(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      pageId,
      ...body
    }: {
      pageId: string;
      parentId: string | null;
      isPrivate?: boolean;
      beforeId?: string | null;
      afterId?: string | null;
    }) => unwrap(api.POST("/api/pages/{pageId}/move", { params: { path: { pageId } }, body })),
    onSettled: (_d, _e, vars) => {
      qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) });
      qc.invalidateQueries({ queryKey: pageKeys.page(vars.pageId) });
    },
  });
}

export function useTrashPage(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pageId: string) =>
      unwrap(api.DELETE("/api/pages/{pageId}", { params: { path: { pageId } } })),
    onSuccess: (_d, pageId) => {
      qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) });
      qc.invalidateQueries({ queryKey: pageKeys.page(pageId) });
    },
  });
}

export function useRestorePage(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pageId: string) =>
      unwrap(api.POST("/api/pages/{pageId}/restore", { params: { path: { pageId } } })),
    onSuccess: (_d, pageId) => {
      qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) });
      qc.invalidateQueries({ queryKey: pageKeys.page(pageId) });
    },
  });
}

export function useDeleteForever(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pageId: string) =>
      unwrap(api.DELETE("/api/pages/{pageId}/permanent", { params: { path: { pageId } } })),
    onSuccess: (_d, pageId) => {
      qc.invalidateQueries({ queryKey: pageKeys.trash(workspaceId) });
      qc.removeQueries({ queryKey: pageKeys.page(pageId) });
    },
  });
}

export function useDuplicatePage(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pageId: string) =>
      unwrap(api.POST("/api/pages/{pageId}/duplicate", { params: { path: { pageId } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) }),
  });
}

export function useFavorite(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ pageId, favorite }: { pageId: string; favorite: boolean }) =>
      unwrap(api.PUT("/api/pages/{pageId}/favorite", { params: { path: { pageId } }, body: { favorite } })),
    onMutate: ({ pageId, favorite }) => {
      qc.setQueryData<Page>(pageKeys.page(pageId), (p) => (p ? { ...p, isFavorite: favorite } : p));
    },
    onSettled: () => qc.invalidateQueries({ queryKey: pageKeys.favorites(workspaceId) }),
  });
}
