import { createRoute, OpenAPIHono } from "@hono/zod-openapi";
import { requireAuth } from "../auth/middleware";
import { errors, json, uuid, z } from "../lib/openapi";
import type { AuthedEnv } from "../lib/types";
import { relatedPages, search } from "../services/search";

export const searchRouter = new OpenAPIHono<AuthedEnv>();
searchRouter.use("*", requireAuth);
const tags = ["Search"];

const PageType = z.enum(["page", "database", "row"]);
const SearchHit = z
  .object({
    id: z.string(),
    title: z.string(),
    icon: z.string().nullable(),
    type: PageType,
    snippet: z.string(),
    parentTitle: z.string().nullable(),
    updatedAt: z.string(),
    match: z.enum(["text", "meaning", "both"]),
  })
  .openapi("SearchHit");

searchRouter.openapi(
  createRoute({
    method: "get",
    path: "/workspaces/{workspaceId}/search",
    tags,
    summary: "Keyword + meaning search across pages you can open",
    request: {
      params: z.object({ workspaceId: uuid() }),
      query: z.object({ q: z.string().max(200), limit: z.coerce.number().int().min(1).max(50).default(20) }),
    },
    responses: { 200: json(z.array(SearchHit)), ...errors },
  }),
  async (c) => {
    const { q, limit } = c.req.valid("query");
    return c.json(await search(c.get("user").id, c.req.valid("param").workspaceId, q, limit), 200);
  },
);

searchRouter.openapi(
  createRoute({
    method: "get",
    path: "/pages/{pageId}/related",
    tags,
    request: { params: z.object({ pageId: uuid() }) },
    responses: {
      200: json(
        z.array(z.object({ id: z.string(), title: z.string(), icon: z.string().nullable(), type: PageType })),
      ),
      ...errors,
    },
  }),
  async (c) => c.json(await relatedPages(c.get("user").id, c.req.valid("param").pageId), 200),
);
