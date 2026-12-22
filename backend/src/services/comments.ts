import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "../db/client";
import { comments, user } from "../db/schema";
import { badRequest, forbidden, notFound } from "../lib/errors";
import { iso } from "../lib/openapi";
import { requirePage } from "../lib/permissions";
import { emit } from "./events";

/** Comment threads on a page, oldest first. Each thread is a top-level comment plus its replies. */
export async function listThreads(userId: string, pageId: string) {
  await requirePage(userId, pageId, "view");
  const rows = await db
    .select({ c: comments, name: user.name, image: user.image })
    .from(comments)
    .innerJoin(user, eq(user.id, comments.authorId))
    .where(eq(comments.pageId, pageId))
    .orderBy(asc(comments.createdAt));
  const toComment = (r: (typeof rows)[number]) => ({
    id: r.c.id,
    body: r.c.body,
    author: { id: r.c.authorId, name: r.name, image: r.image },
    createdAt: iso(r.c.createdAt)!,
    editedAt: iso(r.c.editedAt),
  });
  return rows
    .filter((r) => !r.c.parentId)
    .map((root) => ({
      id: root.c.id,
      blockId: root.c.blockId,
      quote: root.c.quote,
      resolvedAt: iso(root.c.resolvedAt),
      comments: [toComment(root), ...rows.filter((r) => r.c.parentId === root.c.id).map(toComment)],
    }));
}

export async function addComment(
  userId: string,
  pageId: string,
  input: { body: string; blockId?: string | null; quote?: string | null; parentId?: string | null },
) {
  const access = await requirePage(userId, pageId, "comment");
  if (access.inTrash) throw badRequest("Restore the page to comment on it");
  if (input.parentId) {
    const [parent] = await db
      .select()
      .from(comments)
      .where(and(eq(comments.id, input.parentId), eq(comments.pageId, pageId)));
    if (!parent || parent.parentId) throw badRequest("Reply to a thread's first comment");
    if (parent.resolvedAt)
      await db.update(comments).set({ resolvedAt: null }).where(eq(comments.id, parent.id));
  }
  const [c] = await db
    .insert(comments)
    .values({
      pageId,
      authorId: userId,
      body: input.body.trim().slice(0, 10_000),
      blockId: input.parentId ? null : (input.blockId ?? null),
      quote: input.parentId ? null : (input.quote?.slice(0, 500) ?? null),
      parentId: input.parentId ?? null,
    })
    .returning();
  emit(access.workspaceId, { type: "comments", pageId });
  return { id: c.id };
}

async function getComment(id: string) {
  const [c] = await db.select().from(comments).where(eq(comments.id, id));
  if (!c) throw notFound("Comment not found");
  return c;
}

export async function editComment(userId: string, id: string, body: string) {
  const c = await getComment(id);
  const access = await requirePage(userId, c.pageId, "comment");
  if (c.authorId !== userId) throw forbidden("You can only edit your own comments");
  await db
    .update(comments)
    .set({ body: body.trim().slice(0, 10_000), editedAt: new Date() })
    .where(eq(comments.id, id));
  emit(access.workspaceId, { type: "comments", pageId: c.pageId });
}

export async function deleteComment(userId: string, id: string) {
  const c = await getComment(id);
  const access = await requirePage(userId, c.pageId, "comment");
  if (c.authorId !== userId && access.level !== "full")
    throw forbidden("You can only delete your own comments");
  await db.delete(comments).where(eq(comments.id, id));
  emit(access.workspaceId, { type: "comments", pageId: c.pageId });
}

export async function resolveThread(userId: string, id: string, resolved: boolean) {
  const c = await getComment(id);
  if (c.parentId) throw badRequest("Resolve the thread, not a reply");
  const access = await requirePage(userId, c.pageId, "comment");
  await db
    .update(comments)
    .set({ resolvedAt: resolved ? new Date() : null })
    .where(eq(comments.id, id));
  emit(access.workspaceId, { type: "comments", pageId: c.pageId });
}

/** Number of open threads, for the header badge. */
export async function openThreadCount(pageId: string) {
  const rows = await db
    .select({ id: comments.id })
    .from(comments)
    .where(and(eq(comments.pageId, pageId), isNull(comments.parentId), isNull(comments.resolvedAt)));
  return rows.length;
}
