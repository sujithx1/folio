import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "../db/client";
import { pages } from "../db/schema";
import { requireRole } from "../lib/access";
import { badRequest } from "../lib/errors";
import { requirePage, resolveAccess } from "../lib/permissions";
import { emit } from "./events";
import { duplicatePage } from "./pages";

export async function setTemplate(userId: string, pageId: string, isTemplate: boolean) {
  const access = await requirePage(userId, pageId, "full");
  const [p] = await db.select({ type: pages.type }).from(pages).where(eq(pages.id, pageId));
  if (p?.type === "row") throw badRequest("Database rows can't be templates");
  await db.update(pages).set({ isTemplate }).where(eq(pages.id, pageId));
  emit(access.workspaceId, { type: "tree", parentId: null, isPrivate: false });
}

export async function listTemplates(userId: string, workspaceId: string) {
  await requireRole(workspaceId, userId);
  const rows = await db
    .select({ id: pages.id, title: pages.title, icon: pages.icon, type: pages.type })
    .from(pages)
    .where(and(eq(pages.workspaceId, workspaceId), eq(pages.isTemplate, true), isNull(pages.deletedAt)))
    .orderBy(asc(pages.title));
  const out = [];
  for (const r of rows) {
    const a = await resolveAccess(userId, r.id);
    if (a?.level && !a.inTrash) out.push(r);
  }
  return out;
}

/** Creates a new page from a template: a full copy (sub-pages included), not marked as a template. */
export async function useTemplate(
  userId: string,
  templateId: string,
  target: { parentId?: string | null; isPrivate?: boolean },
) {
  const [tpl] = await db.select().from(pages).where(eq(pages.id, templateId));
  if (!tpl?.isTemplate) throw badRequest("That page isn't a template");
  const { id } = await duplicatePage(userId, templateId, {
    title: tpl.title,
    parentId: target.parentId ?? null,
    isPrivate: target.isPrivate ?? false,
  });
  await db.update(pages).set({ isTemplate: false }).where(eq(pages.id, id));
  return { id };
}
