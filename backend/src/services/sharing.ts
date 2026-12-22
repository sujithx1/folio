import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import * as Y from "yjs";
import { getOpenDoc } from "../collab/server";
import { db } from "../db/client";
import {
  invitations,
  pageContent,
  pagePermissions,
  pages,
  shareLinks,
  user,
  workspaceMembers,
  workspaces,
} from "../db/schema";
import { badRequest, forbidden, notFound } from "../lib/errors";
import { actionEmail, sendMail } from "../lib/mail";
import { iso } from "../lib/openapi";
import { webUrl } from "../lib/origins";
import { type Level, requirePage, resolveAccess } from "../lib/permissions";
import type { SessionUser } from "../lib/types";
import { emit } from "./events";

/** Who can open a page and how, for the Share menu. */
export async function getSharing(userId: string, pageId: string) {
  const access = await requirePage(userId, pageId, "view");
  const [page] = await db.select().from(pages).where(eq(pages.id, pageId));
  const rootId = access.chain[0]!;
  const [root] = await db
    .select({ isPrivate: pages.isPrivate, createdBy: pages.createdBy })
    .from(pages)
    .where(eq(pages.id, rootId));

  const grants = await db
    .select({
      id: pagePermissions.id,
      pageId: pagePermissions.pageId,
      subjectType: pagePermissions.subjectType,
      subjectId: pagePermissions.subjectId,
      level: pagePermissions.level,
      name: user.name,
      email: user.email,
      image: user.image,
      role: workspaceMembers.role,
    })
    .from(pagePermissions)
    .leftJoin(user, and(eq(pagePermissions.subjectType, "user"), eq(user.id, pagePermissions.subjectId)))
    .leftJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.userId, pagePermissions.subjectId),
        eq(workspaceMembers.workspaceId, access.workspaceId),
      ),
    )
    .where(inArray(pagePermissions.pageId, access.chain));

  // The nearest workspace-wide setting wins; grants to people add up down the tree.
  let workspaceLevel: Level | null = root?.isPrivate ? null : "full";
  let workspaceFrom: string | null = null;
  for (const id of access.chain) {
    const w = grants.find((g) => g.pageId === id && g.subjectType === "workspace");
    if (w) {
      workspaceLevel = w.level;
      workspaceFrom = id;
    }
  }

  const people = grants
    .filter((g) => g.subjectType === "user" && g.email)
    .map((g) => ({
      id: g.id,
      userId: g.subjectId,
      name: g.name!,
      email: g.email!,
      image: g.image,
      level: g.level,
      isGuest: g.role === "guest",
      inheritedFrom: g.pageId === pageId ? null : g.pageId,
    }));

  const pendingInvites = await db
    .select({ id: invitations.id, email: invitations.email, level: invitations.pageLevel })
    .from(invitations)
    .where(and(eq(invitations.pageId, pageId), isNull(invitations.acceptedAt)));

  const [link] = await db.select().from(shareLinks).where(eq(shareLinks.pageId, pageId));
  const inheritedTitles = await db
    .select({ id: pages.id, title: pages.title })
    .from(pages)
    .where(inArray(pages.id, access.chain));

  return {
    canManage: access.level === "full" && !access.inTrash,
    isPrivate: root?.isPrivate ?? false,
    owner: root?.isPrivate ? root.createdBy : null,
    workspace: {
      level: workspaceLevel,
      inheritedFrom: workspaceFrom && workspaceFrom !== pageId ? workspaceFrom : null,
    },
    people,
    pendingInvites: pendingInvites.map((i) => ({
      id: i.id,
      email: i.email,
      level: (i.level ?? "view") as Level,
    })),
    link: link ? { enabled: link.enabled, url: `${webUrl()}/s/${link.token}` } : null,
    titles: Object.fromEntries(inheritedTitles.map((t) => [t.id, t.title])),
    typeIsDatabase: page?.type === "database",
  };
}

async function requireManage(userId: string, pageId: string) {
  const access = await requirePage(userId, pageId, "full");
  if (access.inTrash) throw badRequest("Restore the page before sharing it");
  return access;
}

