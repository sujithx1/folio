import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { requireAuth } from "../auth/middleware";
import { body, errors, json, Ok, ok, uuid, z } from "../lib/openapi";
import type { AuthedEnv } from "../lib/types";
import * as svc from "../services/pages";

export const pagesRouter = new OpenAPIHono<AuthedEnv>();
pagesRouter.use("*", requireAuth);
const tags = ["Pages"];

const PageType = z.enum(["page", "database", "row"]).openapi("PageType");
const Level = z.enum(["view", "comment", "edit", "full"]).openapi("AccessLevel");

const TreeItem = z
  .object({
    id: z.string(),
    parentId: z.string().nullable(),
    title: z.string(),
    icon: z.string().nullable(),
    type: PageType,
    position: z.string(),
    isPrivate: z.boolean(),
    hasChildren: z.boolean(),
    updatedAt: z.string(),
  })
  .openapi("TreeItem");

const Crumb = z
  .object({ id: z.string(), title: z.string(), icon: z.string().nullable(), type: PageType })
  .openapi("Crumb");
const UserRef = z.object({ id: z.string(), name: z.string() }).openapi("UserRef");

export const Page = z
  .object({
    id: z.string(),
    workspaceId: z.string(),
    parentId: z.string().nullable(),
    type: PageType,
    title: z.string(),
    icon: z.string().nullable(),
    cover: z.string().nullable(),
    properties: z.record(z.string(), z.unknown()),
    isPrivate: z.boolean(),
    isLocked: z.boolean(),
    fullWidth: z.boolean(),
    isTemplate: z.boolean(),
    isFavorite: z.boolean(),
    createdBy: UserRef,
    // Inline (not a named schema): openapi-typescript mistypes nullable references.
    updatedBy: z.object({ id: z.string(), name: z.string() }).nullable(),
    createdAt: z.string(),
    updatedAt: z.string(),
    deletedAt: z.string().nullable(),
    inTrash: z.boolean(),
    access: Level,
    breadcrumbs: z.array(Crumb),
  })
  .openapi("Page");

const TrashItem = z
  .object({
    id: z.string(),
    title: z.string(),
    icon: z.string().nullable(),
    type: PageType,
    deletedAt: z.string(),
    parentTitle: z.string().nullable(),
  })
  .openapi("TrashItem");

const PageParams = z.object({ pageId: uuid() });
const WsParams = z.object({ workspaceId: uuid() });

pagesRouter.openapi(
  createRoute({
    method: "get",
    path: "/workspaces/{workspaceId}/pages",
    tags,
    summary: "Children of a page, or root pages of a sidebar section",
    request: {
      params: WsParams,
      query: z.object({
        parentId: uuid().optional(),
        section: z.enum(["workspace", "private"]).default("workspace"),
      }),
    },
    responses: { 200: json(z.array(TreeItem)), ...errors },
  }),
  async (c) => {
    const { workspaceId } = c.req.valid("param");
    const { parentId, section } = c.req.valid("query");
    return c.json(await svc.listChildren(c.get("user").id, workspaceId, parentId ?? null, section), 200);
  },
);

pagesRouter.openapi(
  createRoute({
    method: "post",
    path: "/pages",
    tags,
    request: body(
      z.object({
        workspaceId: uuid(),
        parentId: uuid().nullish(),
        title: z.string().max(500).optional(),
        icon: z.string().max(16).nullish(),
        isPrivate: z.boolean().optional(),
        type: z.enum(["page", "database"]).optional(),
        afterId: uuid().nullish(),
      }),
    ),
    responses: { 201: json(z.object({ id: z.string() })), ...errors },
  }),
  async (c) => {
    const input = c.req.valid("json");
    if (input.type === "database") {
      const { createDatabase } = await import("../services/databases");
      const db = await createDatabase(c.get("user").id, input);
      return c.json({ id: db.id }, 201);
    }
    const page = await svc.createPage(c.get("user").id, input);
    return c.json({ id: page.id }, 201);
  },
);

