import { OpenAPIHono } from "@hono/zod-openapi";
import { Scalar } from "@scalar/hono-api-reference";
import { bodyLimit } from "hono/body-limit";
import { contextStorage } from "hono/context-storage";
import { cors } from "hono/cors";
import { csrf } from "hono/csrf";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { requestId } from "hono/request-id";
import { secureHeaders } from "hono/secure-headers";
import { auth, authFeatures } from "./auth";
import { sessionMiddleware } from "./auth/middleware";
import { env } from "./env";
import { withBasePath } from "./lib/base-path";
import { isAllowedOrigin } from "./lib/origins";
import { rateLimit } from "./lib/rate-limit";
import type { AppEnv } from "./lib/types";
import { commentsRouter } from "./routes/comments";
import { contentRouter } from "./routes/content";
import { databasesRouter } from "./routes/databases";
import { health } from "./routes/health";
import { pagesRouter } from "./routes/pages";
import { searchRouter } from "./routes/search";
import { publicRouter, sharingRouter } from "./routes/sharing";
import { workspacesRouter } from "./routes/workspaces";

export function createApp() {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(
          {
            error: "Validation failed",
            issues: result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
          },
          400,
        );
      }
    },
  });

  app.use("*", contextStorage());
  app.use("*", requestId());
  if (env.NODE_ENV !== "test") app.use("*", logger());
  app.use("*", secureHeaders({ crossOriginResourcePolicy: "cross-origin" }));
  app.use(
    "*",
    cors({
      // Echo the caller's origin when it is allowed (the frontend, the mobile app, or any origin
      // when origins are open): a literal "*" can't carry cookies.
      origin: (origin) => (origin && isAllowedOrigin(origin) ? origin : null),
      credentials: true,
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
      // The app reads its login token from this header after signing in.
      exposeHeaders: ["set-auth-token"],
    }),
  );

  app.onError((err, c) => {
    if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
    console.error(err);
    return c.json({ error: "Something went wrong" }, 500);
  });
  app.notFound((c) => c.json({ error: "Not found" }, 404));

  // Better Auth handles everything under /api/auth.
  // Better Auth routes on its public URL, which includes API_URL's path prefix (if any).
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(withBasePath(c.req.raw)));
  app.get("/api/auth-features", (c) => c.json(authFeatures));

  app.route("/", health);

  app.use("/api/*", sessionMiddleware);
  // Reject cross-site form posts; the browser app always sends its own Origin.
  app.use("/api/*", csrf({ origin: (origin) => isAllowedOrigin(origin) }));
  // CSV imports can be large; everything else is small JSON.
  app.use("/api/workspaces/:id/import/*", bodyLimit({ maxSize: 25 * 1024 * 1024 }));
  app.use("/api/*", async (c, next) => {
    if (c.req.path.includes("/import/")) return next();
    return bodyLimit({
      maxSize: 2 * 1024 * 1024,
      onError: (c) => c.json({ error: "Request too large" }, 413),
    })(c, next);
  });
  app.use("/api/*", rateLimit({ name: "api", perMinute: 600, burst: 120 }));
  app.on(
    ["POST", "PUT", "PATCH", "DELETE"],
    "/api/*",
    rateLimit({ name: "write", perMinute: 240, burst: 60 }),
  );
  app.use("/public/*", rateLimit({ name: "public", perMinute: 120 }));
  app.route("/api", workspacesRouter);
  app.route("/api", pagesRouter);
  app.route("/api", searchRouter);
  app.route("/api", databasesRouter);
  app.route("/api", sharingRouter);
  app.route("/api", commentsRouter);
  app.route("/api", contentRouter);
  // Public, read-only pages. Kept outside /api so no auth middleware applies.
  app.route("/public", publicRouter);

  app.doc31("/openapi.json", {
    openapi: "3.1.0",
    info: { title: "Folio API", version: "0.1.0" },
  });
  app.get("/docs", Scalar({ url: "/openapi.json", pageTitle: "Folio API" }));

  return app;
}
