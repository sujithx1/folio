import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector,
} from "drizzle-orm/pg-core";
import { user } from "./auth";

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (v) => Buffer.from(v),
  fromDriver: (v) => new Uint8Array(v),
});

const tsvector = customType<{ data: string }>({ dataType: () => "tsvector" });

const ts = (name: string) => timestamp(name, { withTimezone: true });

// ── Workspaces ────────────────────────────────────────────────

export const workspaceRole = pgEnum("workspace_role", ["owner", "admin", "member", "guest"]);

export const workspaces = pgTable("workspaces", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  icon: text("icon"),
  ownerId: text("owner_id")
    .notNull()
    .references(() => user.id),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: workspaceRole("role").notNull().default("member"),
    joinedAt: ts("joined_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.workspaceId, t.userId] }), index("members_user_idx").on(t.userId)],
);

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: workspaceRole("role").notNull().default("member"),
    token: text("token").notNull().unique(),
    invitedBy: text("invited_by")
      .notNull()
      .references(() => user.id),
    expiresAt: ts("expires_at").notNull(),
    acceptedAt: ts("accepted_at"),
    /** Set when someone outside the workspace is invited to one page (as a guest). */
    pageId: uuid("page_id"),
    pageLevel: text("page_level"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("invitations_ws_idx").on(t.workspaceId)],
);

// ── Pages (pages, databases and database rows) ───────────────

export const pageType = pgEnum("page_type", ["page", "database", "row"]);

export const pages = pgTable(
  "pages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => pages.id, { onDelete: "cascade" }),
    position: text("position").notNull(),
    type: pageType("type").notNull().default("page"),
    title: text("title").notNull().default(""),
    icon: text("icon"),
    cover: text("cover"),
    /** Database rows: values keyed by property id. */
    properties: jsonb("properties").$type<Record<string, unknown>>().notNull().default({}),
    /** Private pages are only visible to their creator unless shared. */
    isPrivate: boolean("is_private").notNull().default(false),
    isLocked: boolean("is_locked").notNull().default(false),
    fullWidth: boolean("full_width").notNull().default(false),
    isTemplate: boolean("is_template").notNull().default(false),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    updatedBy: text("updated_by").references(() => user.id),
    createdAt: ts("created_at").notNull().defaultNow(),
    updatedAt: ts("updated_at").notNull().defaultNow(),
    deletedAt: ts("deleted_at"),
  },
  (t) => [
    index("pages_tree_idx").on(t.workspaceId, t.parentId, t.position),
    index("pages_props_idx").using("gin", t.properties),
    index("pages_title_trgm_idx").using("gin", sql`${t.title} gin_trgm_ops`),
  ],
);

export const favorites = pgTable(
  "favorites",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    position: text("position").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.pageId] })],
);

/** The editor's Yjs document for a page. */
export const pageContent = pgTable("page_content", {
  pageId: uuid("page_id")
    .primaryKey()
    .references(() => pages.id, { onDelete: "cascade" }),
  ydoc: bytea("ydoc").notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const pageVersions = pgTable(
  "page_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    snapshot: bytea("snapshot").notNull(),
    title: text("title").notNull().default(""),
    createdBy: text("created_by").references(() => user.id),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("versions_page_idx").on(t.pageId, t.createdAt)],
);

// ── Search ───────────────────────────────────────────────────

export const pageSearch = pgTable(
  "page_search",
  {
    pageId: uuid("page_id")
      .primaryKey()
      .references(() => pages.id, { onDelete: "cascade" }),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    title: text("title").notNull().default(""),
    plainText: text("plain_text").notNull().default(""),
    tsv: tsvector("tsv").generatedAlwaysAs(
      sql`setweight(to_tsvector('english', coalesce(title, '')), 'A') || setweight(to_tsvector('english', coalesce(plain_text, '')), 'B')`,
    ),
    updatedAt: ts("updated_at").notNull().defaultNow(),
  },
  (t) => [index("search_tsv_idx").using("gin", t.tsv), index("search_ws_idx").on(t.workspaceId)],
);

export const pageChunks = pgTable(
  "page_chunks",
  {
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    text: text("text").notNull(),
    embedding: vector("embedding", { dimensions: 384 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.pageId, t.chunkIndex] }),
    index("chunks_embedding_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
  ],
);

// ── Databases ────────────────────────────────────────────────

export const propertyType = pgEnum("property_type", [
  "title",
  "text",
  "number",
  "select",
  "multi_select",
  "status",
  "date",
  "checkbox",
  "person",
  "url",
  "email",
  "phone",
  "relation",
  "rollup",
  "created_time",
  "created_by",
  "last_edited_time",
  "last_edited_by",
]);

export const dbProperties = pgTable(
  "db_properties",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    databaseId: uuid("database_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: propertyType("type").notNull(),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    position: text("position").notNull(),
  },
  (t) => [index("props_db_idx").on(t.databaseId)],
);

export const viewType = pgEnum("view_type", ["table", "board", "list", "calendar", "gallery"]);

export const dbViews = pgTable(
  "db_views",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    databaseId: uuid("database_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: viewType("type").notNull().default("table"),
    filters: jsonb("filters").$type<unknown>(),
    sorts: jsonb("sorts").$type<unknown[]>().notNull().default([]),
    groupBy: uuid("group_by"),
    config: jsonb("config").$type<Record<string, unknown>>().notNull().default({}),
    position: text("position").notNull(),
  },
  (t) => [index("views_db_idx").on(t.databaseId)],
);

// ── Sharing ──────────────────────────────────────────────────

export const permissionLevel = pgEnum("permission_level", ["full", "edit", "comment", "view"]);
export const subjectType = pgEnum("subject_type", ["user", "workspace"]);

export const pagePermissions = pgTable(
  "page_permissions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    subjectType: subjectType("subject_type").notNull(),
    /** User id, or the workspace id for workspace-wide overrides. */
    subjectId: text("subject_id").notNull(),
    level: permissionLevel("level").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [uniqueIndex("perm_unique_idx").on(t.pageId, t.subjectType, t.subjectId)],
);

export const shareLinks = pgTable("share_links", {
  pageId: uuid("page_id")
    .primaryKey()
    .references(() => pages.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  enabled: boolean("enabled").notNull().default(true),
  createdBy: text("created_by")
    .notNull()
    .references(() => user.id),
  createdAt: ts("created_at").notNull().defaultNow(),
});

// ── Comments ─────────────────────────────────────────────────

export const comments = pgTable(
  "comments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    pageId: uuid("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    blockId: text("block_id"),
    /** The text the comment is anchored to, for display. */
    quote: text("quote"),
    parentId: uuid("parent_id").references((): AnyPgColumn => comments.id, { onDelete: "cascade" }),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    body: text("body").notNull(),
    resolvedAt: ts("resolved_at"),
    editedAt: ts("edited_at"),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [index("comments_page_idx").on(t.pageId, t.createdAt)],
);
