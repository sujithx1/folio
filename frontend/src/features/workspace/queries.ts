import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/api/client";
import type { components } from "@/api/schema";

export type Workspace = components["schemas"]["Workspace"];
export type WorkspaceListItem = components["schemas"]["WorkspaceListItem"];
export type Member = components["schemas"]["Member"];
export type Invitation = components["schemas"]["Invitation"];
export type Role = components["schemas"]["Role"];

export const workspacesQuery = queryOptions({
  queryKey: ["workspaces"],
  queryFn: () => unwrap(api.GET("/api/workspaces")),
});

export const workspaceQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: ["workspace", workspaceId],
    queryFn: () => unwrap(api.GET("/api/workspaces/{workspaceId}", { params: { path: { workspaceId } } })),
  });

export const membersQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: ["workspace", workspaceId, "members"],
    queryFn: () =>
      unwrap(api.GET("/api/workspaces/{workspaceId}/members", { params: { path: { workspaceId } } })),
  });

export const invitationsQuery = (workspaceId: string) =>
  queryOptions({
    queryKey: ["workspace", workspaceId, "invitations"],
    queryFn: () =>
      unwrap(api.GET("/api/workspaces/{workspaceId}/invitations", { params: { path: { workspaceId } } })),
  });

const LAST_KEY = "folio-last-workspace";
export const lastWorkspace = {
  get: () => localStorage.getItem(LAST_KEY),
  set: (id: string) => localStorage.setItem(LAST_KEY, id),
};

export function useCreateWorkspace() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; icon?: string | null }) =>
      unwrap(api.POST("/api/workspaces", { body })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workspaces"] }),
  });
}

export function useUpdateWorkspace(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name?: string; icon?: string | null }) =>
      unwrap(api.PATCH("/api/workspaces/{workspaceId}", { params: { path: { workspaceId } }, body })),
    onSuccess: (ws) => {
      qc.setQueryData(workspaceQuery(workspaceId).queryKey, ws);
      qc.invalidateQueries({ queryKey: ["workspaces"] });
    },
  });
}

export function useDeleteWorkspace(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      unwrap(api.DELETE("/api/workspaces/{workspaceId}", { params: { path: { workspaceId } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["workspaces"] }),
  });
}

export function useUpdateMember(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Role }) =>
      unwrap(
        api.PATCH("/api/workspaces/{workspaceId}/members/{userId}", {
          params: { path: { workspaceId, userId } },
          body: { role },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: membersQuery(workspaceId).queryKey }),
  });
}

export function useRemoveMember(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (userId: string) =>
      unwrap(
        api.DELETE("/api/workspaces/{workspaceId}/members/{userId}", {
          params: { path: { workspaceId, userId } },
        }),
      ),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: membersQuery(workspaceId).queryKey });
      qc.invalidateQueries({ queryKey: ["workspaces"] });
    },
  });
}

export function useInvite(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; role: Role }) =>
      unwrap(
        api.POST("/api/workspaces/{workspaceId}/invitations", { params: { path: { workspaceId } }, body }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: invitationsQuery(workspaceId).queryKey }),
  });
}

export function useRevokeInvite(workspaceId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invitationId: string) =>
      unwrap(
        api.DELETE("/api/workspaces/{workspaceId}/invitations/{invitationId}", {
          params: { path: { workspaceId, invitationId } },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: invitationsQuery(workspaceId).queryKey }),
  });
}
