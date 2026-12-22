import { beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { db } from "../src/db/client";
import { pageContent } from "../src/db/schema";
import { extractText, FRAGMENT } from "../src/services/indexing";
import { type Client, resetDb, signUp } from "./helpers";

type TreeItem = { id: string; title: string; icon: string | null; type: string };

let owner: Client;
let ws: string;
let roots: TreeItem[];

beforeAll(async () => {
  await resetDb();
  owner = await signUp("Wendy Welcome", "welcome@test.local");
  ws = (await owner.call<{ id: string }>("POST", "/api/workspaces", { name: "Fresh Co" })).data.id;
  roots = (await owner.call<TreeItem[]>("GET", `/api/workspaces/${ws}/pages`)).data;
});

const byTitle = (items: TreeItem[], title: string) => items.find((p) => p.title === title)!;

async function load(pageId: string) {
  const [row] = await db.select().from(pageContent).where(eq(pageContent.pageId, pageId));
  const doc = new Y.Doc();
  if (row) Y.applyUpdate(doc, row.ydoc);
  const elements: Y.XmlElement[] = [];
  const walk = (node: Y.XmlElement | Y.XmlFragment) => {
    for (const child of node.toArray()) {
      if (child instanceof Y.XmlElement) {
        elements.push(child);
        walk(child);
      }
    }
  };
  walk(doc.getXmlFragment(FRAGMENT));
  return { text: extractText(doc), elements };
}

describe("a new workspace", () => {
  test("starts with Getting started, All features and Feature showcase, in that order", () => {
    expect(roots.map((p) => p.title)).toEqual(["Getting started", "All features", "Feature showcase"]);
  });

  test("All features has its content", async () => {
    const { text } = await load(byTitle(roots, "All features").id);
    expect(text).toContain("Accounts and sign-in");
    expect(text).toContain("Not built yet");
  });

  test("the showcase holds a sub-page and a reading list with rows and every view", async () => {
    const showcase = byTitle(roots, "Feature showcase");
    const children = (
      await owner.call<TreeItem[]>("GET", `/api/workspaces/${ws}/pages?parentId=${showcase.id}`)
    ).data;
    expect(children.map((c) => c.title).sort()).toEqual(["A sub-page", "Reading list"]);

    const list = byTitle(children, "Reading list");
    const database = (
      await owner.call<{ views: { type: string }[]; properties: { name: string }[] }>(
        "GET",
        `/api/databases/${list.id}`,
      )
    ).data;
    expect(database.views.map((v) => v.type).sort()).toEqual(["board", "calendar", "gallery", "list", "table"]);
    expect(database.properties.map((p) => p.name)).toContain("Status");

    const rows = await owner.call<{ rows: unknown[] }>("POST", `/api/databases/${list.id}/query`, {});
    expect(rows.status).toBe(200);
    expect(rows.data.rows).toHaveLength(4);
  });

  test("the showcase's blocks point at this workspace, not the template's", async () => {
    const showcase = byTitle(roots, "Feature showcase");
    const children = (
      await owner.call<TreeItem[]>("GET", `/api/workspaces/${ws}/pages?parentId=${showcase.id}`)
    ).data;
    const { text, elements } = await load(showcase.id);
    expect(text).toContain("Try it yourself");

    const attr = (name: string) => elements.filter((e) => e.nodeName === name).map((e) => e.getAttributes());
    expect(attr("subpage")).toEqual([{ pageId: byTitle(children, "A sub-page").id, workspaceId: ws }]);
    expect(attr("database")).toEqual([{ databaseId: byTitle(children, "Reading list").id }]);

    const mentions = attr("mention");
    expect(mentions.every((m) => m.workspaceId === ws)).toBe(true);
    expect(mentions.find((m) => m.kind === "user")).toMatchObject({ id: owner.userId, label: "Wendy Welcome" });
    expect(mentions.find((m) => m.kind === "page")).toMatchObject({ id: byTitle(roots, "Getting started").id });
  });

  test("the welcome pages are searchable", async () => {
    const res = await owner.call<{ title: string }[]>("GET", `/api/workspaces/${ws}/search?q=callout`);
    expect(res.data.map((r) => r.title)).toContain("Feature showcase");
  });
});
