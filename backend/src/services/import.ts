import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { generateNKeysBetween } from "fractional-indexing";
import { db } from "../db/client";
import { dbProperties, pages } from "../db/schema";
import { badRequest } from "../lib/errors";
import { createDatabase } from "./databases";
import { emit } from "./events";
import { upsertSearch } from "./indexing";

/** Parses CSV (RFC 4180: quoted fields, escaped quotes, newlines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]!;
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

type Guess = "number" | "checkbox" | "date" | "select" | "text";

function guessType(values: string[]): Guess {
  const filled = values.map((v) => v.trim()).filter(Boolean);
  if (!filled.length) return "text";
  if (filled.every((v) => /^-?\d+(\.\d+)?$/.test(v.replace(/,/g, "")))) return "number";
  if (filled.every((v) => /^(true|false|yes|no|x|✓|checked|unchecked)$/i.test(v))) return "checkbox";
  if (filled.every((v) => /^\d{4}-\d{2}-\d{2}/.test(v))) return "date";
  const distinct = new Set(filled.map((v) => v.toLowerCase()));
  if (distinct.size <= Math.max(2, Math.min(12, filled.length / 3)) && filled.every((v) => v.length < 40))
    return "select";
  return "text";
}

/** Creates a database from CSV text: the first column becomes the title, other column types are guessed. */
export async function importCsv(
  userId: string,
  input: { workspaceId: string; parentId?: string | null; title: string; csv: string; isPrivate?: boolean },
) {
  const rows = parseCsv(input.csv);
  if (rows.length < 1) throw badRequest("The file is empty");
  if (rows.length > 10_001) throw badRequest("Up to 10,000 rows can be imported at once");
  const [header, ...data] = rows;
  const headers = header!.map((h, i) => h.trim() || `Column ${i + 1}`);

  const database = await createDatabase(userId, {
    workspaceId: input.workspaceId,
    parentId: input.parentId,
    title: input.title,
    isPrivate: input.isPrivate,
  });
  const existing = await db.select().from(dbProperties).where(eq(dbProperties.databaseId, database.id));
  const titleProp = existing.find((p) => p.type === "title")!;
  await db.update(dbProperties).set({ name: headers[0]! }).where(eq(dbProperties.id, titleProp.id));
  // Drop the default Tags column; the CSV defines the columns.
  for (const p of existing.filter((p) => p.type !== "title"))
    await db.delete(dbProperties).where(eq(dbProperties.id, p.id));

  const positions = generateNKeysBetween(titleProp.position, null, Math.max(1, headers.length - 1));
  const columns: { id: string; type: Guess; options: Map<string, string> }[] = [];
  for (let i = 1; i < headers.length; i++) {
    const type = guessType(data.map((r) => r[i] ?? ""));
    const options = new Map<string, string>();
    if (type === "select") {
      for (const v of data.map((r) => (r[i] ?? "").trim()).filter(Boolean)) {
        if (!options.has(v.toLowerCase())) options.set(v.toLowerCase(), randomUUID());
      }
    }
    const colors = ["gray", "blue", "green", "yellow", "orange", "purple", "pink", "red", "brown"];
    const [prop] = await db
      .insert(dbProperties)
      .values({
        databaseId: database.id,
        name: headers[i]!,
        type,
        position: positions[i - 1]!,
        config:
          type === "select"
            ? {
                options: [...options.entries()].map(([lower, id], k) => ({
                  id,
                  name: data.map((r) => (r[i] ?? "").trim()).find((v) => v.toLowerCase() === lower)!,
                  color: colors[k % colors.length],
                })),
              }
            : type === "number"
              ? { format: "number" }
              : {},
      })
      .returning({ id: dbProperties.id });
    columns.push({ id: prop!.id, type, options });
  }

  const rowPositions = generateNKeysBetween(null, null, Math.max(1, data.length));
  const values = data.map((r, idx) => {
    const properties: Record<string, unknown> = {};
    columns.forEach((col, k) => {
      const raw = (r[k + 1] ?? "").trim();
      if (!raw) return;
      if (col.type === "number") properties[col.id] = Number(raw.replace(/,/g, ""));
      else if (col.type === "checkbox") properties[col.id] = /^(true|yes|x|✓|checked)$/i.test(raw);
      else if (col.type === "date") properties[col.id] = { start: raw.slice(0, 10) };
      else if (col.type === "select") properties[col.id] = col.options.get(raw.toLowerCase());
      else properties[col.id] = raw;
    });
    return {
      workspaceId: input.workspaceId,
      parentId: database.id,
      type: "row" as const,
      title: (r[0] ?? "").trim().slice(0, 500),
      properties,
      position: rowPositions[idx]!,
      createdBy: userId,
      updatedBy: userId,
    };
  });
  for (let i = 0; i < values.length; i += 500) {
    const inserted = await db
      .insert(pages)
      .values(values.slice(i, i + 500))
      .returning({ id: pages.id });
    for (const r of inserted) await upsertSearch(r.id);
  }
  emit(input.workspaceId, { type: "database", databaseId: database.id });
  return { id: database.id, rows: data.length, columns: headers.length };
}
