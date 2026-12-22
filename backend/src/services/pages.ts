import { and, asc, desc, eq, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { generateKeyBetween } from "fractional-indexing";
import { db } from "../db/client";
import { favorites, pageContent, pageSearch, pages, user } from "../db/schema";
import { requireRole } from "../lib/access";
import { badRequest, forbidden, notFound } from "../lib/errors";
import { iso } from "../lib/openapi";
import { type Level, requirePage, resolveAccess } from "../lib/permissions";
import { emit } from "./events";
import { upsertSearch } from "./indexing";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;

export type Section = "workspace" | "private";

/** The first page of a brand-new workspace. Returns its id; the rest comes from ./welcome. */
export async function createWelcomePages(tx: Tx, workspaceId: string, userId: string) {
  const [page] = await tx
    .insert(pages)
    .values({
      workspaceId,
      title: "Getting started",
      icon: "👋",
      position: generateKeyBetween(null, null),
      createdBy: userId,
      updatedBy: userId,
    })
    .returning({ id: pages.id });
  return page!.id;
}

const treeColumns = {
  id: pages.id,
  parentId: pages.parentId,
  title: pages.title,
  icon: pages.icon,
  type: pages.type,
  position: pages.position,
  isPrivate: pages.isPrivate,
  updatedAt: pages.updatedAt,
  hasChildren: sql<boolean>`exists(select 1 from pages c where c.parent_id = "pages"."id" and c.deleted_at is null and c.type <> 'row')`,
};

const toTreeItem = <T extends { updatedAt: Date }>(r: T): Omit<T, "updatedAt"> & { updatedAt: string } => ({
  ...r,
  updatedAt: iso(r.updatedAt)!,
});

/** Children of a page, or the root pages of a sidebar section. Database rows never show in the tree. */
export async function listChildren(
  userId: string,
  workspaceId: string,
  parentId: string | null,
  section: Section,
) {
  if (parentId) {
    await requirePage(userId, parentId, "view");
    const rows = await db
      .select(treeColumns)
      .from(pages)
      .where(and(eq(pages.parentId, parentId), isNull(pages.deletedAt), ne(pages.type, "row")))
      .orderBy(asc(pages.position));
    return rows.map(toTreeItem);
  }
  const role = await requireRole(workspaceId, userId);
  if (section === "workspace" && role === "guest") return [];
  const rows = await db
    .select(treeColumns)
    .from(pages)
    .where(
      and(
        eq(pages.workspaceId, workspaceId),
        isNull(pages.parentId),
        isNull(pages.deletedAt),
        section === "private"
          ? and(eq(pages.isPrivate, true), eq(pages.createdBy, userId))
          : eq(pages.isPrivate, false),
      ),
    )
    .orderBy(asc(pages.position));
  return rows.map(toTreeItem);
}

async function lastPosition(exec: Exec, workspaceId: string, parentId: string | null, isPrivate: boolean) {
  const [last] = await exec
    .select({ position: pages.position })
    .from(pages)
    .where(
      and(
        eq(pages.workspaceId, workspaceId),
        parentId ? eq(pages.parentId, parentId) : and(isNull(pages.parentId), eq(pages.isPrivate, isPrivate)),
      ),
    )
    .orderBy(desc(pages.position))
    .limit(1);
  return last?.position ?? null;
}

/** A sort key that places an item between two siblings (or at the end when no neighbours are given). */
async function positionBetween(
  exec: Exec,
  workspaceId: string,
  parentId: string | null,
  isPrivate: boolean,
  beforeId?: string | null,
  afterId?: string | null,
) {
  const keyOf = async (id: string) => {
    const [r] = await exec.select({ position: pages.position }).from(pages).where(eq(pages.id, id));
    if (!r) throw badRequest("Unknown sibling");
    return r.position;
  };
  // "afterId" = the item that should come right before the new spot.
  if (afterId) {
    const a = await keyOf(afterId);
    const [next] = await exec
      .select({ position: pages.position })
      .from(pages)
      .where(
        and(
          eq(pages.workspaceId, workspaceId),
          parentId
            ? eq(pages.parentId, parentId)
            : and(isNull(pages.parentId), eq(pages.isPrivate, isPrivate)),
          sql`${pages.position} > ${a}`,
          ne(pages.id, afterId),
        ),
      )
      .orderBy(asc(pages.position))
      .limit(1);
    return generateKeyBetween(a, next?.position ?? null);
  }
  if (beforeId) {
    const b = await keyOf(beforeId);
    const [prev] = await exec
      .select({ position: pages.position })
      .from(pages)
      .where(
        and(
          eq(pages.workspaceId, workspaceId),
          parentId
            ? eq(pages.parentId, parentId)
            : and(isNull(pages.parentId), eq(pages.isPrivate, isPrivate)),
          sql`${pages.position} < ${b}`,
          ne(pages.id, beforeId),
        ),
      )
      .orderBy(desc(pages.position))
      .limit(1);
    return generateKeyBetween(prev?.position ?? null, b);
  }
  return generateKeyBetween(await lastPosition(exec, workspaceId, parentId, isPrivate), null);
}

export async function createPage(
  userId: string,
  input: {
    workspaceId: string;
    parentId?: string | null;
    title?: string;
    icon?: string | null;
    isPrivate?: boolean;
    type?: "page" | "database" | "row";
    afterId?: string | null;
    properties?: Record<string, unknown>;
  },
  exec: Exec = db,
) {
  const parentId = input.parentId ?? null;
  let isPrivate = input.isPrivate ?? false;
  if (parentId) {
    const access = await requirePage(userId, parentId, "edit");
    if (access.workspaceId !== input.workspaceId) throw badRequest("Parent is in another workspace");
    isPrivate = false; // Only root pages carry the private flag.
  } else {
    const role = await requireRole(input.workspaceId, userId);
    if (!isPrivate && role === "guest") throw forbidden("Guests can only create private pages");
  }
  const position = await positionBetween(exec, input.workspaceId, parentId, isPrivate, null, input.afterId);
  const [page] = await exec
    .insert(pages)
    .values({
      workspaceId: input.workspaceId,
      parentId,
      position,
      isPrivate,
      type: input.type ?? "page",
      title: input.title ?? "",
      icon: input.icon ?? null,
      properties: input.properties ?? {},
      createdBy: userId,
      updatedBy: userId,
    })
    .returning();
  if (page.type !== "row")
    emit(page.workspaceId, { type: "tree", parentId: page.parentId, isPrivate: page.isPrivate });
  // Index titled pages for search right away. Inside a transaction the caller does this after commit.
  if (exec === db && page.title) {
    await upsertSearch(page.id);
    const { scheduleEmbedding } = await import("../jobs/workers");
    await scheduleEmbedding(page.id);
  }
  return page;
}

export async function getPage(userId: string, pageId: string) {
  const access = await requirePage(userId, pageId, "view");
  const creator = alias(user, "creator");
  const editor = alias(user, "editor");
  const [row] = await db
    .select({
      page: pages,
      createdByName: creator.name,
      updatedByName: editor.name,
      isFavorite: sql<boolean>`exists(select 1 from favorites f where f.page_id = "pages"."id" and f.user_id = ${userId})`,
    })
    .from(pages)
    .innerJoin(creator, eq(creator.id, pages.createdBy))
    .leftJoin(editor, eq(editor.id, pages.updatedBy))
    .where(eq(pages.id, pageId));
  if (!row) throw notFound("Page not found");

  const crumbs = access.chain.length
    ? await db
        .select({ id: pages.id, title: pages.title, icon: pages.icon, type: pages.type })
        .from(pages)
        .where(inArray(pages.id, access.chain))
    : [];
  const byId = new Map(crumbs.map((c) => [c.id, c]));
  const p = row.page;

  return {
    id: p.id,
    workspaceId: p.workspaceId,
    parentId: p.parentId,
    type: p.type,
    title: p.title,
    icon: p.icon,
    cover: p.cover,
    properties: p.properties,
    isPrivate: p.isPrivate,
    isLocked: p.isLocked,
    fullWidth: p.fullWidth,
    isTemplate: p.isTemplate,
    isFavorite: row.isFavorite,
    createdBy: { id: p.createdBy, name: row.createdByName },
    updatedBy: p.updatedBy ? { id: p.updatedBy, name: row.updatedByName ?? "" } : null,
    createdAt: iso(p.createdAt)!,
    updatedAt: iso(p.updatedAt)!,
    deletedAt: iso(p.deletedAt),
    inTrash: access.inTrash,
    access: access.level as Level,
    breadcrumbs: access.chain.map((id) => byId.get(id)!).filter(Boolean),
  };
}

export async function updatePage(
  userId: string,
  pageId: string,
  input: Partial<{
    title: string;
    icon: string | null;
    cover: string | null;
    isLocked: boolean;
    fullWidth: boolean;
  }>,
) {
  const access = await requirePage(userId, pageId, "edit");
  const [current] = await db
    .select({ isLocked: pages.isLocked, type: pages.type })
    .from(pages)
    .where(eq(pages.id, pageId));
  const onlyLockChange = Object.keys(input).every((k) => k === "isLocked" || k === "fullWidth");
  if (current?.isLocked && !onlyLockChange) throw forbidden("This page is locked. Unlock it to edit.");
  if (input.isLocked !== undefined && access.level !== "full")
    throw forbidden("You need full access to lock pages");
  const [page] = await db
    .update(pages)
    .set({ ...input, updatedBy: userId, updatedAt: new Date() })
    .where(eq(pages.id, pageId))
    .returning();
  if (input.title !== undefined) {
    await upsertSearch(pageId);
    const { scheduleEmbedding } = await import("../jobs/workers");
    await scheduleEmbedding(pageId);
  }
  if (page.type !== "row" && (input.title !== undefined || input.icon !== undefined)) {
    emit(page.workspaceId, {
      type: "page",
      pageId,
      title: page.title,
      icon: page.icon,
      parentId: page.parentId,
    });
  }
  return getPage(userId, pageId);
}

export async function movePage(
  userId: string,
  pageId: string,
  input: { parentId: string | null; isPrivate?: boolean; beforeId?: string | null; afterId?: string | null },
) {
  const access = await requirePage(userId, pageId, "full");
  const [page] = await db.select().from(pages).where(eq(pages.id, pageId));
  if (!page) throw notFound();
  const parentId = input.parentId;
  let isPrivate = false;
  if (parentId) {
    if (parentId === pageId) throw badRequest("A page can't go inside itself");
    const parentAccess = await requirePage(userId, parentId, "edit");
    if (parentAccess.workspaceId !== access.workspaceId)
      throw badRequest("Can't move pages between workspaces");
    if (parentAccess.chain.includes(pageId))
      throw badRequest("A page can't go inside one of its own sub-pages");
  } else {
    isPrivate = input.isPrivate ?? page.isPrivate;
    if (!isPrivate && access.role === "guest") throw forbidden("Guests can't add workspace pages");
  }
  const position = await positionBetween(
    db,
    page.workspaceId,
    parentId,
    isPrivate,
    input.beforeId,
    input.afterId,
  );
  await db
    .update(pages)
    .set({ parentId, isPrivate, position, updatedAt: new Date() })
    .where(eq(pages.id, pageId));
  emit(page.workspaceId, { type: "tree", parentId: page.parentId, isPrivate: page.isPrivate });
  emit(page.workspaceId, { type: "tree", parentId, isPrivate });
  return { id: pageId, parentId, isPrivate, position };
}

export async function trashPage(userId: string, pageId: string) {
  await requirePage(userId, pageId, "full");
  const [page] = await db
    .update(pages)
    .set({ deletedAt: new Date(), updatedBy: userId })
    .where(eq(pages.id, pageId))
    .returning();
  emit(page.workspaceId, { type: "tree", parentId: page.parentId, isPrivate: page.isPrivate });
  emit(page.workspaceId, { type: "trash", pageId });
}

export async function restorePage(userId: string, pageId: string) {
  const access = await requirePage(userId, pageId, "full");
  const [page] = await db.select().from(pages).where(eq(pages.id, pageId));
  if (!page) throw notFound();
  let parentId = page.parentId;
  let isPrivate = page.isPrivate;
  // If the old parent is gone or still in the trash, restore to the top of the sidebar.
  if (parentId) {
    const parentAccess = await resolveAccess(userId, parentId);
    if (!parentAccess || parentAccess.inTrash || !parentAccess.level) {
      parentId = null;
      isPrivate = access.role === "guest";
    }
  }
  const position =
    parentId === page.parentId
      ? page.position
      : await positionBetween(db, page.workspaceId, parentId, isPrivate);
  await db.update(pages).set({ deletedAt: null, parentId, isPrivate, position }).where(eq(pages.id, pageId));
  emit(page.workspaceId, { type: "tree", parentId, isPrivate });
  emit(page.workspaceId, { type: "trash", pageId });
}

export async function deletePageForever(userId: string, pageId: string) {
  const access = await requirePage(userId, pageId, "full");
  if (!access.inTrash) throw badRequest("Move the page to the trash first");
  await db.delete(pages).where(eq(pages.id, pageId));
  emit(access.workspaceId, { type: "trash", pageId });
}

export async function listTrash(userId: string, workspaceId: string) {
  await requireRole(workspaceId, userId);
  const rows = await db
    .select({
      id: pages.id,
      title: pages.title,
      icon: pages.icon,
      type: pages.type,
      deletedAt: pages.deletedAt,
      parentTitle: sql<string | null>`(select title from pages pp where pp.id = "pages"."parent_id")`,
    })
    .from(pages)
    .where(and(eq(pages.workspaceId, workspaceId), isNotNull(pages.deletedAt)))
    .orderBy(desc(pages.deletedAt))
    .limit(200);
  const visible = [];
  for (const r of rows) {
    const a = await resolveAccess(userId, r.id);
    if (a?.level === "full") visible.push({ ...r, deletedAt: iso(r.deletedAt)! });
  }
  return visible;
}

/**
 * Copies a page, its content and all of its sub-pages. By default the copy goes right after
 * the original; templates pass a target parent instead.
 */
export async function duplicatePage(
  userId: string,
  pageId: string,
  target?: { title: string; parentId: string | null; isPrivate: boolean },
) {
  await requirePage(userId, pageId, "view");
  const [src] = await db.select().from(pages).where(eq(pages.id, pageId));
  if (!src) throw notFound();
  const parentId = target ? target.parentId : src.parentId;
  const isPrivate = target ? (parentId ? false : target.isPrivate) : src.isPrivate;
  if (parentId) await requirePage(userId, parentId, "edit");
  else await requireRole(src.workspaceId, userId, isPrivate ? "guest" : "member");

  const copy = await db.transaction(async (tx) => {
    const position = target
      ? await positionBetween(tx, src.workspaceId, parentId, isPrivate)
      : await positionBetween(tx, src.workspaceId, parentId, isPrivate, null, src.id);
    const result = await copyTree(
      tx,
      src.id,
      parentId,
      position,
      userId,
      target ? target.title : `${src.title || "Untitled"} (copy)`,
    );
    if (target) await tx.update(pages).set({ isPrivate }).where(eq(pages.id, result.id));
    return result;
  });
  emit(src.workspaceId, { type: "tree", parentId, isPrivate });
  return copy;
}

async function copyTree(
  tx: Tx,
  srcId: string,
  parentId: string | null,
  position: string,
  userId: string,
  title?: string,
  propMap?: Map<string, string>,
) {
  const [src] = await tx.select().from(pages).where(eq(pages.id, srcId));
  const properties = propMap?.size
    ? Object.fromEntries(Object.entries(src.properties).map(([k, v]) => [propMap.get(k) ?? k, v]))
    : src.properties;
  const [copy] = await tx
    .insert(pages)
    .values({
      workspaceId: src.workspaceId,
      parentId,
      position,
      type: src.type,
      title: title ?? src.title,
      icon: src.icon,
      cover: src.cover,
      properties,
      isPrivate: src.isPrivate,
      fullWidth: src.fullWidth,
      createdBy: userId,
      updatedBy: userId,
    })
    .returning();
  const [content] = await tx.select().from(pageContent).where(eq(pageContent.pageId, srcId));
  if (content) await tx.insert(pageContent).values({ pageId: copy.id, ydoc: content.ydoc });
  const [search] = await tx.select().from(pageSearch).where(eq(pageSearch.pageId, srcId));
  if (search) {
    await tx.insert(pageSearch).values({
      pageId: copy.id,
      workspaceId: copy.workspaceId,
      title: copy.title,
      plainText: search.plainText,
    });
  }
  let childMap: Map<string, string> | undefined;
  if (src.type === "database") {
    const { copyDatabaseSchema } = await import("./databases");
    childMap = await copyDatabaseSchema(tx, srcId, copy.id);
  }
  const children = await tx
    .select({ id: pages.id, position: pages.position })
    .from(pages)
    .where(and(eq(pages.parentId, srcId), isNull(pages.deletedAt)))
    .orderBy(asc(pages.position));
  for (const child of children)
    await copyTree(tx, child.id, copy.id, child.position, userId, undefined, childMap);
  return { id: copy.id };
}

// ── Favorites ────────────────────────────────────────────────

export async function listFavorites(userId: string, workspaceId: string) {
  await requireRole(workspaceId, userId);
  const rows = await db
    .select({ ...treeColumns, favPosition: favorites.position })
    .from(favorites)
    .innerJoin(pages, eq(pages.id, favorites.pageId))
    .where(and(eq(favorites.userId, userId), eq(pages.workspaceId, workspaceId), isNull(pages.deletedAt)))
    .orderBy(asc(favorites.position));
  const visible = [];
  for (const { favPosition: _f, ...r } of rows) {
    const a = await resolveAccess(userId, r.id);
    if (a?.level && !a.inTrash) visible.push(toTreeItem(r));
  }
  return visible;
}

export async function setFavorite(userId: string, pageId: string, on: boolean) {
  await requirePage(userId, pageId, "view");
  if (!on) {
    await db.delete(favorites).where(and(eq(favorites.userId, userId), eq(favorites.pageId, pageId)));
    return;
  }
  const [last] = await db
    .select({ position: favorites.position })
    .from(favorites)
    .where(eq(favorites.userId, userId))
    .orderBy(desc(favorites.position))
    .limit(1);
  await db
    .insert(favorites)
    .values({ userId, pageId, position: generateKeyBetween(last?.position ?? null, null) })
    .onConflictDoNothing();
}
