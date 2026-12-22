import { z } from "@hono/zod-openapi";

export { z };

export const json = <T extends z.ZodType>(schema: T, description = "OK") => ({
  description,
  content: { "application/json": { schema } },
});

export const body = <T extends z.ZodType>(schema: T) => ({
  body: { content: { "application/json": { schema } }, required: true },
});

export const ErrorSchema = z.object({ error: z.string() }).openapi("Error");
export const errors = {
  400: json(ErrorSchema, "Bad request"),
  401: json(ErrorSchema, "Not signed in"),
  403: json(ErrorSchema, "No access"),
  404: json(ErrorSchema, "Not found"),
};

export const Ok = z.object({ ok: z.literal(true) }).openapi("Ok");
export const ok = { ok: true as const };

export const uuid = () => z.string().uuid();

export const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
