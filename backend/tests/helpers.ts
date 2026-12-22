import { createApp } from "../src/app";
import { sqlClient } from "../src/db/client";

export const app = createApp();
const ORIGIN = process.env.WEB_URL ?? "http://localhost:5180";

/** Empties every table, so each test file starts clean. */
export async function resetDb() {
  await sqlClient.unsafe(`
    truncate table comments, page_versions, page_chunks, page_search, page_content, page_permissions, share_links,
      favorites, db_views, db_properties, pages, invitations, workspace_members, workspaces,
      verification, account, session, "user" restart identity cascade
  `);
}

export type Client = {
  cookie: string;
  userId: string;
  call: <T = unknown>(method: string, path: string, body?: unknown) => Promise<{ status: number; data: T }>;
};

/** Signs up a user and returns a client that sends their session cookie. */
export async function signUp(name: string, email: string): Promise<Client> {
  const res = await app.request("/api/auth/sign-up/email", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: ORIGIN },
    body: JSON.stringify({ name, email, password: "password123" }),
  });
  if (res.status !== 200) throw new Error(`sign-up failed: ${res.status} ${await res.text()}`);
  const cookie = res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const { user } = (await res.json()) as { user: { id: string } };
  const call = async <T>(method: string, path: string, body?: unknown) => {
    const r = await app.request(path, {
      method,
      headers: { Cookie: cookie, Origin: ORIGIN, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    return { status: r.status, data: (text ? JSON.parse(text) : null) as T };
  };
  return { cookie, userId: user.id, call };
}
