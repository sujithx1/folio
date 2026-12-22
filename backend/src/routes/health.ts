import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { sqlClient } from "../db/client";
import type { AppEnv } from "../lib/types";

export const health = new OpenAPIHono<AppEnv>();

health.openapi(
  createRoute({
    method: "get",
    path: "/health",
    tags: ["System"],
    responses: {
      200: {
        description: "Service status",
        content: {
          "application/json": { schema: z.object({ api: z.literal("ok"), db: z.enum(["ok", "down"]) }) },
        },
      },
    },
  }),
  async (c) => {
    let db: "ok" | "down" = "ok";
    try {
      await sqlClient`select 1`;
    } catch {
      db = "down";
    }
    return c.json({ api: "ok" as const, db }, 200);
  },
);
