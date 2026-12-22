import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { requireAuth } from "../auth/middleware";
import { badRequest } from "../lib/errors";
import { body, errors, json, Ok, ok, uuid, z } from "../lib/openapi";
import type { AuthedEnv } from "../lib/types";
import * as svc from "../services/databases";
import { FilterGroup as FilterGroupSchema, Sort as SortSchema } from "../services/db-query";

export const databasesRouter = new OpenAPIHono<AuthedEnv>();
databasesRouter.use("*", requireAuth);
const tags = ["Databases"];

const PropType = z
  .enum([
    "title",
    "text",
    "number",
    "select",
    "multi_select",
    "status",
    "date",
    "checkbox",
    "person",
    "url",
    "email",
    "phone",
    "relation",
    "rollup",
    "created_time",
    "created_by",
    "last_edited_time",
    "last_edited_by",
  ])
  .openapi("PropertyType");
const ViewType = z.enum(["table", "board", "list", "calendar", "gallery"]).openapi("ViewType");
const Config = z.record(z.string(), z.unknown());

const Property = z
  .object({ id: z.string(), name: z.string(), type: PropType, config: Config, position: z.string() })
  .openapi("Property");
const Sort = z.object({ propertyId: z.string(), direction: z.enum(["asc", "desc"]) }).openapi("Sort");
// Filters are nested groups; described loosely here and checked in full by the service.
const Filters = z
  .unknown()
  .openapi("Filters", { description: "{ op: 'and'|'or', conditions: (Condition|Group)[] }" });
const View = z
  .object({
    id: z.string(),
    name: z.string(),
    type: ViewType,
    filters: Filters,
    sorts: z.array(Sort),
    groupBy: z.string().nullable(),
    config: Config,
    position: z.string(),
  })
  .openapi("View");
const Database = z
  .object({
    id: z.string(),
    workspaceId: z.string(),
    title: z.string(),
    icon: z.string().nullable(),
    access: z.enum(["view", "comment", "edit", "full"]),
    locked: z.boolean(),
    properties: z.array(Property),
    views: z.array(View),
  })
  .openapi("Database");
const Row = z
  .object({
    id: z.string(),
    title: z.string(),
    icon: z.string().nullable(),
    properties: Config,
    position: z.string(),
    createdAt: z.string(),
    updatedAt: z.string(),
    createdBy: z.string(),
    updatedBy: z.string().nullable(),
  })
  .openapi("Row");

const DbParams = z.object({ databaseId: uuid() });

function parseFilters(v: unknown) {
  if (v === null || v === undefined) return v as null | undefined;
  const r = FilterGroupSchema.safeParse(v);
  if (!r.success) throw badRequest("Invalid filters");
  return r.data;
}

databasesRouter.openapi(
  createRoute({
    method: "get",
    path: "/databases/{databaseId}",
    tags,
    request: { params: DbParams },
    responses: { 200: json(Database), ...errors },
  }),
  async (c) =>
    c.json((await svc.getDatabase(c.get("user").id, c.req.valid("param").databaseId)) as never, 200),
);

databasesRouter.openapi(
  createRoute({
    method: "get",
    path: "/workspaces/{workspaceId}/databases",
    tags,
    summary: "Databases you can open, for linking",
    request: { params: z.object({ workspaceId: uuid() }) },
    responses: {
      200: json(z.array(z.object({ id: z.string(), title: z.string(), icon: z.string().nullable() }))),
      ...errors,
    },
  }),
  async (c) => c.json(await svc.listDatabases(c.get("user").id, c.req.valid("param").workspaceId), 200),
);

// ── Properties ──

databasesRouter.openapi(
  createRoute({
    method: "post",
    path: "/databases/{databaseId}/properties",
    tags,
    request: {
      params: DbParams,
      ...body(
        z.object({
          name: z.string().min(1).max(100),
          type: PropType,
          config: Config.optional(),
          afterId: uuid().nullish(),
        }),
      ),
    },
    responses: { 201: json(Property), ...errors },
  }),
  async (c) =>
    c.json(
      await svc.createProperty(c.get("user").id, c.req.valid("param").databaseId, c.req.valid("json")),
      201,
    ),
);

const PropParams = z.object({ databaseId: uuid(), propertyId: uuid() });

databasesRouter.openapi(
  createRoute({
    method: "patch",
    path: "/databases/{databaseId}/properties/{propertyId}",
    tags,
    request: {
      params: PropParams,
      ...body(
        z.object({
          name: z.string().min(1).max(100).optional(),
          type: PropType.optional(),
          config: Config.optional(),
          afterId: uuid().nullish(),
          first: z.boolean().optional(),
        }),
      ),
    },
    responses: { 200: json(Property), ...errors },
  }),
  async (c) => {
    const { databaseId, propertyId } = c.req.valid("param");
    return c.json(
      await svc.updateProperty(c.get("user").id, databaseId, propertyId, c.req.valid("json")),
      200,
    );
  },
);

