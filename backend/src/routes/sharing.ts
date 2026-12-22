import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { requireAuth } from "../auth/middleware";
import { db } from "../db/client";
import { pages } from "../db/schema";
import { notFound } from "../lib/errors";
import { body, errors, json, Ok, ok, uuid, z } from "../lib/openapi";
import type { AppEnv, AuthedEnv } from "../lib/types";
import { describeDatabase, queryRows } from "../services/databases";
import * as svc from "../services/sharing";

const Level = z.enum(["view", "comment", "edit", "full"]);
const tags = ["Sharing"];

export const sharingRouter = new OpenAPIHono<AuthedEnv>();
sharingRouter.use("*", requireAuth);

const Sharing = z
  .object({
    canManage: z.boolean(),
    isPrivate: z.boolean(),
    owner: z.string().nullable(),
    workspace: z.object({ level: Level.nullable(), inheritedFrom: z.string().nullable() }),
    people: z.array(
      z.object({
        id: z.string(),
        userId: z.string(),
        name: z.string(),
        email: z.string(),
        image: z.string().nullable(),
        level: Level,
        isGuest: z.boolean(),
        inheritedFrom: z.string().nullable(),
      }),
    ),
    pendingInvites: z.array(z.object({ id: z.string(), email: z.string(), level: Level })),
    link: z.object({ enabled: z.boolean(), url: z.string() }).nullable(),
    titles: z.record(z.string(), z.string()),
    typeIsDatabase: z.boolean(),
  })
  .openapi("Sharing");

const PageParams = z.object({ pageId: uuid() });

sharingRouter.openapi(
  createRoute({
    method: "get",
    path: "/pages/{pageId}/sharing",
    tags,
    request: { params: PageParams },
    responses: { 200: json(Sharing), ...errors },
  }),
  async (c) => c.json(await svc.getSharing(c.get("user").id, c.req.valid("param").pageId), 200),
);

sharingRouter.openapi(
  createRoute({
    method: "post",
    path: "/pages/{pageId}/sharing/people",
    tags,
    summary: "Share with someone by email (members right away, others as invited guests)",
    request: { params: PageParams, ...body(z.object({ email: z.string().email(), level: Level })) },
    responses: { 200: json(z.object({ status: z.enum(["shared", "invited"]) })), ...errors },
  }),
  async (c) => {
    const { email, level } = c.req.valid("json");
    return c.json(await svc.shareWithEmail(c.get("user"), c.req.valid("param").pageId, email, level), 200);
  },
);

sharingRouter.openapi(
  createRoute({
    method: "patch",
    path: "/pages/{pageId}/sharing/people/{permissionId}",
    tags,
    summary: "Change someone's access, or remove it with level null",
    request: {
      params: z.object({ pageId: uuid(), permissionId: uuid() }),
      ...body(z.object({ level: Level.nullable() })),
    },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    const { pageId, permissionId } = c.req.valid("param");
    await svc.setUserLevel(c.get("user").id, pageId, permissionId, c.req.valid("json").level);
    return c.json(ok, 200);
  },
);

sharingRouter.openapi(
  createRoute({
    method: "put",
    path: "/pages/{pageId}/sharing/workspace",
    tags,
    summary: "What workspace members can do here (null = same as the page above)",
    request: { params: PageParams, ...body(z.object({ level: Level.nullable() })) },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await svc.setWorkspaceLevel(c.get("user").id, c.req.valid("param").pageId, c.req.valid("json").level);
    return c.json(ok, 200);
  },
);

sharingRouter.openapi(
  createRoute({
    method: "delete",
    path: "/pages/{pageId}/sharing/invites/{inviteId}",
    tags,
    request: { params: z.object({ pageId: uuid(), inviteId: uuid() }) },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    const { pageId, inviteId } = c.req.valid("param");
    await svc.revokeInvite(c.get("user").id, pageId, inviteId);
    return c.json(ok, 200);
  },
);

sharingRouter.openapi(
  createRoute({
    method: "put",
    path: "/pages/{pageId}/sharing/link",
    tags,
    summary: "Turn the public read-only link on or off",
    request: { params: PageParams, ...body(z.object({ enabled: z.boolean() })) },
    responses: { 200: json(Sharing), ...errors },
  }),
  async (c) =>
    c.json(
      await svc.setShareLink(c.get("user").id, c.req.valid("param").pageId, c.req.valid("json").enabled),
      200,
    ),
);

sharingRouter.openapi(
  createRoute({
    method: "get",
    path: "/workspaces/{workspaceId}/shared",
    tags,
    summary: "Pages shared with you directly",
    request: { params: z.object({ workspaceId: uuid() }) },
    responses: {
      200: json(
        z.array(
          z.object({
            id: z.string(),
            parentId: z.string().nullable(),
            title: z.string(),
            icon: z.string().nullable(),
            type: z.enum(["page", "database", "row"]),
            position: z.string(),
            isPrivate: z.boolean(),
            hasChildren: z.boolean(),
            updatedAt: z.string(),
          }),
        ),
      ),
      ...errors,
    },
  }),
  async (c) => c.json(await svc.sharedWithMe(c.get("user").id, c.req.valid("param").workspaceId), 200),
);

// ── Public, no sign-in ──

export const publicRouter = new OpenAPIHono<AppEnv>();

const PublicPage = z
  .object({
    rootId: z.string(),
    id: z.string(),
    type: z.enum(["page", "database", "row"]),
    title: z.string(),
    icon: z.string().nullable(),
    cover: z.string().nullable(),
    fullWidth: z.boolean(),
    properties: z.record(z.string(), z.unknown()),
    updatedAt: z.string(),
    content: z.string().nullable().describe("Yjs document, base64"),
    breadcrumbs: z.array(z.object({ id: z.string(), title: z.string(), icon: z.string().nullable() })),
    children: z.array(
      z.object({
        id: z.string(),
        title: z.string(),
        icon: z.string().nullable(),
        type: z.enum(["page", "database", "row"]),
      }),
    ),
  })
  .openapi("PublicPage");

publicRouter.openapi(
  createRoute({
    method: "get",
    path: "/share/{token}",
    tags: ["Public"],
    request: {
      params: z.object({ token: z.string().min(10).max(64) }),
      query: z.object({ pageId: uuid().optional() }),
    },
    responses: { 200: json(PublicPage), ...errors },
  }),
  async (c) => {
    c.header("Cache-Control", "no-store");
    return c.json(await svc.publicPage(c.req.valid("param").token, c.req.valid("query").pageId), 200);
  },
);

publicRouter.openapi(
  createRoute({
    method: "get",
    path: "/share/{token}/databases/{databaseId}",
    tags: ["Public"],
    request: {
      params: z.object({ token: z.string().min(10).max(64), databaseId: uuid() }),
      query: z.object({ viewId: uuid().optional() }),
    },
    responses: { 200: json(z.object({ database: z.unknown(), rows: z.unknown() })), ...errors },
  }),
  async (c) => {
    const { token, databaseId } = c.req.valid("param");
    await svc.resolvePublic(token, databaseId);
    const [page] = await db.select().from(pages).where(eq(pages.id, databaseId));
    if (page?.type !== "database") throw notFound();
    const database = await describeDatabase(page, "view", true);
    const viewId = c.req.valid("query").viewId ?? database.views[0]?.id;
    const rows = await queryRows(databaseId, { viewId, limit: 1000, offset: 0 });
    return c.json({ database, rows }, 200);
  },
);
