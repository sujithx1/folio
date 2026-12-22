import { and, desc, eq } from "drizzle-orm";
import * as Y from "yjs";
import { replaceOpenDoc } from "../collab/server";
import { db } from "../db/client";
import { pageContent, pages, pageVersions, user } from "../db/schema";
import { notFound } from "../lib/errors";
import { iso } from "../lib/openapi";
import { requirePage } from "../lib/permissions";
import { FRAGMENT, onContentSaved, onSave } from "./indexing";

const SNAPSHOT_EVERY_MS = 10 * 60_000;
const KEEP = 100;

/** Saves a snapshot when the last one is older than 10 minutes. Called after each save. */
async function maybeSnapshot(pageId: string, doc: Y.Doc, editorId: string | null, force = false) {
  const [last] = await db
    .select({ createdAt: pageVersions.createdAt })
    .from(pageVersions)
    .where(eq(pageVersions.pageId, pageId))
    .orderBy(desc(pageVersions.createdAt))
    .limit(1);
  if (!force && last && Date.now() - last.createdAt.getTime() < SNAPSHOT_EVERY_MS) return;
  const [page] = await db.select({ title: pages.title }).from(pages).where(eq(pages.id, pageId));
  await db.insert(pageVersions).values({
    pageId,
    snapshot: Y.encodeStateAsUpdate(doc),
    title: page?.title ?? "",
    createdBy: editorId,
  });
  // Keep the newest KEEP snapshots per page.
  const old = await db
    .select({ id: pageVersions.id })
    .from(pageVersions)
    .where(eq(pageVersions.pageId, pageId))
    .orderBy(desc(pageVersions.createdAt))
    .offset(KEEP);
  for (const o of old) await db.delete(pageVersions).where(eq(pageVersions.id, o.id));
}

onSave((pageId, _text, doc, editorId) => maybeSnapshot(pageId, doc, editorId));

export async function listVersions(userId: string, pageId: string) {
  await requirePage(userId, pageId, "view");
  const rows = await db
    .select({
      id: pageVersions.id,
      title: pageVersions.title,
      createdAt: pageVersions.createdAt,
      name: user.name,
    })
    .from(pageVersions)
    .leftJoin(user, eq(user.id, pageVersions.createdBy))
    .where(eq(pageVersions.pageId, pageId))
    .orderBy(desc(pageVersions.createdAt));
  return rows.map((r) => ({ id: r.id, title: r.title, createdAt: iso(r.createdAt)!, createdBy: r.name }));
}

export async function getVersion(userId: string, pageId: string, versionId: string) {
  await requirePage(userId, pageId, "view");
  const [v] = await db
    .select()
    .from(pageVersions)
    .where(and(eq(pageVersions.id, versionId), eq(pageVersions.pageId, pageId)));
  if (!v) throw notFound("Version not found");
  return {
    id: v.id,
    title: v.title,
    createdAt: iso(v.createdAt)!,
    content: Buffer.from(v.snapshot).toString("base64"),
  };
}

/** Replaces the document body with a snapshot's, keeping the current state as a version first. */
function applySnapshot(doc: Y.Doc, snapshot: Uint8Array) {
  const from = new Y.Doc();
  Y.applyUpdate(from, snapshot);
  const source = from.getXmlFragment(FRAGMENT);
  const target = doc.getXmlFragment(FRAGMENT);
  doc.transact(() => {
    target.delete(0, target.length);
    target.insert(
      0,
      source.toArray().map((n) => (n as Y.XmlElement | Y.XmlText).clone()),
    );
  }, "restore");
}

export async function restoreVersion(userId: string, pageId: string, versionId: string) {
  await requirePage(userId, pageId, "edit");
  const [v] = await db
    .select()
    .from(pageVersions)
    .where(and(eq(pageVersions.id, versionId), eq(pageVersions.pageId, pageId)));
  if (!v) throw notFound("Version not found");

  // Snapshot what's there now, so a restore can itself be undone.
  const current = new Y.Doc();
  const [row] = await db
    .select({ ydoc: pageContent.ydoc })
    .from(pageContent)
    .where(eq(pageContent.pageId, pageId));
  if (row) Y.applyUpdate(current, row.ydoc);

  const live = await replaceOpenDoc(pageId, (doc) => {
    void maybeSnapshot(pageId, doc, userId, true);
    applySnapshot(doc, v.snapshot);
  });
  if (!live) {
    await maybeSnapshot(pageId, current, userId, true);
    applySnapshot(current, v.snapshot);
    const state = Y.encodeStateAsUpdate(current);
    await db
      .insert(pageContent)
      .values({ pageId, ydoc: state })
      .onConflictDoUpdate({ target: pageContent.pageId, set: { ydoc: state, updatedAt: new Date() } });
    await onContentSaved(pageId, current, userId);
  }
  await db.update(pages).set({ updatedAt: new Date(), updatedBy: userId }).where(eq(pages.id, pageId));
}
