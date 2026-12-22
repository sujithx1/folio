import { createMiddleware } from "hono/factory";
import { env } from "../env";
import type { AppEnv } from "./types";

type Bucket = { tokens: number; updated: number };
const buckets = new Map<string, Bucket>();

// Forget idle callers so the map doesn't grow forever.
setInterval(() => {
  const cutoff = Date.now() - 10 * 60_000;
  for (const [k, b] of buckets) if (b.updated < cutoff) buckets.delete(k);
}, 60_000).unref?.();

/**
 * Token-bucket rate limit per signed-in user (or per IP when signed out).
 * In-memory, so each API server counts separately; use Redis or Postgres for a shared limit.
 */
export function rateLimit(opts: { perMinute: number; burst?: number; name: string }) {
  const capacity = opts.burst ?? opts.perMinute;
  const refillPerMs = opts.perMinute / 60_000;
  return createMiddleware<AppEnv>(async (c, next) => {
    if (env.NODE_ENV === "test") return next();
    const who = c.get("user")?.id ?? c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "anon";
    const key = `${opts.name}:${who}`;
    const now = Date.now();
    const b = buckets.get(key) ?? { tokens: capacity, updated: now };
    b.tokens = Math.min(capacity, b.tokens + (now - b.updated) * refillPerMs);
    b.updated = now;
    if (b.tokens < 1) {
      buckets.set(key, b);
      c.header("Retry-After", String(Math.ceil((1 - b.tokens) / refillPerMs / 1000)));
      return c.json({ error: "Too many requests. Slow down a little." }, 429);
    }
    b.tokens -= 1;
    buckets.set(key, b);
    await next();
  });
}
