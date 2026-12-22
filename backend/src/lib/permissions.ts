import { sql } from "drizzle-orm";
import { db } from "../db/client";
import { forbidden, notFound } from "./errors";

export type Level = "view" | "comment" | "edit" | "full";
const rank: Record<Level, number> = { view: 1, comment: 2, edit: 3, full: 4 };
export const levelAtLeast = (have: Level | null, need: Level) => have !== null && rank[have] >= rank[need];
const maxLevel = (a: Level | null, b: Level | null): Level | null => {
  if (!a) return b;
  if (!b) return a;
  return rank[a] >= rank[b] ? a : b;
};

type ChainRow = {
  id: string;
  parent_id: string | null;
  workspace_id: string;
  is_private: boolean;
  created_by: string;
  deleted_at: Date | null;
  depth: number;
};

type PermRow = { page_id: string; subject_type: "user" | "workspace"; level: Level };

export type PageAccess = {
  pageId: string;
  workspaceId: string;
  level: Level | null;
  role: "owner" | "admin" | "member" | "guest" | null;
  /** True when this page or one of its parents is in the trash. */
  inTrash: boolean;
  /** Ids from the root down to this page. */
  chain: string[];
};

/**
 * Works out what a user can do on a page:
 * 1. Start from the workspace role: owners, admins and members get full access, guests get none.
 *    Pages under a private root page belong only to whoever created that root.
 * 2. A workspace-wide override on the nearest page above (or on the page itself) replaces that
 *    default for members.
 * 3. Any grant to the user directly, on the page or a page above it, adds to the result.
 */
export async function resolveAccess(userId: string | null, pageId: string): Promise<PageAccess | null> {
  const chainRows = (await db.execute(sql`
    with recursive chain as (
      select id, parent_id, workspace_id, is_private, created_by, deleted_at, 0 as depth
      from pages where id = ${pageId}
      union all
      select p.id, p.parent_id, p.workspace_id, p.is_private, p.created_by, p.deleted_at, c.depth + 1
      from pages p join chain c on p.id = c.parent_id
      where c.depth < 64
    )
    select * from chain order by depth desc
  `)) as unknown as ChainRow[];
  if (chainRows.length === 0) return null;

  const root = chainRows[0]!;
  const workspaceId = root.workspace_id;
  const ids = chainRows.map((r) => r.id);
  const inTrash = chainRows.some((r) => r.deleted_at !== null);

  if (!userId) return { pageId, workspaceId, level: null, role: null, inTrash, chain: ids };

  const [roleRow] = (await db.execute(sql`
    select role from workspace_members where workspace_id = ${workspaceId} and user_id = ${userId}
  `)) as unknown as { role: PageAccess["role"] }[];
  const role = roleRow?.role ?? null;

  const perms = (await db.execute(sql`
    select page_id, subject_type, level from page_permissions
    where page_id in ${ids}
      and ((subject_type = 'user' and subject_id = ${userId})
        or (subject_type = 'workspace' and subject_id = ${workspaceId}))
  `)) as unknown as PermRow[];

  let level: Level | null = null;
  if (role) {
    if (root.is_private) {
      level = root.created_by === userId ? "full" : null;
    } else if (role !== "guest") {
      level = "full";
      // Nearest workspace-wide override wins for regular members.
      for (let i = chainRows.length - 1; i >= 0; i--) {
        const override = perms.find((p) => p.page_id === chainRows[i]!.id && p.subject_type === "workspace");
        if (override) {
          if (role === "member") level = override.level;
          break;
        }
      }
    }
  }
  for (const p of perms) if (p.subject_type === "user") level = maxLevel(level, p.level);

  return { pageId, workspaceId, level, role, inTrash, chain: ids };
}

/** Throws 404 when the page doesn't exist or the user can't see it, 403 when the level is too low. */
export async function requirePage(userId: string, pageId: string, need: Level = "view"): Promise<PageAccess> {
  const access = await resolveAccess(userId, pageId);
  if (!access?.level) throw notFound("Page not found");
  if (!levelAtLeast(access.level, need))
    throw forbidden(need === "view" ? "No access" : `You need ${need} access to do this`);
  return access;
}
