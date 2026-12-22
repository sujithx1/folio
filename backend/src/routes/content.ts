import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { requireAuth } from "../auth/middleware";
import { body, errors, json, Ok, ok, uuid, z } from "../lib/openapi";
import type { AuthedEnv } from "../lib/types";
import { importCsv } from "../services/import";
import * as templates from "../services/templates";
import * as versions from "../services/versions";

export const contentRouter = new OpenAPIHono<AuthedEnv>();
contentRouter.use("*", requireAuth);

const PageParams = z.object({ pageId: uuid() });

// ── Version history ──

contentRouter.openapi(
  createRoute({
    method: "get",
    path: "/pages/{pageId}/versions",
    tags: ["History"],
    request: { params: PageParams },
    responses: {
      200: json(
        z.array(
          z.object({
            id: z.string(),
            title: z.string(),
            createdAt: z.string(),
            createdBy: z.string().nullable(),
          }),
        ),
      ),
      ...errors,
    },
  }),
  async (c) => c.json(await versions.listVersions(c.get("user").id, c.req.valid("param").pageId), 200),
);

const VersionParams = z.object({ pageId: uuid(), versionId: uuid() });

contentRouter.openapi(
  createRoute({
    method: "get",
    path: "/pages/{pageId}/versions/{versionId}",
    tags: ["History"],
    request: { params: VersionParams },
    responses: {
      200: json(z.object({ id: z.string(), title: z.string(), createdAt: z.string(), content: z.string() })),
      ...errors,
    },
  }),
  async (c) => {
    const { pageId, versionId } = c.req.valid("param");
    return c.json(await versions.getVersion(c.get("user").id, pageId, versionId), 200);
  },
);

contentRouter.openapi(
  createRoute({
    method: "post",
    path: "/pages/{pageId}/versions/{versionId}/restore",
    tags: ["History"],
    request: { params: VersionParams },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    const { pageId, versionId } = c.req.valid("param");
    await versions.restoreVersion(c.get("user").id, pageId, versionId);
    return c.json(ok, 200);
  },
);

// ── Templates ──

contentRouter.openapi(
  createRoute({
    method: "put",
    path: "/pages/{pageId}/template",
    tags: ["Templates"],
    request: { params: PageParams, ...body(z.object({ isTemplate: z.boolean() })) },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await templates.setTemplate(
      c.get("user").id,
      c.req.valid("param").pageId,
      c.req.valid("json").isTemplate,
    );
    return c.json(ok, 200);
  },
);

contentRouter.openapi(
  createRoute({
    method: "get",
    path: "/workspaces/{workspaceId}/templates",
    tags: ["Templates"],
    request: { params: z.object({ workspaceId: uuid() }) },
    responses: {
      200: json(
        z.array(
          z.object({
            id: z.string(),
            title: z.string(),
            icon: z.string().nullable(),
            type: z.enum(["page", "database", "row"]),
          }),
        ),
      ),
      ...errors,
    },
  }),
  async (c) => c.json(await templates.listTemplates(c.get("user").id, c.req.valid("param").workspaceId), 200),
);

contentRouter.openapi(
  createRoute({
    method: "post",
    path: "/pages/{pageId}/use-template",
    tags: ["Templates"],
    summary: "Create a new page from this template",
    request: {
      params: PageParams,
      ...body(z.object({ parentId: uuid().nullish(), isPrivate: z.boolean().optional() })),
    },
    responses: { 201: json(z.object({ id: z.string() })), ...errors },
  }),
  async (c) =>
    c.json(
      await templates.useTemplate(c.get("user").id, c.req.valid("param").pageId, c.req.valid("json")),
      201,
    ),
);

// ── Import ──

contentRouter.openapi(
  createRoute({
    method: "post",
    path: "/workspaces/{workspaceId}/import/csv",
    tags: ["Import"],
    summary: "Create a database from CSV",
    request: {
      params: z.object({ workspaceId: uuid() }),
      ...body(
        z.object({
          title: z.string().max(500),
          csv: z.string().max(20_000_000),
          parentId: uuid().nullish(),
          isPrivate: z.boolean().optional(),
        }),
      ),
    },
    responses: { 201: json(z.object({ id: z.string(), rows: z.number(), columns: z.number() })), ...errors },
  }),
  async (c) =>
    c.json(
      await importCsv(c.get("user").id, {
        ...c.req.valid("json"),
        workspaceId: c.req.valid("param").workspaceId,
      }),
      201,
    ),
);
