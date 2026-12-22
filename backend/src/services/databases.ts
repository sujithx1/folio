import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import { db } from "../db/client";
import { dbProperties, dbViews, pages } from "../db/schema";
import { badRequest, notFound } from "../lib/errors";
import { iso } from "../lib/openapi";
import { requirePage } from "../lib/permissions";
import { type FilterGroup, filterSql, orderSql, type PropDef, type PropType, type Sort } from "./db-query";
import { emit } from "./events";
import { upsertSearch } from "./indexing";
import { createPage } from "./pages";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Exec = typeof db | Tx;

const COMPUTED = new Set<PropType>([
  "rollup",
  "created_time",
  "created_by",
  "last_edited_time",
  "last_edited_by",
]);
const COLORS = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"];
const randomColor = () => COLORS[Math.floor(Math.random() * COLORS.length)]!;

export type SelectOption = {
  id: string;
  name: string;
  color: string;
  group?: "todo" | "in_progress" | "done";
};

const defaultStatusOptions = (): SelectOption[] => [
  { id: randomUUID(), name: "Not started", color: "gray", group: "todo" },
  { id: randomUUID(), name: "In progress", color: "blue", group: "in_progress" },
  { id: randomUUID(), name: "Done", color: "green", group: "done" },
];

async function requireDatabase(userId: string, databaseId: string, level: "view" | "edit" | "full" = "view") {
  const access = await requirePage(userId, databaseId, level);
  const [page] = await db.select().from(pages).where(eq(pages.id, databaseId));
  if (page?.type !== "database") throw notFound("Database not found");
  return { access, page };
}

async function propsOf(exec: Exec, databaseId: string) {
  const rows = await exec
    .select()
    .from(dbProperties)
    .where(eq(dbProperties.databaseId, databaseId))
    .orderBy(asc(dbProperties.position));
  return rows;
}

const toProp = (p: typeof dbProperties.$inferSelect) => ({
  id: p.id,
  name: p.name,
  type: p.type as PropType,
  config: p.config,
  position: p.position,
});

const toView = (v: typeof dbViews.$inferSelect) => ({
  id: v.id,
  name: v.name,
  type: v.type,
  filters: (v.filters as FilterGroup | null) ?? null,
  sorts: (v.sorts as Sort[]) ?? [],
  groupBy: v.groupBy,
  config: v.config,
  position: v.position,
});

// ── Database ─────────────────────────────────────────────────

/** Creates a database page with a Name column, a Tags column and a table view. */
export async function createDatabase(
  userId: string,
  input: {
    workspaceId: string;
    parentId?: string | null;
    title?: string;
    icon?: string | null;
    isPrivate?: boolean;
    afterId?: string | null;
  },
) {
  const page = await db.transaction(async (tx) => {
    const page = await createPage(userId, { ...input, type: "database", title: input.title ?? "" }, tx);
    const [p1, p2] = generateNKeysBetween(null, null, 2);
    await tx.insert(dbProperties).values([
      { databaseId: page.id, name: "Name", type: "title", position: p1! },
      { databaseId: page.id, name: "Tags", type: "multi_select", position: p2!, config: { options: [] } },
    ]);
    await tx.insert(dbViews).values({
      databaseId: page.id,
      name: "Table",
      type: "table",
      position: generateKeyBetween(null, null),
    });
    return page;
  });
  await upsertSearch(page.id);
  return page;
}

export async function getDatabase(userId: string, databaseId: string) {
  const { access, page } = await requireDatabase(userId, databaseId);
  return describeDatabase(page, access.level!, page.isLocked || access.inTrash);
}

/** Database schema without an access check. Callers must check access first (e.g. a public link). */
export async function describeDatabase(page: typeof pages.$inferSelect, level: string, locked: boolean) {
  const databaseId = page.id;
  const [props, views] = await Promise.all([
    propsOf(db, databaseId),
    db.select().from(dbViews).where(eq(dbViews.databaseId, databaseId)).orderBy(asc(dbViews.position)),
  ]);
  return {
    id: page.id,
    workspaceId: page.workspaceId,
    title: page.title,
    icon: page.icon,
    access: level as "view" | "comment" | "edit" | "full",
    locked,
    properties: props.map(toProp),
    views: views.map(toView),
  };
}

