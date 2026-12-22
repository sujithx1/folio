import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";

/**
 * Turns a view's filter and sort JSON into SQL over database rows. Row values live in
 * pages.properties (jsonb) keyed by property id; a few property types read page columns.
 * Every property id and value goes in as a bound parameter, never as raw SQL.
 */

export type PropType =
  | "title"
  | "text"
  | "number"
  | "select"
  | "multi_select"
  | "status"
  | "date"
  | "checkbox"
  | "person"
  | "url"
  | "email"
  | "phone"
  | "relation"
  | "rollup"
  | "created_time"
  | "created_by"
  | "last_edited_time"
  | "last_edited_by";

export type PropDef = { id: string; type: PropType; config: Record<string, unknown> };

export const Condition = z.object({
  propertyId: z.string(),
  operator: z.string(),
  value: z.unknown().optional(),
});
export type Condition = z.infer<typeof Condition>;
export type FilterGroup = { op: "and" | "or"; conditions: (Condition | FilterGroup)[] };
export const FilterGroup: z.ZodType<FilterGroup> = z.lazy(() =>
  z.object({ op: z.enum(["and", "or"]), conditions: z.array(z.union([Condition, FilterGroup])).max(50) }),
);
export const Sort = z.object({ propertyId: z.string(), direction: z.enum(["asc", "desc"]) });
export type Sort = z.infer<typeof Sort>;

const TEXTISH = new Set<PropType>(["title", "text", "url", "email", "phone"]);
const LISTISH = new Set<PropType>(["multi_select", "person", "relation"]);
const DATEISH = new Set<PropType>(["date", "created_time", "last_edited_time"]);

/** SQL for a property's value as text. */
function textExpr(p: PropDef): SQL {
  switch (p.type) {
    case "title":
      return sql`p.title`;
    case "created_by":
      return sql`p.created_by`;
    case "last_edited_by":
      return sql`p.updated_by`;
    default:
      return sql`(p.properties ->> ${p.id})`;
  }
}

function numberExpr(p: PropDef): SQL {
  return sql`(case when jsonb_typeof(p.properties -> ${p.id}) = 'number' then (p.properties ->> ${p.id})::numeric end)`;
}

/** Start date as timestamptz (dates are stored as {start, end?}). */
function dateExpr(p: PropDef): SQL {
  if (p.type === "created_time") return sql`p.created_at`;
  if (p.type === "last_edited_time") return sql`p.updated_at`;
  return sql`(case when (p.properties -> ${p.id} ->> 'start') ~ '^\\d{4}-\\d{2}-\\d{2}' then (p.properties -> ${p.id} ->> 'start')::timestamptz end)`;
}

function listExpr(p: PropDef): SQL {
  if (p.type === "created_by") return sql`jsonb_build_array(p.created_by)`;
  if (p.type === "last_edited_by") return sql`jsonb_build_array(p.updated_by)`;
  return sql`coalesce(p.properties -> ${p.id}, '[]'::jsonb)`;
}

const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const escLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