/** Shares a page with someone by email. Members get access right away; others are invited as guests. */
export async function shareWithEmail(actor: SessionUser, pageId: string, email: string, level: Level) {
  const access = await requireManage(actor.id, pageId);
  const clean = email.trim().toLowerCase();
  const [existing] = await db.select().from(user).where(sql`lower(${user.email}) = ${clean}`);
  const [page] = await db.select({ title: pages.title }).from(pages).where(eq(pages.id, pageId));
  const [ws] = await db
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, access.workspaceId));
  const pageUrl = `${webUrl()}/w/${access.workspaceId}/p/${pageId}`;

  if (existing) {
    if (existing.id === actor.id) throw badRequest("You already have access");
    const [member] = await db
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, access.workspaceId), eq(workspaceMembers.userId, existing.id)),
      );
    if (!member) {
      if (access.role === "guest") throw forbidden("Guests can't invite new people");
      await db
        .insert(workspaceMembers)
        .values({ workspaceId: access.workspaceId, userId: existing.id, role: "guest" });
    }
    await upsertGrant(pageId, "user", existing.id, level);
    await sendMail({
      to: existing.email,
      subject: `${actor.name} shared "${page?.title || "Untitled"}" with you`,
      ...actionEmail({
        heading: `${actor.name} shared a page with you`,
        body: `You can now ${level === "view" ? "view" : level === "comment" ? "comment on" : "edit"} "${page?.title || "Untitled"}" in ${ws?.name}.`,
        action: "Open page",
        url: pageUrl,
      }),
    });
    emit(access.workspaceId, { type: "permissions", pageId });
    return { status: "shared" as const };
  }

  if (access.role === "guest") throw forbidden("Guests can't invite new people");
  const token = randomBytes(24).toString("base64url");
  await db
    .delete(invitations)
    .where(and(eq(invitations.pageId, pageId), eq(invitations.email, clean), isNull(invitations.acceptedAt)));
  await db.insert(invitations).values({
    workspaceId: access.workspaceId,
    email: clean,
    role: "guest",
    token,
    invitedBy: actor.id,
    expiresAt: new Date(Date.now() + 14 * 86_400_000),
    pageId,
    pageLevel: level,
  });
  await sendMail({
    to: clean,
    subject: `${actor.name} shared "${page?.title || "Untitled"}" with you on Folio`,
    ...actionEmail({
      heading: `${actor.name} shared a page with you`,
      body: `Create a free Folio account with this email to open "${page?.title || "Untitled"}".`,
      action: "Open invite",
      url: `${webUrl()}/invite/${token}`,
    }),
  });
  return { status: "invited" as const };
}

async function upsertGrant(
  pageId: string,
  subjectType: "user" | "workspace",
  subjectId: string,
  level: Level,
) {
  await db
    .insert(pagePermissions)
    .values({ pageId, subjectType, subjectId, level })
    .onConflictDoUpdate({
      target: [pagePermissions.pageId, pagePermissions.subjectType, pagePermissions.subjectId],
      set: { level },
    });
}

export async function setUserLevel(
  actorId: string,
  pageId: string,
  permissionId: string,
  level: Level | null,
) {
  const access = await requireManage(actorId, pageId);
  const [perm] = await db
    .select()
    .from(pagePermissions)
    .where(and(eq(pagePermissions.id, permissionId), eq(pagePermissions.pageId, pageId)));
  if (!perm) throw notFound("That person doesn't have access set on this page");
  if (level === null) await db.delete(pagePermissions).where(eq(pagePermissions.id, permissionId));
  else await db.update(pagePermissions).set({ level }).where(eq(pagePermissions.id, permissionId));
  emit(access.workspaceId, { type: "permissions", pageId });
}

/** Sets what workspace members can do on this page and below. null = follow the page above. */
export async function setWorkspaceLevel(actorId: string, pageId: string, level: Level | null) {
  const access = await requireManage(actorId, pageId);
  if (access.role === "guest") throw forbidden("Guests can't change workspace access");
  if (level === null) {
    await db
      .delete(pagePermissions)
      .where(and(eq(pagePermissions.pageId, pageId), eq(pagePermissions.subjectType, "workspace")));
  } else {
    await upsertGrant(pageId, "workspace", access.workspaceId, level);
  }
  emit(access.workspaceId, { type: "permissions", pageId });
}

export async function revokeInvite(actorId: string, pageId: string, inviteId: string) {
  await requireManage(actorId, pageId);
  await db.delete(invitations).where(and(eq(invitations.id, inviteId), eq(invitations.pageId, pageId)));
}