/** Copies a database's properties and views, returning a map of old property id → new id. */
export async function copyDatabaseSchema(tx: Tx, fromId: string, toId: string): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const props = await tx.select().from(dbProperties).where(eq(dbProperties.databaseId, fromId));
  for (const p of props) {
    // Two-way links point at the original database's partner column; a copy gets a one-way link.
    const config = p.type === "relation" ? { ...p.config, relatedPropertyId: null } : p.config;
    const [copy] = await tx
      .insert(dbProperties)
      .values({ databaseId: toId, name: p.name, type: p.type, config, position: p.position })
      .returning({ id: dbProperties.id });
    map.set(p.id, copy.id);
  }
  const remap = (v: unknown): unknown =>
    JSON.parse(JSON.stringify(v ?? null, (_k, x) => (typeof x === "string" && map.has(x) ? map.get(x) : x)));
  for (const prop of await tx.select().from(dbProperties).where(eq(dbProperties.databaseId, toId))) {
    if (prop.type === "rollup") {
      await tx
        .update(dbProperties)
        .set({ config: remap(prop.config) as Record<string, unknown> })
        .where(eq(dbProperties.id, prop.id));
    }
  }
  const views = await tx.select().from(dbViews).where(eq(dbViews.databaseId, fromId));
  for (const v of views) {
    await tx.insert(dbViews).values({
      databaseId: toId,
      name: v.name,
      type: v.type,
      filters: remap(v.filters),
      sorts: (remap(v.sorts) as unknown[]) ?? [],
      groupBy: v.groupBy ? (map.get(v.groupBy) ?? null) : null,
      config: (remap(v.config) as Record<string, unknown>) ?? {},
      position: v.position,
    });
  }
  return map;
}

// ── Properties ───────────────────────────────────────────────

function normalizeConfig(type: PropType, config: Record<string, unknown> = {}) {
  if (type === "select" || type === "multi_select") {
    const options = (config.options as SelectOption[] | undefined) ?? [];
    return {
      ...config,
      options: options.map((o) => ({
        id: o.id || randomUUID(),
        name: o.name,
        color: o.color || randomColor(),
      })),
    };
  }
  if (type === "status") {
    const options = (config.options as SelectOption[] | undefined) ?? defaultStatusOptions();
    return { ...config, options };
  }
  if (type === "number") return { format: "number", ...config };
  return config;
}

export async function createProperty(
  userId: string,
  databaseId: string,
  input: { name: string; type: PropType; config?: Record<string, unknown>; afterId?: string | null },
) {
  const { page } = await requireDatabase(userId, databaseId, "edit");
  if (input.type === "title") throw badRequest("A database has exactly one title column");
  let config = normalizeConfig(input.type, input.config);

  const created = await db.transaction(async (tx) => {
    const props = await propsOf(tx, databaseId);
    const idx = input.afterId ? props.findIndex((p) => p.id === input.afterId) : props.length - 1;
    const position = generateKeyBetween(props[idx]?.position ?? null, props[idx + 1]?.position ?? null);

    if (input.type === "relation") {
      const targetId = String(config.databaseId ?? "");
      const target = await requireDatabase(userId, targetId, "view").catch(() => {
        throw badRequest("Pick a database to link to");
      });
      if (target.page.workspaceId !== page.workspaceId)
        throw badRequest("Can only link databases in the same workspace");
      config = { databaseId: targetId, relatedPropertyId: null };
      const [prop] = await tx
        .insert(dbProperties)
        .values({ databaseId, name: input.name, type: "relation", config, position })
        .returning();
      if (input.config?.twoWay && targetId !== databaseId) {
        const targetProps = await propsOf(tx, targetId);
        const [partner] = await tx
          .insert(dbProperties)
          .values({
            databaseId: targetId,
            name: page.title || "Related",
            type: "relation",
            config: { databaseId, relatedPropertyId: prop.id },
            position: generateKeyBetween(targetProps.at(-1)?.position ?? null, null),
          })
          .returning();
        await tx
          .update(dbProperties)
          .set({ config: { ...config, relatedPropertyId: partner.id } })
          .where(eq(dbProperties.id, prop.id));
        emit(page.workspaceId, { type: "database", databaseId: targetId });
        return { ...prop, config: { ...config, relatedPropertyId: partner.id } };
      }
      return prop;
    }

    const [prop] = await tx
      .insert(dbProperties)
      .values({ databaseId, name: input.name, type: input.type, config, position })
      .returning();
    return prop;
  });
  emit(page.workspaceId, { type: "database", databaseId });
  return toProp(created);
}

