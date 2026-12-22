import { sql } from "drizzle-orm";
import { db } from "../db/client";
import { requireRole } from "../lib/access";
import { requirePage, resolveAccess } from "../lib/permissions";
import { embeddingsReady, embedQuery } from "./embeddings";

export type SearchHit = {
  id: string;
  title: string;
  icon: string | null;
  type: "page" | "database" | "row";
  snippet: string;
  parentTitle: string | null;
  updatedAt: string;
  match: "text" | "meaning" | "both";
};

type Row = {
  id: string;
  title: string;
  icon: string | null;
  type: SearchHit["type"];
  snippet: string;
  parent_title: string | null;
  updated_at: Date;
};

/** Turns "proj road" into a prefix query (proj:* & road:*), so results appear while typing. */
function prefixQuery(q: string) {
  const words = q
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, 8);
  return words.length ? words.map((w) => `${w}:*`).join(" & ") : null;
}

const CANDIDATES = 60;

async function textCandidates(workspaceId: string, q: string) {
  const tsq = prefixQuery(q);
  if (!tsq) return [];
  return (await db.execute(sql`
    select p.id, p.title, p.icon, p.type, p.updated_at,
      (select pp.title from pages pp where pp.id = p.parent_id) as parent_title,
      ts_headline('english', coalesce(s.plain_text, ''), to_tsquery('english', ${tsq}),
        'MaxWords=18, MinWords=6, ShortWord=2, StartSel=<<, StopSel=>>, HighlightAll=false') as snippet,
      greatest(
        ts_rank_cd(s.tsv, to_tsquery('english', ${tsq})),
        word_similarity(${q}, p.title) * 0.8
      ) as score
    from pages p
    left join page_search s on s.page_id = p.id
    where p.workspace_id = ${workspaceId}
      and p.deleted_at is null
      and (s.tsv @@ to_tsquery('english', ${tsq}) or word_similarity(${q}, p.title) > 0.45 or p.title ilike ${`%${q}%`})
    order by score desc, p.updated_at desc
    limit ${CANDIDATES}
  `)) as unknown as (Row & { score: number })[];
}

async function meaningCandidates(workspaceId: string, q: string) {
  if (!embeddingsReady()) return [];
  const vector = await embedQuery(q);
  if (!vector) return [];
  const literal = `[${vector.join(",")}]`;
  return (await db.execute(sql`
    select p.id, p.title, p.icon, p.type, p.updated_at,
      (select pp.title from pages pp where pp.id = p.parent_id) as parent_title,
      best.text as snippet, best.distance
    from (
      select distinct on (c.page_id) c.page_id, c.text, c.embedding <=> ${literal}::vector as distance
      from page_chunks c
      join pages pg on pg.id = c.page_id
      where pg.workspace_id = ${workspaceId} and pg.deleted_at is null
      order by c.page_id, distance
    ) best
    join pages p on p.id = best.page_id
    where best.distance < 0.6
    order by best.distance
    limit ${CANDIDATES}
  `)) as unknown as (Row & { distance: number })[];
}

/**
 * Hybrid search: keyword matches and meaning matches merged with reciprocal rank fusion,
 * then filtered to pages the user can open.
 */
export async function search(
  userId: string,
  workspaceId: string,
  q: string,
  limit = 20,
): Promise<SearchHit[]> {
  await requireRole(workspaceId, userId);
  const query = q.trim().slice(0, 200);
  if (!query) return [];

  const [text, meaning] = await Promise.all([
    textCandidates(workspaceId, query),
    meaningCandidates(workspaceId, query).catch((e) => {
      console.error("meaning search failed", e);
      return [];
    }),
  ]);

  const K = 60;
  const merged = new Map<string, { row: Row; score: number; from: Set<"text" | "meaning"> }>();
  text.forEach((row, i) => {
    merged.set(row.id, { row, score: 1 / (K + i), from: new Set(["text"]) });
  });
  meaning.forEach((row, i) => {
    const hit = merged.get(row.id);
    if (hit) {
      hit.score += 1 / (K + i);
      hit.from.add("meaning");
    } else {
      merged.set(row.id, {
        row: { ...row, snippet: row.snippet.slice(0, 160) },
        score: 1 / (K + i) + 0.0001,
        from: new Set(["meaning"]),
      });
    }
  });

  const ranked = [...merged.values()].sort((a, b) => b.score - a.score);
  const out: SearchHit[] = [];
  for (const { row, from } of ranked) {
    if (out.length >= limit) break;
    const access = await resolveAccess(userId, row.id);
    if (!access?.level || access.inTrash) continue;
    out.push({
      id: row.id,
      title: row.title,
      icon: row.icon,
      type: row.type,
      snippet: row.snippet ?? "",
      parentTitle: row.parent_title,
      updatedAt: new Date(row.updated_at).toISOString(),
      match: from.size === 2 ? "both" : from.has("text") ? "text" : "meaning",
    });
  }
  return out;
}

/** Pages whose content is closest in meaning to this one. */
export async function relatedPages(userId: string, pageId: string, limit = 5) {
  const access = await requirePage(userId, pageId, "view");
  const rows = (await db.execute(sql`
    with me as (select avg(embedding) as v from page_chunks where page_id = ${pageId})
    select p.id, p.title, p.icon, p.type, min(c.embedding <=> (select v from me)) as distance
    from page_chunks c
    join pages p on p.id = c.page_id
    where (select v from me) is not null
      and p.workspace_id = ${access.workspaceId}
      and p.id <> ${pageId}
      and p.deleted_at is null
      and p.type <> 'row'
    group by p.id
    order by distance
    limit ${limit * 3}
  `)) as unknown as {
    id: string;
    title: string;
    icon: string | null;
    type: SearchHit["type"];
    distance: number;
  }[];

  const out = [];
  for (const r of rows) {
    if (out.length >= limit || r.distance > 0.55) break;
    const a = await resolveAccess(userId, r.id);
    if (a?.level && !a.inTrash) out.push({ id: r.id, title: r.title, icon: r.icon, type: r.type });
  }
  return out;
}
