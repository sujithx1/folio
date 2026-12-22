import { and, eq } from "drizzle-orm";
import { db } from "../db/client";
import { workspaceMembers } from "../db/schema";
import { forbidden, notFound } from "./errors";

export type Role = "owner" | "admin" | "member" | "guest";
const rank: Record<Role, number> = { guest: 0, member: 1, admin: 2, owner: 3 };

export const atLeast = (role: Role, min: Role) => rank[role] >= rank[min];

export async function getRole(workspaceId: string, userId: string): Promise<Role | null> {
  const [row] = await db
    .select({ role: workspaceMembers.role })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  return row?.role ?? null;
}

/** Throws 404 when the user isn't in the workspace, 403 when their role is too low. */
export async function requireRole(workspaceId: string, userId: string, min: Role = "guest"): Promise<Role> {
  const role = await getRole(workspaceId, userId);
  if (!role) throw notFound("Workspace not found");
  if (!atLeast(role, min)) throw forbidden(`Only ${min}s can do this`);
  return role;
}
