import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { requireAuth } from "../auth/middleware";
import { body, errors, json, Ok, ok, uuid, z } from "../lib/openapi";
import type { AuthedEnv } from "../lib/types";
import * as svc from "../services/workspaces";

export const workspacesRouter = new OpenAPIHono<AuthedEnv>();
workspacesRouter.use("*", requireAuth);

const Role = z.enum(["owner", "admin", "member", "guest"]).openapi("Role");
const Workspace = z
  .object({
    id: z.string(),
    name: z.string(),
    icon: z.string().nullable(),
    role: Role,
    createdAt: z.string(),
  })
  .openapi("Workspace");
const WorkspaceListItem = Workspace.extend({ memberCount: z.number() }).openapi("WorkspaceListItem");
const Member = z
  .object({
    userId: z.string(),
    name: z.string(),
    email: z.string(),
    image: z.string().nullable(),
    role: Role,
    joinedAt: z.string(),
  })
  .openapi("Member");
const Invitation = z
  .object({ id: z.string(), email: z.string(), role: Role, expiresAt: z.string(), createdAt: z.string() })
  .openapi("Invitation");

const WsParams = z.object({ workspaceId: uuid() });
const tags = ["Workspaces"];

workspacesRouter.openapi(
  createRoute({
    method: "get",
    path: "/workspaces",
    tags,
    responses: { 200: json(z.array(WorkspaceListItem)), ...errors },
  }),
  async (c) => c.json(await svc.listWorkspaces(c.get("user").id), 200),
);

workspacesRouter.openapi(
  createRoute({
    method: "post",
    path: "/workspaces",
    tags,
    request: body(z.object({ name: z.string().trim().min(1).max(80), icon: z.string().max(16).nullish() })),
    responses: { 201: json(Workspace), ...errors },
  }),
  async (c) => c.json(await svc.createWorkspace(c.get("user"), c.req.valid("json")), 201),
);

workspacesRouter.openapi(
  createRoute({
    method: "get",
    path: "/workspaces/{workspaceId}",
    tags,
    request: { params: WsParams },
    responses: { 200: json(Workspace), ...errors },
  }),
  async (c) => c.json(await svc.getWorkspace(c.req.valid("param").workspaceId, c.get("user").id), 200),
);

workspacesRouter.openapi(
  createRoute({
    method: "patch",
    path: "/workspaces/{workspaceId}",
    tags,
    request: {
      params: WsParams,
      ...body(
        z.object({ name: z.string().trim().min(1).max(80).optional(), icon: z.string().max(16).nullish() }),
      ),
    },
    responses: { 200: json(Workspace), ...errors },
  }),
  async (c) =>
    c.json(
      await svc.updateWorkspace(c.req.valid("param").workspaceId, c.get("user").id, c.req.valid("json")),
      200,
    ),
);

workspacesRouter.openapi(
  createRoute({
    method: "delete",
    path: "/workspaces/{workspaceId}",
    tags,
    request: { params: WsParams },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await svc.deleteWorkspace(c.req.valid("param").workspaceId, c.get("user").id);
    return c.json(ok, 200);
  },
);

// ── Members ──

workspacesRouter.openapi(
  createRoute({
    method: "get",
    path: "/workspaces/{workspaceId}/members",
    tags,
    request: { params: WsParams },
    responses: { 200: json(z.array(Member)), ...errors },
  }),
  async (c) => c.json(await svc.listMembers(c.req.valid("param").workspaceId, c.get("user").id), 200),
);

const MemberParams = z.object({ workspaceId: uuid(), userId: z.string() });

workspacesRouter.openapi(
  createRoute({
    method: "patch",
    path: "/workspaces/{workspaceId}/members/{userId}",
    tags,
    request: { params: MemberParams, ...body(z.object({ role: Role })) },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    const { workspaceId, userId } = c.req.valid("param");
    await svc.updateMemberRole(workspaceId, c.get("user").id, userId, c.req.valid("json").role);
    return c.json(ok, 200);
  },
);

workspacesRouter.openapi(
  createRoute({
    method: "delete",
    path: "/workspaces/{workspaceId}/members/{userId}",
    tags,
    request: { params: MemberParams },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    const { workspaceId, userId } = c.req.valid("param");
    await svc.removeMember(workspaceId, c.get("user").id, userId);
    return c.json(ok, 200);
  },
);

// ── Invitations ──

workspacesRouter.openapi(
  createRoute({
    method: "get",
    path: "/workspaces/{workspaceId}/invitations",
    tags,
    request: { params: WsParams },
    responses: { 200: json(z.array(Invitation)), ...errors },
  }),
  async (c) => c.json(await svc.listInvitations(c.req.valid("param").workspaceId, c.get("user").id), 200),
);

workspacesRouter.openapi(
  createRoute({
    method: "post",
    path: "/workspaces/{workspaceId}/invitations",
    tags,
    request: {
      params: WsParams,
      ...body(z.object({ email: z.string().email(), role: Role.default("member") })),
    },
    responses: {
      201: json(Invitation.extend({ url: z.string() })),
      ...errors,
      409: json(z.object({ error: z.string() })),
    },
  }),
  async (c) =>
    c.json(
      await svc.createInvitation(c.req.valid("param").workspaceId, c.get("user"), c.req.valid("json")),
      201,
    ),
);

workspacesRouter.openapi(
  createRoute({
    method: "delete",
    path: "/workspaces/{workspaceId}/invitations/{invitationId}",
    tags,
    request: { params: z.object({ workspaceId: uuid(), invitationId: uuid() }) },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    const { workspaceId, invitationId } = c.req.valid("param");
    await svc.revokeInvitation(workspaceId, c.get("user").id, invitationId);
    return c.json(ok, 200);
  },
);

const TokenParams = z.object({ token: z.string().min(10) });

workspacesRouter.openapi(
  createRoute({
    method: "get",
    path: "/invitations/{token}",
    tags,
    request: { params: TokenParams },
    responses: {
      200: json(
        z
          .object({
            workspaceId: z.string(),
            workspaceName: z.string(),
            workspaceIcon: z.string().nullable(),
            inviterName: z.string(),
            email: z.string(),
            role: Role,
            pageTitle: z.string().nullable(),
            status: z.enum(["pending", "accepted", "expired", "wrong_account"]),
          })
          .openapi("InvitationPreview"),
      ),
      ...errors,
    },
  }),
  async (c) => c.json(await svc.previewInvitation(c.req.valid("param").token, c.get("user")), 200),
);

workspacesRouter.openapi(
  createRoute({
    method: "post",
    path: "/invitations/{token}/accept",
    tags,
    request: { params: TokenParams },
    responses: { 200: json(z.object({ workspaceId: z.string(), pageId: z.string().nullable() })), ...errors },
  }),
  async (c) => c.json(await svc.acceptInvitation(c.req.valid("param").token, c.get("user")), 200),
);
