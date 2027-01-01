import { beforeAll, describe, expect, test } from "bun:test";
import { app, resetDb, signUp } from "./helpers";

const ORIGIN = process.env.WEB_URL ?? "http://localhost:5180";
let token = "";

/** A request that authenticates only with the token, never a cookie. */
const withToken = (path: string, init: RequestInit = {}, t = token) =>
  app.request(path, {
    ...init,
    headers: { Origin: ORIGIN, "Content-Type": "application/json", Authorization: `Bearer ${t}`, ...init.headers },
  });

beforeAll(async () => {
  await resetDb();
  await signUp("Toni Token", "token@test.local");
});

describe("token login", () => {
  test("signing in returns a token the browser is allowed to read", async () => {
    const res = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: { Origin: ORIGIN, "Content-Type": "application/json" },
      body: JSON.stringify({ email: "token@test.local", password: "password123" }),
    });
    expect(res.status).toBe(200);
    token = res.headers.get("set-auth-token") ?? "";
    expect(token.length).toBeGreaterThan(20);
    expect(res.headers.get("access-control-expose-headers")).toContain("set-auth-token");
  });

  test("the token alone signs requests in, without a cookie", async () => {
    const session = await withToken("/api/auth/get-session");
    expect(((await session.json()) as { user: { email: string } }).user.email).toBe("token@test.local");

    const created = await withToken("/api/workspaces", { method: "POST", body: JSON.stringify({ name: "Tokened" }) });
    expect(created.status).toBe(201);
  });

  test("a forged token is rejected", async () => {
    const forged = `${token.split(".")[0]}.not-the-real-signature`;
    const res = await withToken("/api/workspaces", { method: "POST", body: JSON.stringify({ name: "x" }) }, forged);
    expect(res.status).toBe(401);
  });

  test("signing out revokes the token", async () => {
    expect((await withToken("/api/auth/sign-out", { method: "POST", body: "{}" })).status).toBe(200);
    const res = await withToken("/api/workspaces", { method: "POST", body: JSON.stringify({ name: "after" }) });
    expect(res.status).toBe(401);
  });
});

/** The mobile app's pages have a fixed origin of their own (see lib/origins.ts). */
describe("mobile app origin", () => {
  const APP = "capacitor://localhost";
  const json = { Origin: APP, "Content-Type": "application/json" };

  test("the app can sign in and use the API with its token", async () => {
    const res = await app.request("/api/auth/sign-in/email", {
      method: "POST",
      headers: json,
      body: JSON.stringify({ email: "token@test.local", password: "password123" }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get("access-control-allow-origin")).toBe(APP);
    const appToken = res.headers.get("set-auth-token") ?? "";
    expect(appToken.length).toBeGreaterThan(20);

    const created = await app.request("/api/workspaces", {
      method: "POST",
      headers: { ...json, Authorization: `Bearer ${appToken}` },
      body: JSON.stringify({ name: "From the app" }),
    });
    expect(created.status).toBe(201);
    expect(created.headers.get("access-control-allow-origin")).toBe(APP);
  });

  test("the browser preflight for the app is answered", async () => {
    const res = await app.request("/api/workspaces", {
      method: "OPTIONS",
      headers: { Origin: APP, "Access-Control-Request-Method": "POST" },
    });
    expect(res.headers.get("access-control-allow-origin")).toBe(APP);
  });

  test("another website is still turned away", async () => {
    // No CORS header: a browser won't let that site read any answer.
    const res = await app.request("/api/workspaces", { headers: { Origin: "https://evil.example" } });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    const preflight = await app.request("/api/workspaces", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" },
    });
    expect(preflight.headers.get("access-control-allow-origin")).toBeNull();
  });
});