databasesRouter.openapi(
  createRoute({
    method: "delete",
    path: "/databases/{databaseId}/properties/{propertyId}",
    tags,
    request: { params: PropParams },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    const { databaseId, propertyId } = c.req.valid("param");
    await svc.deleteProperty(c.get("user").id, databaseId, propertyId);
    return c.json(ok, 200);
  },
);

// ── Views ──

databasesRouter.openapi(
  createRoute({
    method: "post",
    path: "/databases/{databaseId}/views",
    tags,
    request: {
      params: DbParams,
      ...body(z.object({ name: z.string().min(1).max(100), type: ViewType, duplicateOf: uuid().optional() })),
    },
    responses: { 201: json(View), ...errors },
  }),
  async (c) =>
    c.json(
      (await svc.createView(c.get("user").id, c.req.valid("param").databaseId, c.req.valid("json"))) as never,
      201,
    ),
);

const ViewParams = z.object({ databaseId: uuid(), viewId: uuid() });

databasesRouter.openapi(
  createRoute({
    method: "patch",
    path: "/databases/{databaseId}/views/{viewId}",
    tags,
    request: {
      params: ViewParams,
      ...body(
        z.object({
          name: z.string().min(1).max(100).optional(),
          type: ViewType.optional(),
          filters: Filters.optional(),
          sorts: z.array(Sort).max(10).optional(),
          groupBy: uuid().nullish(),
          config: Config.optional(),
        }),
      ),
    },
    responses: { 200: json(View), ...errors },
  }),
  async (c) => {
    const { databaseId, viewId } = c.req.valid("param");
    const input = c.req.valid("json");
    const clean = {
      ...input,
      filters: "filters" in input ? parseFilters(input.filters) : undefined,
      sorts: input.sorts?.map((s) => SortSchema.parse(s)),
    };
    return c.json((await svc.updateView(c.get("user").id, databaseId, viewId, clean)) as never, 200);
  },
);

databasesRouter.openapi(
  createRoute({
    method: "delete",
    path: "/databases/{databaseId}/views/{viewId}",
    tags,
    request: { params: ViewParams },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    const { databaseId, viewId } = c.req.valid("param");
    await svc.deleteView(c.get("user").id, databaseId, viewId);
    return c.json(ok, 200);
  },
);

// ── Rows ──

databasesRouter.openapi(
  createRoute({
    method: "post",
    path: "/databases/{databaseId}/query",
    tags,
    summary: "Rows of a database, filtered and sorted by a view (or by filters/sorts given here)",
    request: {
      params: DbParams,
      ...body(
        z.object({
          viewId: uuid().optional(),
          q: z.string().max(200).optional(),
          filters: Filters.optional(),
          sorts: z.array(Sort).max(10).optional(),
          limit: z.number().int().min(1).max(1000).default(200),
          offset: z.number().int().min(0).default(0),
        }),
      ),
    },
    responses: {
      200: json(
        z.object({
          total: z.number(),
          rows: z.array(Row),
          linked: z.record(z.string(), z.object({ title: z.string(), icon: z.string().nullable() })),
        }),
      ),
      ...errors,
    },
  }),
  async (c) => {
    const input = c.req.valid("json");
    return c.json(
      await svc.listRows(c.get("user").id, c.req.valid("param").databaseId, {
        ...input,
        filters: "filters" in input ? parseFilters(input.filters) : undefined,
      }),
      200,
    );
  },
);

databasesRouter.openapi(
  createRoute({
    method: "post",
    path: "/databases/{databaseId}/rows",
    tags,
    request: {
      params: DbParams,
      ...body(
        z.object({
          title: z.string().max(500).optional(),
          properties: Config.optional(),
          afterId: uuid().nullish(),
          first: z.boolean().optional(),
        }),
      ),
    },
    responses: { 201: json(z.object({ id: z.string() })), ...errors },
  }),
  async (c) =>
    c.json(await svc.createRow(c.get("user").id, c.req.valid("param").databaseId, c.req.valid("json")), 201),
);

databasesRouter.openapi(
  createRoute({
    method: "post",
    path: "/databases/{databaseId}/rows/delete",
    tags,
    summary: "Move rows to the trash",
    request: { params: DbParams, ...body(z.object({ ids: z.array(uuid()).min(1).max(1000) })) },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await svc.deleteRows(c.get("user").id, c.req.valid("param").databaseId, c.req.valid("json").ids);
    return c.json(ok, 200);
  },
);

databasesRouter.openapi(
  createRoute({
    method: "get",
    path: "/databases/{databaseId}/pick",
    tags,
    summary: "Search rows by title, for relation pickers",
    request: { params: DbParams, query: z.object({ q: z.string().max(200).default("") }) },
    responses: {
      200: json(z.array(z.object({ id: z.string(), title: z.string(), icon: z.string().nullable() }))),
      ...errors,
    },
  }),
  async (c) =>
    c.json(
      await svc.pickRows(c.get("user").id, c.req.valid("param").databaseId, c.req.valid("query").q),
      200,
    ),
);

const RowParams = z.object({ rowId: uuid() });

databasesRouter.openapi(
  createRoute({
    method: "patch",
    path: "/rows/{rowId}",
    tags,
    request: {
      params: RowParams,
      ...body(
        z.object({
          title: z.string().max(500).optional(),
          icon: z.string().max(16).nullish(),
          properties: Config.optional(),
        }),
      ),
    },
    responses: { 200: json(z.object({ id: z.string() })), ...errors },
  }),
  async (c) =>
    c.json(await svc.updateRow(c.get("user").id, c.req.valid("param").rowId, c.req.valid("json")), 200),
);

databasesRouter.openapi(
  createRoute({
    method: "post",
    path: "/rows/{rowId}/move",
    tags,
    request: {
      params: RowParams,
      ...body(z.object({ afterId: uuid().nullish(), beforeId: uuid().nullish() })),
    },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await svc.moveRow(c.get("user").id, c.req.valid("param").rowId, c.req.valid("json"));
    return c.json(ok, 200);
  },
);