pagesRouter.openapi(
  createRoute({
    method: "get",
    path: "/pages/{pageId}",
    tags,
    request: { params: PageParams },
    responses: { 200: json(Page), ...errors },
  }),
  async (c) => c.json(await svc.getPage(c.get("user").id, c.req.valid("param").pageId), 200),
);

pagesRouter.openapi(
  createRoute({
    method: "patch",
    path: "/pages/{pageId}",
    tags,
    request: {
      params: PageParams,
      ...body(
        z.object({
          title: z.string().max(500).optional(),
          icon: z.string().max(16).nullish(),
          cover: z.string().max(2000).nullish(),
          isLocked: z.boolean().optional(),
          fullWidth: z.boolean().optional(),
        }),
      ),
    },
    responses: { 200: json(Page), ...errors },
  }),
  async (c) => {
    const input = c.req.valid("json");
    const clean = Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined));
    return c.json(await svc.updatePage(c.get("user").id, c.req.valid("param").pageId, clean), 200);
  },
);

pagesRouter.openapi(
  createRoute({
    method: "post",
    path: "/pages/{pageId}/move",
    tags,
    request: {
      params: PageParams,
      ...body(
        z.object({
          parentId: uuid().nullable(),
          isPrivate: z.boolean().optional(),
          beforeId: uuid().nullish(),
          afterId: uuid().nullish(),
        }),
      ),
    },
    responses: {
      200: json(
        z.object({
          id: z.string(),
          parentId: z.string().nullable(),
          isPrivate: z.boolean(),
          position: z.string(),
        }),
      ),
      ...errors,
    },
  }),
  async (c) =>
    c.json(await svc.movePage(c.get("user").id, c.req.valid("param").pageId, c.req.valid("json")), 200),
);

pagesRouter.openapi(
  createRoute({
    method: "post",
    path: "/pages/{pageId}/duplicate",
    tags,
    request: { params: PageParams },
    responses: { 201: json(z.object({ id: z.string() })), ...errors },
  }),
  async (c) => c.json(await svc.duplicatePage(c.get("user").id, c.req.valid("param").pageId), 201),
);

pagesRouter.openapi(
  createRoute({
    method: "delete",
    path: "/pages/{pageId}",
    tags,
    summary: "Move to trash",
    request: { params: PageParams },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await svc.trashPage(c.get("user").id, c.req.valid("param").pageId);
    return c.json(ok, 200);
  },
);

pagesRouter.openapi(
  createRoute({
    method: "post",
    path: "/pages/{pageId}/restore",
    tags,
    request: { params: PageParams },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await svc.restorePage(c.get("user").id, c.req.valid("param").pageId);
    return c.json(ok, 200);
  },
);

pagesRouter.openapi(
  createRoute({
    method: "delete",
    path: "/pages/{pageId}/permanent",
    tags,
    summary: "Delete forever (page must be in the trash)",
    request: { params: PageParams },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await svc.deletePageForever(c.get("user").id, c.req.valid("param").pageId);
    return c.json(ok, 200);
  },
);

pagesRouter.openapi(
  createRoute({
    method: "get",
    path: "/workspaces/{workspaceId}/trash",
    tags,
    request: { params: WsParams },
    responses: { 200: json(z.array(TrashItem)), ...errors },
  }),
  async (c) => c.json(await svc.listTrash(c.get("user").id, c.req.valid("param").workspaceId), 200),
);

pagesRouter.openapi(
  createRoute({
    method: "get",
    path: "/workspaces/{workspaceId}/favorites",
    tags,
    request: { params: WsParams },
    responses: { 200: json(z.array(TreeItem)), ...errors },
  }),
  async (c) => c.json(await svc.listFavorites(c.get("user").id, c.req.valid("param").workspaceId), 200),
);

pagesRouter.openapi(
  createRoute({
    method: "put",
    path: "/pages/{pageId}/favorite",
    tags,
    request: { params: PageParams, ...body(z.object({ favorite: z.boolean() })) },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await svc.setFavorite(c.get("user").id, c.req.valid("param").pageId, c.req.valid("json").favorite);
    return c.json(ok, 200);
  },
);