/** Turns the public link on or off. The token stays the same, so an old link works again if re-enabled. */
export async function setShareLink(actorId: string, pageId: string, enabled: boolean) {
  const access = await requireManage(actorId, pageId);
  const [link] = await db.select().from(shareLinks).where(eq(shareLinks.pageId, pageId));
  if (link) await db.update(shareLinks).set({ enabled }).where(eq(shareLinks.pageId, pageId));
  else if (enabled) {
    await db
      .insert(shareLinks)
      .values({ pageId, token: randomBytes(18).toString("base64url"), createdBy: actorId });
  }
  emit(access.workspaceId, { type: "permissions", pageId });
  return getSharing(actorId, pageId);
}

/** Pages shared with this user directly (the top-most ones), for the sidebar. */
export async function sharedWithMe(userId: string, workspaceId: string) {
  const rows = await db
    .select({
      id: pages.id,
      title: pages.title,
      icon: pages.icon,
      type: pages.type,
      parentId: pages.parentId,
      createdBy: pages.createdBy,
    })
    .from(pagePermissions)
    .innerJoin(pages, eq(pages.id, pagePermissions.pageId))
    .where(
      and(
        eq(pagePermissions.subjectType, "user"),
        eq(pagePermissions.subjectId, userId),
        eq(pages.workspaceId, workspaceId),
        isNull(pages.deletedAt),
      ),
    )
    .orderBy(asc(pages.title));
  const ids = new Set(rows.map((r) => r.id));
  const out = [];
  for (const r of rows) {
    if (r.createdBy === userId) continue;
    const a = await resolveAccess(userId, r.id);
    if (!a?.level || a.inTrash) continue;
    // Skip pages already reachable through another shared page above them.
    if (a.chain.slice(0, -1).some((id) => ids.has(id))) continue;
    out.push({
      id: r.id,
      parentId: r.parentId,
      title: r.title,
      icon: r.icon,
      type: r.type,
      position: "",
      isPrivate: false,
      hasChildren: Boolean(
        (
          await db.execute(
            sql`select 1 from pages c where c.parent_id = ${r.id} and c.deleted_at is null and c.type <> 'row' limit 1`,
          )
        ).length,
      ),
      updatedAt: new Date().toISOString(),
    });
  }
  return out;
}

/** Called when someone accepts a page invite: grant the page they were invited to. */
export async function applyPageInvite(
  inv: { pageId: string | null; pageLevel: string | null },
  userId: string,
) {
  if (!inv.pageId) return;
  await upsertGrant(inv.pageId, "user", userId, (inv.pageLevel ?? "view") as Level);
}

// ── Public pages ─────────────────────────────────────────────

/** Resolves a public link, and checks the requested page is the shared page or inside it. */
export async function resolvePublic(token: string, pageId?: string) {
  const [link] = await db.select().from(shareLinks).where(eq(shareLinks.token, token));
  if (!link?.enabled) throw notFound("This link is off or doesn't exist");
  const target = pageId ?? link.pageId;
  const access = await resolveAccess(null, target);
  if (!access || access.inTrash || !access.chain.includes(link.pageId)) throw notFound("Page not found");
  return {
    rootId: link.pageId,
    pageId: target,
    chain: access.chain.slice(access.chain.indexOf(link.pageId)),
  };
}

export async function publicPage(token: string, pageId?: string) {
  const { rootId, pageId: id, chain } = await resolvePublic(token, pageId);
  const [page] = await db.select().from(pages).where(eq(pages.id, id));
  if (!page) throw notFound();
  const open = getOpenDoc(id);
  let content: string | null = null;
  if (open) content = Buffer.from(Y.encodeStateAsUpdate(open)).toString("base64");
  else {
    const [row] = await db
      .select({ ydoc: pageContent.ydoc })
      .from(pageContent)
      .where(eq(pageContent.pageId, id));
    if (row) content = Buffer.from(row.ydoc).toString("base64");
  }
  const crumbs = await db
    .select({ id: pages.id, title: pages.title, icon: pages.icon })
    .from(pages)
    .where(inArray(pages.id, chain));
  const byId = new Map(crumbs.map((c) => [c.id, c]));
  const children = await db
    .select({ id: pages.id, title: pages.title, icon: pages.icon, type: pages.type })
    .from(pages)
    .where(and(eq(pages.parentId, id), isNull(pages.deletedAt), sql`${pages.type} <> 'row'`))
    .orderBy(asc(pages.position));
  return {
    rootId,
    id: page.id,
    type: page.type,
    title: page.title,
    icon: page.icon,
    cover: page.cover,
    fullWidth: page.fullWidth,
    properties: page.properties,
    updatedAt: iso(page.updatedAt)!,
    content,
    breadcrumbs: chain.map((c) => byId.get(c)!).filter(Boolean),
    children,
  };
}