/** Best-effort value conversion when a column changes type. */
function convertValue(value: unknown, from: PropType, to: PropType, options: SelectOption[]): unknown {
  if (value == null) return undefined;
  const asText = (): string => {
    if (Array.isArray(value))
      return value.map((v) => options.find((o) => o.id === v)?.name ?? String(v)).join(", ");
    if (typeof value === "object") return String((value as { start?: string }).start ?? "");
    if (from === "select" || from === "status") return options.find((o) => o.id === value)?.name ?? "";
    return String(value);
  };
  switch (to) {
    case "text":
    case "url":
    case "email":
    case "phone":
      return asText() || undefined;
    case "number": {
      const n = Number.parseFloat(asText());
      return Number.isFinite(n) ? n : undefined;
    }
    case "checkbox":
      return ["true", "yes", "1", "x", "done"].includes(asText().toLowerCase());
    case "date": {
      const t = asText();
      return /^\d{4}-\d{2}-\d{2}/.test(t) ? { start: t.slice(0, 10) } : undefined;
    }
    default:
      return undefined;
  }
}

export async function updateProperty(
  userId: string,
  databaseId: string,
  propertyId: string,
  input: {
    name?: string;
    type?: PropType;
    config?: Record<string, unknown>;
    afterId?: string | null;
    first?: boolean;
  },
) {
  const { page } = await requireDatabase(userId, databaseId, "edit");
  const [prop] = await db
    .select()
    .from(dbProperties)
    .where(and(eq(dbProperties.id, propertyId), eq(dbProperties.databaseId, databaseId)));
  if (!prop) throw notFound("Property not found");
  if (prop.type === "title" && input.type && input.type !== "title")
    throw badRequest("The title column can't change type");
  if (input.type === "title" && prop.type !== "title")
    throw badRequest("A database has exactly one title column");
  if (input.type === "relation" && prop.type !== "relation")
    throw badRequest("Add a new relation column instead");

  const patch: Partial<typeof dbProperties.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.config !== undefined)
    patch.config = normalizeConfig((input.type ?? prop.type) as PropType, {
      ...prop.config,
      ...input.config,
    });

  if (input.afterId !== undefined || input.first) {
    const props = (await propsOf(db, databaseId)).filter((p) => p.id !== propertyId);
    const idx = input.first ? -1 : props.findIndex((p) => p.id === input.afterId);
    patch.position = generateKeyBetween(props[idx]?.position ?? null, props[idx + 1]?.position ?? null);
  }

  await db.transaction(async (tx) => {
    if (input.type && input.type !== prop.type) {
      const from = prop.type as PropType;
      const to = input.type;
      const options = ((prop.config.options as SelectOption[] | undefined) ?? []).slice();
      patch.type = to;
      // Text → select: turn distinct values into options.
      if ((to === "select" || to === "multi_select" || to === "status") && !input.config?.options) {
        const rows = await tx
          .select({ id: pages.id, properties: pages.properties })
          .from(pages)
          .where(and(eq(pages.parentId, databaseId), eq(pages.type, "row")));
        const byName = new Map<string, string>();
        const newOpts: SelectOption[] = to === "status" ? defaultStatusOptions() : [];
        for (const o of newOpts) byName.set(o.name.toLowerCase(), o.id);
        for (const r of rows) {
          const old = r.properties[propertyId];
          const names =
            from === "multi_select" && Array.isArray(old)
              ? old.map((id) => options.find((o) => o.id === id)?.name ?? "")
              : ((convertValue(old, from, "text", options) as string | undefined)?.split(",") ?? []);
          const ids: string[] = [];
          for (const raw of names) {
            const name = raw.trim();
            if (!name) continue;
            let id = byName.get(name.toLowerCase());
            if (!id) {
              id = randomUUID();
              byName.set(name.toLowerCase(), id);
              newOpts.push({ id, name, color: randomColor() });
            }
            ids.push(id);
          }
          const value = to === "multi_select" ? ids : ids[0];
          await tx
            .update(pages)
            .set({
              properties: sql`${pages.properties} || ${JSON.stringify({ [propertyId]: value ?? null })}::jsonb`,
            })
            .where(eq(pages.id, r.id));
        }
        patch.config = { ...(patch.config ?? prop.config), options: newOpts };
      } else {
        const rows = await tx
          .select({ id: pages.id, properties: pages.properties })
          .from(pages)
          .where(and(eq(pages.parentId, databaseId), eq(pages.type, "row")));
        for (const r of rows) {
          const v = convertValue(r.properties[propertyId], from, to, options);
          await tx
            .update(pages)
            .set({
              properties:
                v === undefined
                  ? sql`${pages.properties} - ${propertyId}`
                  : sql`${pages.properties} || ${JSON.stringify({ [propertyId]: v })}::jsonb`,
            })
            .where(eq(pages.id, r.id));
        }
        patch.config = normalizeConfig(to, input.config ?? (to === "number" ? {} : {}));
      }
    }
    if (Object.keys(patch).length)
      await tx.update(dbProperties).set(patch).where(eq(dbProperties.id, propertyId));
  });
  emit(page.workspaceId, { type: "database", databaseId });
  const [updated] = await db.select().from(dbProperties).where(eq(dbProperties.id, propertyId));
  return toProp(updated!);
}

