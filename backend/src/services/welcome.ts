import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { db } from "../db/client";
import { pageContent, user } from "../db/schema";
import { createDatabase, createProperty, createRow, createView, getDatabase } from "./databases";
import { FRAGMENT, onContentSaved } from "./indexing";
import { createPage } from "./pages";

/**
 * Starter content for a new workspace, beyond the "Getting started" page:
 * an "All features" page and a "Feature showcase" that uses every block,
 * with a sub-page and a small database inside it.
 *
 * The page bodies come from templates in ./welcome (made with scripts/export-welcome.ts).
 * IDs in sub-page, database and mention blocks are pointed at the new workspace's own pages.
 */
export async function createWelcomeContent(workspaceId: string, userId: string, gettingStartedId: string) {
  const [me] = await db.select({ name: user.name }).from(user).where(eq(user.id, userId));

  const allFeatures = await createPage(userId, { workspaceId, title: "All features", icon: "📋" });
  await saveContent(allFeatures.id, fromTemplate(await template("all-features")), userId);

  const showcase = await createPage(userId, { workspaceId, title: "Feature showcase", icon: "🧭" });
  const sub = await createPage(userId, {
    workspaceId,
    parentId: showcase.id,
    title: "A sub-page",
    icon: "📄",
  });
  const readingList = await createReadingList(userId, workspaceId, showcase.id);
  const today = new Date().toISOString().slice(0, 10);

  const doc = fromTemplate(await template("feature-showcase"), (el) => {
    if (el.nodeName === "subpage") {
      el.setAttribute("pageId", sub.id);
      el.setAttribute("workspaceId", workspaceId);
    } else if (el.nodeName === "database") {
      el.setAttribute("databaseId", readingList.id);
    } else if (el.nodeName === "mention") {
      el.setAttribute("workspaceId", workspaceId);
      const kind = el.getAttribute("kind");
      if (kind === "user") {
        el.setAttribute("id", userId);
        el.setAttribute("label", me?.name ?? "you");
      } else if (kind === "page") {
        el.setAttribute("id", gettingStartedId);
        el.setAttribute("label", "Getting started");
      } else if (kind === "date") {
        el.setAttribute("id", today);
      }
    }
  });
  await saveContent(showcase.id, doc, userId);
}

async function template(name: string) {
  return new Uint8Array(await Bun.file(`${import.meta.dir}/welcome/${name}.ydoc`).arrayBuffer());
}

/** A new document with the template's blocks; `fix` can change the attributes of every element. */
function fromTemplate(bytes: Uint8Array, fix?: (el: Y.XmlElement) => void) {
  const source = new Y.Doc();
  Y.applyUpdate(source, bytes);
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment(FRAGMENT);
  doc.transact(() => {
    fragment.insert(
      0,
      source
        .getXmlFragment(FRAGMENT)
        .toArray()
        .map((n) => (n as Y.XmlElement | Y.XmlText).clone()),
    );
    if (!fix) return;
    const walk = (node: Y.XmlElement | Y.XmlFragment) => {
      for (const child of node.toArray()) {
        if (child instanceof Y.XmlElement) {
          fix(child);
          walk(child);
        }
      }
    };
    walk(fragment);
  });
  return doc;
}

async function saveContent(pageId: string, doc: Y.Doc, userId: string) {
  await db.insert(pageContent).values({ pageId, ydoc: Y.encodeStateAsUpdate(doc) });
  await onContentSaved(pageId, doc, userId);
}

/** A small database of books with one property of each common type and every kind of view. */
async function createReadingList(userId: string, workspaceId: string, parentId: string) {
  const books = await createDatabase(userId, { workspaceId, parentId, title: "Reading list", icon: "📚" });
  const status = await createProperty(userId, books.id, { name: "Status", type: "status" });
  const genre = await createProperty(userId, books.id, {
    name: "Genre",
    type: "select",
    config: {
      options: [
        { name: "Fiction", color: "blue" },
        { name: "Business", color: "orange" },
        { name: "Science", color: "green" },
      ],
    },
  });
  const rating = await createProperty(userId, books.id, { name: "Rating", type: "number" });
  const finished = await createProperty(userId, books.id, { name: "Finished on", type: "date" });
  const owned = await createProperty(userId, books.id, { name: "Owned", type: "checkbox" });
  const link = await createProperty(userId, books.id, { name: "Link", type: "url" });

  const { properties } = await getDatabase(userId, books.id);
  const optionIds = (propertyId: string) =>
    ((properties.find((p) => p.id === propertyId)?.config as { options?: { id: string; name: string }[] })
      ?.options ?? []) as { id: string; name: string }[];
  const statusIds = optionIds(status.id).map((o) => o.id);
  const genreId = (name: string) => optionIds(genre.id).find((o) => o.name === name)?.id;
  const day = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  };

  const rows = [
    {
      title: "The Pragmatic Programmer",
      genre: "Business",
      status: 2,
      rating: 5,
      date: day(-12),
      owned: true,
    },
    { title: "Project Hail Mary", genre: "Fiction", status: 2, rating: 4, date: day(-3), owned: false },
    { title: "Thinking in Systems", genre: "Science", status: 1, rating: null, date: day(4), owned: true },
    { title: "Shape Up", genre: "Business", status: 0, rating: null, date: day(10), owned: false },
  ];
  for (const r of rows) {
    await createRow(userId, books.id, {
      title: r.title,
      properties: {
        [status.id]: statusIds[Math.min(r.status, statusIds.length - 1)],
        [genre.id]: genreId(r.genre),
        ...(r.rating ? { [rating.id]: r.rating } : {}),
        [finished.id]: r.date,
        [owned.id]: r.owned,
        [link.id]: "https://example.com",
      },
    });
  }
  for (const [name, type] of [
    ["Board", "board"],
    ["Calendar", "calendar"],
    ["Gallery", "gallery"],
    ["List", "list"],
  ] as const) {
    await createView(userId, books.id, { name, type });
  }
  return books;
}
