import { beforeAll, describe, expect, test } from "bun:test";
import { type Client, resetDb, signUp } from "./helpers";

type Id = { id: string };
let owner: Client;
let member: Client;
let guest: Client;
let outsider: Client;
let ws: string;
let parent: string;
let child: string;
let sibling: string;
let privatePage: string;

beforeAll(async () => {
  await resetDb();
  owner = await signUp("Olivia Owner", "owner@test.local");
  member = await signUp("Max Member", "member@test.local");
  guest = await signUp("Gus Guest", "guest@test.local");
  outsider = await signUp("Oscar Outsider", "outsider@test.local");

  ws = (await owner.call<Id>("POST", "/api/workspaces", { name: "Test Co" })).data.id;
  const inv = await owner.call<{ url: string }>("POST", `/api/workspaces/${ws}/invitations`, { email: "member@test.local", role: "member" });
  await member.call("POST", `/api/invitations/${inv.data.url.split("/").pop()}/accept`);

  parent = (await owner.call<Id>("POST", "/api/pages", { workspaceId: ws, title: "Parent" })).data.id;
  child = (await owner.call<Id>("POST", "/api/pages", { workspaceId: ws, parentId: parent, title: "Child" })).data.id;
  sibling = (await owner.call<Id>("POST", "/api/pages", { workspaceId: ws, title: "Sibling" })).data.id;
  privatePage = (await owner.call<Id>("POST", "/api/pages", { workspaceId: ws, title: "Diary", isPrivate: true })).data.id;

  // The guest already has an account, so sharing adds them right away.
  await owner.call("POST", `/api/pages/${parent}/sharing/people`, { email: "guest@test.local", level: "comment" });
});

describe("workspace roles", () => {
  test("members can open and edit workspace pages", async () => {
    expect((await member.call("GET", `/api/pages/${sibling}`)).status).toBe(200);
    expect((await member.call("PATCH", `/api/pages/${sibling}`, { title: "Sibling!" })).status).toBe(200);
  });

  test("people outside the workspace see nothing", async () => {
    expect((await outsider.call("GET", `/api/pages/${parent}`)).status).toBe(404);
    expect((await outsider.call("GET", `/api/workspaces/${ws}`)).status).toBe(404);
  });

  test("private pages are only visible to their creator", async () => {
    expect((await owner.call("GET", `/api/pages/${privatePage}`)).status).toBe(200);
    expect((await member.call("GET", `/api/pages/${privatePage}`)).status).toBe(404);
    const list = await member.call<{ id: string }[]>("GET", `/api/workspaces/${ws}/pages?section=private`);
    expect(list.data.map((p) => p.id)).not.toContain(privatePage);
  });

  test("only owners can delete the workspace", async () => {
    expect((await member.call("DELETE", `/api/workspaces/${ws}`)).status).toBe(403);
  });
});

describe("guests", () => {
  test("see the shared page and pages inside it, and nothing else", async () => {
    expect((await guest.call("GET", `/api/pages/${parent}`)).status).toBe(200);
    expect((await guest.call("GET", `/api/pages/${child}`)).status).toBe(200);
    expect((await guest.call("GET", `/api/pages/${sibling}`)).status).toBe(404);
    expect((await guest.call<unknown[]>("GET", `/api/workspaces/${ws}/pages`)).data).toEqual([]);
  });

  test("search only returns pages they can open", async () => {
    const hits = await guest.call<{ title: string }[]>("GET", `/api/workspaces/${ws}/search?q=sibling`);
    expect(hits.data).toEqual([]);
    const found = await guest.call<{ title: string }[]>("GET", `/api/workspaces/${ws}/search?q=child`);
    expect(found.data.map((h) => h.title)).toContain("Child");
  });

  test("comment access allows comments but not edits", async () => {
    expect((await guest.call("PATCH", `/api/pages/${child}`, { title: "nope" })).status).toBe(403);
    expect((await guest.call("POST", `/api/pages/${child}/comments`, { body: "Nice" })).status).toBe(201);
  });

  test("can't reshare", async () => {
    expect((await guest.call("POST", `/api/pages/${parent}/sharing/people`, { email: "x@test.local", level: "view" })).status).toBe(403);
  });
});

describe("workspace-wide overrides", () => {
  test("view-only on a parent stops members editing below it, but not the owner", async () => {
    await owner.call("PUT", `/api/pages/${parent}/sharing/workspace`, { level: "view" });
    expect((await member.call("PATCH", `/api/pages/${child}`, { title: "x" })).status).toBe(403);
    expect((await member.call("GET", `/api/pages/${child}`)).status).toBe(200);
    expect((await owner.call("PATCH", `/api/pages/${child}`, { title: "Child" })).status).toBe(200);
    await owner.call("PUT", `/api/pages/${parent}/sharing/workspace`, { level: null });
    expect((await member.call("PATCH", `/api/pages/${child}`, { title: "Child" })).status).toBe(200);
  });
});

describe("trash and moves", () => {
  test("a page can't move inside its own sub-page", async () => {
    expect((await owner.call("POST", `/api/pages/${parent}/move`, { parentId: child })).status).toBe(400);
  });

  test("trashed pages leave the tree and come back on restore", async () => {
    await owner.call("DELETE", `/api/pages/${sibling}`);
    let roots = await owner.call<{ id: string }[]>("GET", `/api/workspaces/${ws}/pages`);
    expect(roots.data.map((p) => p.id)).not.toContain(sibling);
    await owner.call("POST", `/api/pages/${sibling}/restore`);
    roots = await owner.call<{ id: string }[]>("GET", `/api/workspaces/${ws}/pages`);
    expect(roots.data.map((p) => p.id)).toContain(sibling);
  });
});

describe("public links", () => {
  test("open the shared page and its children only, and stop when turned off", async () => {
    const s = await owner.call<{ link: { url: string } }>("PUT", `/api/pages/${parent}/sharing/link`, { enabled: true });
    const token = s.data.link.url.split("/").pop();
    expect((await outsider.call("GET", `/public/share/${token}`)).status).toBe(200);
    expect((await outsider.call("GET", `/public/share/${token}?pageId=${child}`)).status).toBe(200);
    expect((await outsider.call("GET", `/public/share/${token}?pageId=${sibling}`)).status).toBe(404);
    await owner.call("PUT", `/api/pages/${parent}/sharing/link`, { enabled: false });
    expect((await outsider.call("GET", `/public/share/${token}`)).status).toBe(404);
  });
});