export async function deleteProperty(userId: string, databaseId: string, propertyId: string) {
  const { page } = await requireDatabase(userId, databaseId, "edit");
  const [prop] = await db
    .select()
    .from(dbProperties)
    .where(and(eq(dbProperties.id, propertyId), eq(dbProperties.databaseId, databaseId)));
  if (!prop) throw notFound("Property not found");
  if (prop.type === "title") throw badRequest("The title column can't be deleted");
  await db.transaction(async (tx) => {
    await tx.delete(dbProperties).where(eq(dbProperties.id, propertyId));
    await tx
      .update(pages)
      .set({ properties: sql`${pages.properties} - ${propertyId}` })
      .where(and(eq(pages.parentId, databaseId), eq(pages.type, "row")));
    // Unlink the partner column of a two-way relation.
    const partnerId = prop.config.relatedPropertyId as string | undefined;
    if (partnerId) {
      const [partner] = await tx.select().from(dbProperties).where(eq(dbProperties.id, partnerId));
      if (partner) {
        await tx
          .update(dbProperties)
          .set({ config: { ...partner.config, relatedPropertyId: null } })
          .where(eq(dbProperties.id, partnerId));
      }
    }
    // Views that grouped by it fall back to no grouping.
    await tx
      .update(dbViews)
      .set({ groupBy: null })
      .where(and(eq(dbViews.databaseId, databaseId), eq(dbViews.groupBy, propertyId)));
  });
  emit(page.workspaceId, { type: "database", databaseId });
}

// ── Views ────────────────────────────────────────────────────

type ViewType = "table" | "board" | "list" | "calendar" | "gallery";

export async function createView(
  userId: string,
  databaseId: string,
  input: { name: string; type: ViewType; duplicateOf?: string },
) {
  const { page } = await requireDatabase(userId, databaseId, "edit");
  const [last] = await db
    .select({ position: dbViews.position })
    .from(dbViews)
    .where(eq(dbViews.databaseId, databaseId))
    .orderBy(desc(dbViews.position))
    .limit(1);
  const props = await propsOf(db, databaseId);
  let base: Partial<typeof dbViews.$inferInsert> = {};
  if (input.duplicateOf) {
    const [src] = await db
      .select()
      .from(dbViews)
      .where(and(eq(dbViews.id, input.duplicateOf), eq(dbViews.databaseId, databaseId)));
    if (src) base = { filters: src.filters, sorts: src.sorts, groupBy: src.groupBy, config: src.config };
  }
  // Sensible defaults: boards group by the first status/select column, calendars use the first date.
  if (input.type === "board" && !base.groupBy)
    base.groupBy =
      props.find((p) => p.type === "status")?.id ?? props.find((p) => p.type === "select")?.id ?? null;
  if (input.type === "calendar" && !base.config?.dateProperty) {
    base.config = { ...(base.config ?? {}), dateProperty: props.find((p) => p.type === "date")?.id ?? null };
  }
  const [view] = await db
    .insert(dbViews)
    .values({
      databaseId,
      name: input.name,
      type: input.type,
      position: generateKeyBetween(last?.position ?? null, null),
      ...base,
    })
    .returning();
  emit(page.workspaceId, { type: "database", databaseId });
  return toView(view);
}

