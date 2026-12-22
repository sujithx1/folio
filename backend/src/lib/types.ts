import type { OpenAPIHono } from "@hono/zod-openapi";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  emailVerified: boolean;
};

export type AppEnv = {
  Variables: {
    user: SessionUser | null;
    sessionId: string | null;
  };
};

export type AuthedEnv = {
  Variables: {
    user: SessionUser;
    sessionId: string;
  };
};

export type App = OpenAPIHono<AppEnv>;