function conditionSql(c: Condition, props: Map<string, PropDef>): SQL | null {
  const p = props.get(c.propertyId);
  if (!p) return null;
  const op = c.operator;
  const v = c.value;

  if (op === "is_empty" || op === "is_not_empty") {
    let empty: SQL;
    if (p.type === "title") empty = sql`(p.title = '')`;
    else if (LISTISH.has(p.type))
      empty = sql`(jsonb_array_length(case when jsonb_typeof(${listExpr(p)}) = 'array' then ${listExpr(p)} else '[]'::jsonb end) = 0)`;
    else if (p.type === "checkbox")
      empty = sql`(coalesce((p.properties ->> ${p.id})::boolean, false) = false)`;
    else if (p.type === "date") empty = sql`(${dateExpr(p)} is null)`;
    else empty = sql`(coalesce(${textExpr(p)}, '') = '')`;
    return op === "is_empty" ? empty : sql`(not ${empty})`;
  }

  if (TEXTISH.has(p.type)) {
    const t = sql`coalesce(${textExpr(p)}, '')`;
    const s = str(v);
    switch (op) {
      case "is":
        return sql`(lower(${t}) = lower(${s}))`;
      case "is_not":
        return sql`(lower(${t}) <> lower(${s}))`;
      case "contains":
        return sql`(${t} ilike ${`%${escLike(s)}%`})`;
      case "not_contains":
        return sql`(${t} not ilike ${`%${escLike(s)}%`})`;
      case "starts_with":
        return sql`(${t} ilike ${`${escLike(s)}%`})`;
      case "ends_with":
        return sql`(${t} ilike ${`%${escLike(s)}`})`;
    }
    return null;
  }

  if (p.type === "number") {
    const n = Number(v);
    if (!Number.isFinite(n)) return null;
    const e = numberExpr(p);
    switch (op) {
      case "eq":
        return sql`(${e} = ${n})`;
      case "neq":
        return sql`(${e} is distinct from ${n})`;
      case "gt":
        return sql`(${e} > ${n})`;
      case "gte":
        return sql`(${e} >= ${n})`;
      case "lt":
        return sql`(${e} < ${n})`;
      case "lte":
        return sql`(${e} <= ${n})`;
    }
    return null;
  }

  if (p.type === "select" || p.type === "status") {
    const t = textExpr(p);
    const values = (Array.isArray(v) ? v : [v]).map(str).filter(Boolean);
    if (!values.length) return null;
    if (op === "is") return sql`(${t} in ${values})`;
    if (op === "is_not") return sql`(${t} is null or ${t} not in ${values})`;
    return null;
  }

  if (LISTISH.has(p.type) || p.type === "created_by" || p.type === "last_edited_by") {
    const values = (Array.isArray(v) ? v : [v]).map(str).filter(Boolean);
    if (!values.length) return null;
    const any = sql.join(
      values.map((x) => sql`${listExpr(p)} @> ${JSON.stringify([x])}::jsonb`),
      sql` or `,
    );
    if (op === "contains") return sql`(${any})`;
    if (op === "not_contains") return sql`(not (${any}))`;
    return null;
  }

  if (p.type === "checkbox") {
    const want = v === true || v === "true";
    return sql`(coalesce((p.properties ->> ${p.id})::boolean, false) = ${want})`;
  }

  if (DATEISH.has(p.type)) {
    const e = dateExpr(p);
    const relative: Record<string, SQL> = {
      today: sql`(${e}::date = current_date)`,
      past_week: sql`(${e} >= now() - interval '7 days' and ${e} <= now())`,
      next_week: sql`(${e} >= now() and ${e} <= now() + interval '7 days')`,
      past_month: sql`(${e} >= now() - interval '1 month' and ${e} <= now())`,
      next_month: sql`(${e} >= now() and ${e} <= now() + interval '1 month')`,
      overdue: sql`(${e} < current_date)`,
    };
    if (op === "relative") return relative[str(v)] ?? null;
    const d = str(v);
    if (!/^\d{4}-\d{2}-\d{2}/.test(d)) return null;
    switch (op) {
      case "is":
        return sql`(${e}::date = ${d}::date)`;
      case "before":
        return sql`(${e}::date < ${d}::date)`;
      case "after":
        return sql`(${e}::date > ${d}::date)`;
      case "on_or_before":
        return sql`(${e}::date <= ${d}::date)`;
      case "on_or_after":
        return sql`(${e}::date >= ${d}::date)`;
    }
    return null;
  }

  return null;
}

export function filterSql(group: FilterGroup | null | undefined, props: Map<string, PropDef>): SQL | null {
  if (!group?.conditions?.length) return null;
  const parts = group.conditions
    .map((c) => ("conditions" in c ? filterSql(c, props) : conditionSql(c, props)))
    .filter((x): x is SQL => x !== null);
  if (!parts.length) return null;
  return sql`(${sql.join(parts, group.op === "or" ? sql` or ` : sql` and `)})`;
}

/** ORDER BY for a view's sorts. Selects sort by option order, not name. */
export function orderSql(sorts: Sort[] | null | undefined, props: Map<string, PropDef>): SQL {
  const parts: SQL[] = [];
  for (const s of sorts ?? []) {
    const p = props.get(s.propertyId);
    if (!p) continue;
    const dir = s.direction === "desc" ? sql`desc` : sql`asc`;
    let e: SQL;
    if (p.type === "number") e = numberExpr(p);
    else if (DATEISH.has(p.type)) e = dateExpr(p);
    else if (p.type === "checkbox") e = sql`coalesce((p.properties ->> ${p.id})::boolean, false)`;
    else if (p.type === "select" || p.type === "status") {
      const ids = ((p.config.options as { id: string }[] | undefined) ?? []).map((o) => o.id);
      e = ids.length
        ? sql`array_position(${sql`array[${sql.join(
            ids.map((i) => sql`${i}`),
            sql`, `,
          )}]::text[]`}, ${textExpr(p)})`
        : textExpr(p);
    } else if (LISTISH.has(p.type)) e = sql`jsonb_array_length(${listExpr(p)})`;
    else e = sql`lower(${textExpr(p)})`;
    parts.push(sql`${e} ${dir} nulls last`);
  }
  parts.push(sql`p.position asc`);
  return sql.join(parts, sql`, `);
}