export async function updateView(
  userId: string,
  databaseId: string,
  viewId: string,
  input: Partial<{
    name: string;
    type: ViewType;
    filters: FilterGroup | null;
    sorts: Sort[];
    groupBy: string | null;
    config: Record<string, unknown>;
  }>,
) {
  const { page } = await requireDatabase(userId, databaseId, "edit");
  const [view] = await db
    .select()
    .from(dbViews)
    .where(and(eq(dbViews.id, viewId), eq(dbViews.databaseId, databaseId)));
  if (!view) throw notFound("View not found");
  const patch: Partial<typeof dbViews.$inferInsert> = {};
  if (input.name !== undefined) patch.name = input.name;
  if (input.type !== undefined) patch.type = input.type;
  if (input.filters !== undefined) patch.filters = input.filters;
  if (input.sorts !== undefined) patch.sorts = input.sorts;
  if (input.groupBy !== undefined) patch.groupBy = input.groupBy;
  if (input.config !== undefined) patch.config = { ...view.config, ...input.config };
  const [updated] = await db.update(dbViews).set(patch).where(eq(dbViews.id, viewId)).returning();
  emit(page.workspaceId, { type: "database", databaseId });
  return toView(updated!);
}

export async function deleteView(userId: string, databaseId: string, viewId: string) {
  const { page } = await requireDatabase(userId, databaseId, "edit");
  const views = await db.select({ id: dbViews.id }).from(dbViews).where(eq(dbViews.databaseId, databaseId));
  if (views.length <= 1) throw badRequest("A database needs at least one view");
  await db.delete(dbViews).where(and(eq(dbViews.id, viewId), eq(dbViews.databaseId, databaseId)));
  emit(page.workspaceId, { type: "database", databaseId });
}

// ── Rows ─────────────────────────────────────────────────────

type RowRecord = {
  id: string;
  title: string;
  icon: string | null;
  properties: Record<string, unknown>;
  position: string;
  created_at: Date;
  updated_at: Date;
  created_by: string;
  updated_by: string | null;
};

export async function listRows(
  userId: string,
  databaseId: string,
  opts: {
    viewId?: string;
    q?: string;
    limit: number;
    offset: number;
    filters?: FilterGroup | null;
    sorts?: Sort[] | null;
  },
) {
  await requireDatabase(userId, databaseId);
  return queryRows(databaseId, opts);
}

