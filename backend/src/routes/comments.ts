import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { requireAuth } from "../auth/middleware";
import { body, errors, json, Ok, ok, uuid, z } from "../lib/openapi";
import type { AuthedEnv } from "../lib/types";
import * as svc from "../services/comments";

export const commentsRouter = new OpenAPIHono<AuthedEnv>();
commentsRouter.use("*", requireAuth);
const tags = ["Comments"];

const Comment = z.object({
  id: z.string(),
  body: z.string(),
  author: z.object({ id: z.string(), name: z.string(), image: z.string().nullable() }),
  createdAt: z.string(),
  editedAt: z.string().nullable(),
});
const Thread = z
  .object({
    id: z.string(),
    blockId: z.string().nullable(),
    quote: z.string().nullable(),
    resolvedAt: z.string().nullable(),
    comments: z.array(Comment),
  })
  .openapi("Thread");

const PageParams = z.object({ pageId: uuid() });
const IdParams = z.object({ commentId: uuid() });

commentsRouter.openapi(
  createRoute({
    method: "get",
    path: "/pages/{pageId}/comments",
    tags,
    request: { params: PageParams },
    responses: { 200: json(z.array(Thread)), ...errors },
  }),
  async (c) => c.json(await svc.listThreads(c.get("user").id, c.req.valid("param").pageId), 200),
);

commentsRouter.openapi(
  createRoute({
    method: "post",
    path: "/pages/{pageId}/comments",
    tags,
    request: {
      params: PageParams,
      ...body(
        z.object({
          body: z.string().trim().min(1).max(10_000),
          blockId: z.string().max(100).nullish(),
          quote: z.string().max(500).nullish(),
          parentId: uuid().nullish(),
        }),
      ),
    },
    responses: { 201: json(z.object({ id: z.string() })), ...errors },
  }),
  async (c) =>
    c.json(await svc.addComment(c.get("user").id, c.req.valid("param").pageId, c.req.valid("json")), 201),
);

commentsRouter.openapi(
  createRoute({
    method: "patch",
    path: "/comments/{commentId}",
    tags,
    request: { params: IdParams, ...body(z.object({ body: z.string().trim().min(1).max(10_000) })) },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await svc.editComment(c.get("user").id, c.req.valid("param").commentId, c.req.valid("json").body);
    return c.json(ok, 200);
  },
);

commentsRouter.openapi(
  createRoute({
    method: "delete",
    path: "/comments/{commentId}",
    tags,
    request: { params: IdParams },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await svc.deleteComment(c.get("user").id, c.req.valid("param").commentId);
    return c.json(ok, 200);
  },
);

commentsRouter.openapi(
  createRoute({
    method: "put",
    path: "/comments/{commentId}/resolved",
    tags,
    request: { params: IdParams, ...body(z.object({ resolved: z.boolean() })) },
    responses: { 200: json(Ok), ...errors },
  }),
  async (c) => {
    await svc.resolveThread(c.get("user").id, c.req.valid("param").commentId, c.req.valid("json").resolved);
    return c.json(ok, 200);
  },
);
