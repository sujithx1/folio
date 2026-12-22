import { randomBytes } from "node:crypto";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { db } from "../db/client";
import { invitations, pages, user, workspaceMembers, workspaces } from "../db/schema";
import { type Role, requireRole } from "../lib/access";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors";
import { actionEmail, sendMail } from "../lib/mail";
import { iso } from "../lib/openapi";
import { webUrl } from "../lib/origins";
import type { SessionUser } from "../lib/types";
import { createWelcomePages } from "./pages";
import { createWelcomeContent } from "./welcome";

const INVITE_DAYS = 7;

export async function listWorkspaces(userId: string) {
  const rows = await db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      icon: workspaces.icon,
      role: workspaceMembers.role,
      createdAt: workspaces.createdAt,
      memberCount: sql<number>`(select count(*)::int from workspace_members m where m.workspace_id = ${workspaces.id})`,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(asc(workspaces.createdAt));
  return rows.map((r) => ({ ...r, createdAt: iso(r.createdAt)! }));
}

export async function getWorkspace(id: string, userId: string) {
  const role = await requireRole(id, userId);
  const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, id));
  if (!ws) throw notFound("Workspace not found");
  return { id: ws.id, name: ws.name, icon: ws.icon, role, createdAt: iso(ws.createdAt)! };
}

export async function createWorkspace(u: SessionUser, input: { name: string; icon?: string | null }) {
  const ws = await db.transaction(async (tx) => {
    const [ws] = await tx
      .insert(workspaces)
      .values({ name: input.name.trim(), icon: input.icon ?? null, ownerId: u.id })
      .returning();
    await tx.insert(workspaceMembers).values({ workspaceId: ws.id, userId: u.id, role: "owner" });
    const gettingStartedId = await createWelcomePages(tx, ws.id, u.id);
    return { ...ws, gettingStartedId };
  });
  // Starter pages that show off Folio. A failure here must not stop the workspace being created.
  await createWelcomeContent(ws.id, u.id, ws.gettingStartedId).catch((e) =>
    console.error("Could not create welcome pages", e),
  );
  return { id: ws.id, name: ws.name, icon: ws.icon, role: "owner" as Role, createdAt: iso(ws.createdAt)! };
}

export async function updateWorkspace(
  id: string,
  userId: string,
  input: { name?: string; icon?: string | null },
) {
  await requireRole(id, userId, "admin");
  const patch: Partial<typeof workspaces.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.icon !== undefined) patch.icon = input.icon;
  if (Object.keys(patch).length) await db.update(workspaces).set(patch).where(eq(workspaces.id, id));
  return getWorkspace(id, userId);
}

export async function deleteWorkspace(id: string, userId: string) {
  await requireRole(id, userId, "owner");
  await db.delete(workspaces).where(eq(workspaces.id, id));
}

export async function listMembers(workspaceId: string, userId: string) {
  await requireRole(workspaceId, userId);
  const rows = await db
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      image: user.image,
      role: workspaceMembers.role,
      joinedAt: workspaceMembers.joinedAt,
    })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(eq(workspaceMembers.workspaceId, workspaceId))
    .orderBy(asc(workspaceMembers.joinedAt));
  return rows.map((r) => ({ ...r, joinedAt: iso(r.joinedAt)! }));
}

export async function updateMemberRole(workspaceId: string, actorId: string, targetId: string, role: Role) {
  const actorRole = await requireRole(workspaceId, actorId, "admin");
  const targetRole = await requireRole(workspaceId, targetId).catch(() => {
    throw notFound("Member not found");
  });
  if (targetRole === "owner") throw forbidden("The owner's role can't be changed");
  if (role === "owner") throw badRequest("Ownership can't be transferred here");
  if (role === "admin" && actorRole !== "owner") throw forbidden("Only the owner can make admins");
  await db
    .update(workspaceMembers)
    .set({ role })
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, targetId)));
}

export async function removeMember(workspaceId: string, actorId: string, targetId: string) {
  const actorRole = await requireRole(workspaceId, actorId);
  if (actorId !== targetId && actorRole !== "owner" && actorRole !== "admin")
    throw forbidden("Only admins can remove members");
  const targetRole = await requireRole(workspaceId, targetId).catch(() => {
    throw notFound("Member not found");
  });
  if (targetRole === "owner")
    throw forbidden("The owner can't leave or be removed. Delete the workspace instead.");
  if (targetRole === "admin" && actorRole !== "owner" && actorId !== targetId)
    throw forbidden("Only the owner can remove admins");
  await db
    .delete(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, targetId)));
}

// ── Invitations ──────────────────────────────────────────────