/** Rows without an access check. Callers must check access first (e.g. a public link). */
export async function queryRows(
  databaseId: string,
  opts: {
    viewId?: string;
    q?: string;
    limit: number;
    offset: number;
    filters?: FilterGroup | null;
    sorts?: Sort[] | null;
  },
) {
  const props = (await propsOf(db, databaseId)).map(toProp);
  const propMap = new Map(props.map((p) => [p.id, p as PropDef]));

  let filters = opts.filters;
  let sorts = opts.sorts;
  if (opts.viewId && (filters === undefined || sorts === undefined)) {
    const [view] = await db
      .select()
      .from(dbViews)
      .where(and(eq(dbViews.id, opts.viewId), eq(dbViews.databaseId, databaseId)));
    if (view) {
      filters ??= view.filters as FilterGroup | null;
      sorts ??= view.sorts as Sort[];
    }
  }

  const where = [sql`p.parent_id = ${databaseId}`, sql`p.type = 'row'`, sql`p.deleted_at is null`];
  const f = filterSql(filters, propMap);
  if (f) where.push(f);
  if (opts.q?.trim()) {
    const like = `%${opts.q.trim().replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where.push(sql`(p.title ilike ${like} or p.properties::text ilike ${like})`);
  }
  const whereSql = sql.join(where, sql` and `);

  const [rows, [{ total }]] = await Promise.all([
    db.execute(sql`
      select p.id, p.title, p.icon, p.properties, p.position, p.created_at, p.updated_at, p.created_by, p.updated_by
      from pages p
      where ${whereSql}
      order by ${orderSql(sorts, propMap)}
      limit ${opts.limit} offset ${opts.offset}
    `) as unknown as Promise<RowRecord[]>,
    db.execute(sql`select count(*)::int as total from pages p where ${whereSql}`) as unknown as Promise<
      { total: number }[]
    >,
  ]);

  // Titles of linked pages, and rollup values.
  const relationProps = props.filter((p) => p.type === "relation");
  const linkedIds = new Set<string>();
  for (const r of rows)
    for (const p of relationProps)
      for (const id of (r.properties[p.id] as string[] | undefined) ?? []) linkedIds.add(id);
  const linked = linkedIds.size
    ? await db
        .select({
          id: pages.id,
          title: pages.title,
          icon: pages.icon,
          properties: pages.properties,
          deletedAt: pages.deletedAt,
        })
        .from(pages)
        .where(inArray(pages.id, [...linkedIds]))
    : [];
  const linkedMap = new Map(linked.filter((l) => !l.deletedAt).map((l) => [l.id, l]));

  const rollups = props.filter((p) => p.type === "rollup");
  const targetPropTypes = new Map<string, (typeof props)[number]>();
  for (const r of rollups) {
    const target = r.config.targetPropertyId as string | undefined;
    if (target && !targetPropTypes.has(target)) {
      const [tp] = await db.select().from(dbProperties).where(eq(dbProperties.id, target));
      if (tp) targetPropTypes.set(target, toProp(tp));
    }
  }

  return {
    total,
    rows: rows.map((r) => {
      const properties: Record<string, unknown> = { ...r.properties };
      for (const p of relationProps) {
        const ids = (properties[p.id] as string[] | undefined) ?? [];
        properties[p.id] = ids.filter((id) => linkedMap.has(id));
      }
      for (const ru of rollups) {
        const rel = ru.config.relationPropertyId as string | undefined;
        const target = targetPropTypes.get(ru.config.targetPropertyId as string);
        const ids = rel ? ((properties[rel] as string[] | undefined) ?? []) : [];
        const related = ids.map((id) => linkedMap.get(id)).filter((x) => x !== undefined);
        properties[ru.id] = computeRollup(String(ru.config.fn ?? "count"), related, target);
      }
      return {
        id: r.id,
        title: r.title,
        icon: r.icon,
        properties,
        position: r.position,
        createdAt: iso(new Date(r.created_at))!,
        updatedAt: iso(new Date(r.updated_at))!,
        createdBy: r.created_by,
        updatedBy: r.updated_by,
      };
    }),
    linked: Object.fromEntries([...linkedMap.values()].map((l) => [l.id, { title: l.title, icon: l.icon }])),
  };
}

function computeRollup(
  fn: string,
  related: { title: string; properties: Record<string, unknown> }[],
  target: { id: string; type: PropType; config: Record<string, unknown> } | undefined,
): unknown {
  const values = related.map((r) =>
    target?.type === "title" ? r.title : target ? r.properties[target.id] : r.title,
  );
  const nums = values.map((v) => (typeof v === "number" ? v : Number.NaN)).filter((n) => Number.isFinite(n));
  const filled = values.filter(
    (v) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0),
  );
  switch (fn) {
    case "count":
      return related.length;
    case "count_values":
      return filled.length;
    case "sum":
      return nums.reduce((a, b) => a + b, 0);
    case "average":
      return nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100 : null;
    case "min":
      return nums.length ? Math.min(...nums) : null;
    case "max":
      return nums.length ? Math.max(...nums) : null;
    case "percent_checked":
      return related.length
        ? Math.round((values.filter((v) => v === true).length / related.length) * 100)
        : null;
    case "percent_done": {
      const done = new Set(
        ((target?.config.options as SelectOption[] | undefined) ?? [])
          .filter((o) => o.group === "done")
          .map((o) => o.id),
      );
      return related.length
        ? Math.round(
            (values.filter((v) => typeof v === "string" && done.has(v)).length / related.length) * 100,
          )
        : null;
    }
    case "earliest":
    case "latest": {
      const dates = values
        .map((v) => (v && typeof v === "object" ? (v as { start?: string }).start : undefined))
        .filter((d): d is string => Boolean(d))
        .sort();
      return (fn === "earliest" ? dates[0] : dates.at(-1)) ?? null;
    }
    default:
      return related.map((r) => r.title).join(", ");
  }
}

/** Checks and cleans incoming values; computed columns and unknown ids are dropped. */
function sanitize(props: Map<string, ReturnType<typeof toProp>>, input: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [id, raw] of Object.entries(input)) {
    const p = props.get(id);
    if (!p || p.type === "title" || COMPUTED.has(p.type)) continue;
    if (raw === null) {
      out[id] = null;
      continue;
    }
    switch (p.type) {
      case "text":
      case "url":
      case "email":
      case "phone":
        out[id] = String(raw).slice(0, 10_000);
        break;
      case "number": {
        const n = typeof raw === "number" ? raw : Number.parseFloat(String(raw));
        out[id] = Number.isFinite(n) ? n : null;
        break;
      }
      case "checkbox":
        out[id] = raw === true || raw === "true";
        break;
      case "select":
      case "status": {
        const ids = new Set(((p.config.options as SelectOption[] | undefined) ?? []).map((o) => o.id));
        out[id] = typeof raw === "string" && ids.has(raw) ? raw : null;
        break;
      }
      case "multi_select": {
        const ids = new Set(((p.config.options as SelectOption[] | undefined) ?? []).map((o) => o.id));
        out[id] = Array.isArray(raw)
          ? [...new Set(raw.filter((x): x is string => typeof x === "string" && ids.has(x)))]
          : [];
        break;
      }
      case "person":
      case "relation":
        out[id] = Array.isArray(raw)
          ? [...new Set(raw.filter((x): x is string => typeof x === "string"))].slice(0, 500)
          : [];
        break;
      case "date": {
        const d = raw as { start?: string; end?: string | null; time?: boolean };
        const ok = (s?: string | null) =>
          typeof s === "string" && /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:\d{2})?)?$/.test(s);
        out[id] = ok(d?.start)
          ? { start: d.start, ...(ok(d.end) ? { end: d.end } : {}), ...(d.time ? { time: true } : {}) }
          : null;
        break;
      }
    }
  }
  return out;
}

export async function createRow(
  userId: string,
  databaseId: string,
  input: { title?: string; properties?: Record<string, unknown>; afterId?: string | null; first?: boolean },
) {
  const { page } = await requireDatabase(userId, databaseId, "edit");
  const props = new Map((await propsOf(db, databaseId)).map((p) => [p.id, toProp(p)]));
  const properties = sanitize(props, input.properties ?? {});
  const row = await db.transaction(async (tx) => {
    let afterId = input.afterId;
    if (input.first) {
      const [firstRow] = await tx
        .select({ position: pages.position })
        .from(pages)
        .where(and(eq(pages.parentId, databaseId), isNull(pages.deletedAt)))
        .orderBy(asc(pages.position))
        .limit(1);
      const [created] = await tx
        .insert(pages)
        .values({
          workspaceId: page.workspaceId,
          parentId: databaseId,
          type: "row",
          title: input.title ?? "",
          properties,
          position: generateKeyBetween(null, firstRow?.position ?? null),
          createdBy: userId,
          updatedBy: userId,
        })
        .returning();
      return created;
    }
    afterId ??= null;
    return createPage(
      userId,
      {
        workspaceId: page.workspaceId,
        parentId: databaseId,
        type: "row",
        title: input.title ?? "",
        properties,
        afterId,
      },
      tx,
    );
  });
  await syncRelations(databaseId, row.id, {}, properties, props);
  if (row.title) await upsertSearch(row.id);
  emit(page.workspaceId, { type: "database", databaseId });
  return { id: row.id };
}

export async function updateRow(
  userId: string,
  rowId: string,
  input: { title?: string; icon?: string | null; properties?: Record<string, unknown> },
) {
  const [row] = await db.select().from(pages).where(eq(pages.id, rowId));
  if (row?.type !== "row" || !row.parentId) throw notFound("Row not found");
  const { page } = await requireDatabase(userId, row.parentId, "edit");
  if (row.isLocked || page.isLocked) throw badRequest("This database is locked");
  const props = new Map((await propsOf(db, row.parentId)).map((p) => [p.id, toProp(p)]));
  const patch = sanitize(props, input.properties ?? {});

  const set: Partial<typeof pages.$inferInsert> & Record<string, unknown> = {
    updatedBy: userId,
    updatedAt: new Date(),
  };
  if (input.title !== undefined) set.title = input.title.slice(0, 500);
  if (input.icon !== undefined) set.icon = input.icon;
  if (Object.keys(patch).length) {
    set.properties = sql`${pages.properties} || ${JSON.stringify(patch)}::jsonb` as unknown as Record<
      string,
      unknown
    >;
  }
  await db.update(pages).set(set).where(eq(pages.id, rowId));
  await syncRelations(row.parentId, rowId, row.properties, patch, props);
  if (input.title !== undefined) await upsertSearch(rowId);
  emit(page.workspaceId, { type: "database", databaseId: row.parentId });
  if (input.title !== undefined || input.icon !== undefined) {
    emit(page.workspaceId, {
      type: "page",
      pageId: rowId,
      title: set.title ?? row.title,
      icon: input.icon ?? row.icon,
      parentId: row.parentId,
    });
  }
  return { id: rowId };
}

/** Keeps two-way relations in step: linking A→B also links B→A. */
async function syncRelations(
  databaseId: string,
  rowId: string,
  before: Record<string, unknown>,
  patch: Record<string, unknown>,
  props: Map<string, ReturnType<typeof toProp>>,
) {
  for (const [propId, value] of Object.entries(patch)) {
    const p = props.get(propId);
    if (p?.type !== "relation") continue;
    const partnerId = p.config.relatedPropertyId as string | null | undefined;
    const targetDb = p.config.databaseId as string | undefined;
    if (!partnerId || !targetDb) continue;
    const prev = new Set((before[propId] as string[] | undefined) ?? []);
    const next = new Set((value as string[] | null) ?? []);
    const added = [...next].filter((x) => !prev.has(x));
    const removed = [...prev].filter((x) => !next.has(x));
    for (const id of added) {
      await db.execute(sql`
        update pages set properties = jsonb_set(properties, array[${partnerId}::text],
          (select coalesce(jsonb_agg(distinct e), '[]'::jsonb) from jsonb_array_elements(coalesce(properties -> ${partnerId}, '[]'::jsonb) || ${JSON.stringify([rowId])}::jsonb) e))
        where id = ${id} and parent_id = ${targetDb}
      `);
    }
    for (const id of removed) {
      await db.execute(sql`
        update pages set properties = jsonb_set(properties, array[${partnerId}::text],
          coalesce((select jsonb_agg(e) from jsonb_array_elements(coalesce(properties -> ${partnerId}, '[]'::jsonb)) e where e <> to_jsonb(${rowId}::text)), '[]'::jsonb))
        where id = ${id} and parent_id = ${targetDb}
      `);
    }
    if (added.length || removed.length) {
      const [t] = await db.select({ ws: pages.workspaceId }).from(pages).where(eq(pages.id, targetDb));
      if (t) emit(t.ws, { type: "database", databaseId: targetDb });
    }
  }
  void databaseId;
}

export async function deleteRows(userId: string, databaseId: string, ids: string[]) {
  const { page } = await requireDatabase(userId, databaseId, "edit");
  if (!ids.length) return;
  await db
    .update(pages)
    .set({ deletedAt: new Date(), updatedBy: userId })
    .where(and(eq(pages.parentId, databaseId), eq(pages.type, "row"), inArray(pages.id, ids)));
  emit(page.workspaceId, { type: "database", databaseId });
}

export async function moveRow(
  userId: string,
  rowId: string,
  input: { afterId?: string | null; beforeId?: string | null },
) {
  const [row] = await db.select().from(pages).where(eq(pages.id, rowId));
  if (row?.type !== "row" || !row.parentId) throw notFound("Row not found");
  const { page } = await requireDatabase(userId, row.parentId, "edit");
  const siblings = await db
    .select({ id: pages.id, position: pages.position })
    .from(pages)
    .where(and(eq(pages.parentId, row.parentId), eq(pages.type, "row"), isNull(pages.deletedAt)))
    .orderBy(asc(pages.position));
  const list = siblings.filter((s) => s.id !== rowId);
  let idx: number;
  if (input.afterId) idx = list.findIndex((s) => s.id === input.afterId);
  else if (input.beforeId) idx = list.findIndex((s) => s.id === input.beforeId) - 1;
  else idx = list.length - 1;
  const position = generateKeyBetween(list[idx]?.position ?? null, list[idx + 1]?.position ?? null);
  await db.update(pages).set({ position }).where(eq(pages.id, rowId));
  emit(page.workspaceId, { type: "database", databaseId: row.parentId });
}

/** Databases in a workspace the user can open, for picking a relation target. */
export async function listDatabases(userId: string, workspaceId: string) {
  const rows = await db
    .select({ id: pages.id, title: pages.title, icon: pages.icon })
    .from(pages)
    .where(and(eq(pages.workspaceId, workspaceId), eq(pages.type, "database"), isNull(pages.deletedAt)))
    .orderBy(asc(pages.title));
  const out = [];
  for (const r of rows) {
    const a = await requirePage(userId, r.id, "view").catch(() => null);
    if (a && !a.inTrash) out.push(r);
  }
  return out;
}

/** Rows of a database for a relation picker, searched by title. */
export async function pickRows(userId: string, databaseId: string, q: string) {
  await requireDatabase(userId, databaseId);
  const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
  return db
    .select({ id: pages.id, title: pages.title, icon: pages.icon })
    .from(pages)
    .where(
      and(
        eq(pages.parentId, databaseId),
        eq(pages.type, "row"),
        isNull(pages.deletedAt),
        sql`${pages.title} ilike ${like}`,
      ),
    )
    .orderBy(asc(pages.title))
    .limit(30);
}