export async function listInvitations(workspaceId: string, userId: string) {
  await requireRole(workspaceId, userId, "admin");
  const rows = await db
    .select()
    .from(invitations)
    .where(
      and(
        eq(invitations.workspaceId, workspaceId),
        isNull(invitations.acceptedAt),
        gt(invitations.expiresAt, new Date()),
      ),
    )
    .orderBy(asc(invitations.createdAt));
  return rows.map((r) => ({
    id: r.id,
    email: r.email,
    role: r.role,
    expiresAt: iso(r.expiresAt)!,
    createdAt: iso(r.createdAt)!,
  }));
}

export async function createInvitation(
  workspaceId: string,
  inviter: SessionUser,
  input: { email: string; role: Role },
) {
  const actorRole = await requireRole(workspaceId, inviter.id, "admin");
  if (input.role === "owner") throw badRequest("Can't invite an owner");
  if (input.role === "admin" && actorRole !== "owner") throw forbidden("Only the owner can invite admins");
  const email = input.email.trim().toLowerCase();

  const [existing] = await db
    .select({ id: user.id })
    .from(workspaceMembers)
    .innerJoin(user, eq(user.id, workspaceMembers.userId))
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), sql`lower(${user.email}) = ${email}`));
  if (existing) throw conflict("That person is already a member");

  // Replace any earlier pending invite for the same email.
  await db
    .delete(invitations)
    .where(
      and(
        eq(invitations.workspaceId, workspaceId),
        eq(invitations.email, email),
        isNull(invitations.acceptedAt),
      ),
    );

  const token = randomBytes(24).toString("base64url");
  const [inv] = await db
    .insert(invitations)
    .values({
      workspaceId,
      email,
      role: input.role,
      token,
      invitedBy: inviter.id,
      expiresAt: new Date(Date.now() + INVITE_DAYS * 86_400_000),
    })
    .returning();

  const [ws] = await db
    .select({ name: workspaces.name })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  const url = `${webUrl()}/invite/${token}`;
  await sendMail({
    to: email,
    subject: `${inviter.name} invited you to ${ws.name} on Folio`,
    ...actionEmail({
      heading: `Join ${ws.name} on Folio`,
      body: `${inviter.name} (${inviter.email}) invited you to collaborate in the ${ws.name} workspace.`,
      action: "Accept invite",
      url,
    }),
  });

  return {
    id: inv.id,
    email: inv.email,
    role: inv.role,
    expiresAt: iso(inv.expiresAt)!,
    createdAt: iso(inv.createdAt)!,
    url,
  };
}

export async function revokeInvitation(workspaceId: string, userId: string, invitationId: string) {
  await requireRole(workspaceId, userId, "admin");
  await db
    .delete(invitations)
    .where(and(eq(invitations.id, invitationId), eq(invitations.workspaceId, workspaceId)));
}

async function findInvitation(token: string) {
  const [row] = await db
    .select({
      inv: invitations,
      workspaceName: workspaces.name,
      workspaceIcon: workspaces.icon,
      inviterName: user.name,
    })
    .from(invitations)
    .innerJoin(workspaces, eq(workspaces.id, invitations.workspaceId))
    .innerJoin(user, eq(user.id, invitations.invitedBy))
    .where(eq(invitations.token, token));
  if (!row) throw notFound("This invite link isn't valid");
  return row;
}

export async function previewInvitation(token: string, u: SessionUser) {
  const row = await findInvitation(token);
  return {
    workspaceId: row.inv.workspaceId,
    workspaceName: row.workspaceName,
    workspaceIcon: row.workspaceIcon,
    inviterName: row.inviterName,
    email: row.inv.email,
    role: row.inv.role,
    pageTitle: row.inv.pageId
      ? ((await db.select({ title: pages.title }).from(pages).where(eq(pages.id, row.inv.pageId)))[0]
          ?.title ?? null)
      : null,
    status: (row.inv.acceptedAt
      ? "accepted"
      : row.inv.expiresAt < new Date()
        ? "expired"
        : row.inv.email !== u.email.toLowerCase()
          ? "wrong_account"
          : "pending") as "accepted" | "expired" | "wrong_account" | "pending",
  };
}

export async function acceptInvitation(token: string, u: SessionUser) {
  const row = await findInvitation(token);
  const { inv } = row;
  if (inv.acceptedAt) throw conflict("This invite was already used");
  if (inv.expiresAt < new Date()) throw badRequest("This invite has expired. Ask for a new one.");
  if (inv.email !== u.email.toLowerCase())
    throw forbidden(`This invite is for ${inv.email}. Sign in with that email to accept it.`);
  await db.transaction(async (tx) => {
    await tx
      .insert(workspaceMembers)
      .values({ workspaceId: inv.workspaceId, userId: u.id, role: inv.role })
      .onConflictDoNothing();
    await tx.update(invitations).set({ acceptedAt: new Date() }).where(eq(invitations.id, inv.id));
  });
  const { applyPageInvite } = await import("./sharing");
  await applyPageInvite(inv, u.id);
  return { workspaceId: inv.workspaceId, pageId: inv.pageId };
}
