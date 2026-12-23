import type { Server, ServerWebSocket } from "bun";
import { eq } from "drizzle-orm";
import * as decoding from "lib0/decoding";
import * as encoding from "lib0/encoding";
import * as awarenessProtocol from "y-protocols/awareness";
import * as syncProtocol from "y-protocols/sync";
import * as Y from "yjs";
import { getSessionUser } from "../auth/middleware";
import { db } from "../db/client";
import { pageContent, pages } from "../db/schema";
import { getRole } from "../lib/access";
import { stripBasePath } from "../lib/base-path";
import { isAllowedOrigin } from "../lib/origins";
import { levelAtLeast, resolveAccess } from "../lib/permissions";
import { subscribe, type WorkspaceEvent } from "../services/events";
import { onContentSaved } from "../services/indexing";

const MSG_SYNC = 0;
const MSG_AWARENESS = 1;
const SAVE_DEBOUNCE_MS = 2000;
const SAVE_MAX_WAIT_MS = 10_000;

export type SocketData =
  | {
      kind: "doc";
      pageId: string;
      userId: string;
      readOnly: boolean;
      queue: Promise<void>;
      awarenessIds: Set<number>;
    }
  | { kind: "events"; workspaceId: string; userId: string; unsubscribe?: () => void };

type Conn = ServerWebSocket<SocketData>;

class Room {
  doc = new Y.Doc({ gc: true });
  awareness = new awarenessProtocol.Awareness(this.doc);
  conns = new Set<Conn>();
  ready: Promise<void>;
  workspaceId = "";
  lastEditor: string | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private firstDirtyAt = 0;
  private dirty = false;

  constructor(public pageId: string) {
    this.awareness.setLocalState(null);
    this.ready = this.load();

    this.doc.on("update", (update: Uint8Array, origin: unknown) => {
      const encoder = encoding.createEncoder();
      encoding.writeVarUint(encoder, MSG_SYNC);
      syncProtocol.writeUpdate(encoder, update);
      const msg = encoding.toUint8Array(encoder);
      for (const c of this.conns) c.send(msg);
      if (origin && typeof origin === "object" && "data" in origin) {
        this.lastEditor = (origin as Conn).data.userId;
      }
      this.markDirty();
    });

    this.awareness.on(
      "update",
      (
        { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
        origin: unknown,
      ) => {
        const changed = [...added, ...updated, ...removed];
        if (origin && typeof origin === "object" && "data" in origin) {
          const ids = ((origin as Conn).data as Extract<SocketData, { kind: "doc" }>).awarenessIds;
          for (const id of added) ids.add(id);
          for (const id of removed) ids.delete(id);
        }
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, MSG_AWARENESS);
        encoding.writeVarUint8Array(
          encoder,
          awarenessProtocol.encodeAwarenessUpdate(this.awareness, changed),
        );
        const msg = encoding.toUint8Array(encoder);
        for (const c of this.conns) c.send(msg);
      },
    );
  }

  private async load() {
    const [row] = await db
      .select({ ydoc: pageContent.ydoc, workspaceId: pages.workspaceId })
      .from(pages)
      .leftJoin(pageContent, eq(pageContent.pageId, pages.id))
      .where(eq(pages.id, this.pageId));
    this.workspaceId = row?.workspaceId ?? "";
    if (row?.ydoc) Y.applyUpdate(this.doc, row.ydoc, "load");
  }

  private markDirty() {
    if (!this.dirty) this.firstDirtyAt = Date.now();
    this.dirty = true;
    clearTimeout(this.saveTimer);
    const wait = Math.max(0, Math.min(SAVE_DEBOUNCE_MS, this.firstDirtyAt + SAVE_MAX_WAIT_MS - Date.now()));
    this.saveTimer = setTimeout(() => void this.save(), wait);
  }

  async save() {
    clearTimeout(this.saveTimer);
    if (!this.dirty) return;
    this.dirty = false;
    const state = Y.encodeStateAsUpdate(this.doc);
    try {
      await db
        .insert(pageContent)
        .values({ pageId: this.pageId, ydoc: state })
        .onConflictDoUpdate({ target: pageContent.pageId, set: { ydoc: state, updatedAt: new Date() } });
      await db
        .update(pages)
        .set({ updatedAt: new Date(), ...(this.lastEditor ? { updatedBy: this.lastEditor } : {}) })
        .where(eq(pages.id, this.pageId));
      await onContentSaved(this.pageId, this.doc, this.lastEditor);
    } catch (e) {
      // The page may have been deleted forever while open; nothing to save then.
      if (!String(e).includes("foreign key")) console.error("collab save failed", this.pageId, e);
    }
  }
}

const rooms = new Map<string, Room>();

function getRoom(pageId: string) {
  let room = rooms.get(pageId);
  if (!room) {
    room = new Room(pageId);
    rooms.set(pageId, room);
  }
  return room;
}

/** The live document for a page if someone has it open (used by snapshots and exports). */
export function getOpenDoc(pageId: string) {
  return rooms.get(pageId)?.doc ?? null;
}

/** Replaces a page's live content, e.g. when restoring a version. */
export async function replaceOpenDoc(pageId: string, apply: (doc: Y.Doc) => void) {
  const room = rooms.get(pageId);
  if (!room) return false;
  await room.ready;
  apply(room.doc);
  await room.save();
  return true;
}

function send(conn: Conn, data: Uint8Array) {
  if (conn.readyState === 1) conn.send(data);
}

async function onDocMessage(conn: Conn, room: Room, raw: Uint8Array) {
  const data = conn.data as Extract<SocketData, { kind: "doc" }>;
  const decoder = decoding.createDecoder(raw);
  const type = decoding.readVarUint(decoder);
  if (type === MSG_SYNC) {
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MSG_SYNC);
    if (data.readOnly) {
      // Viewers may ask for the document (step 1) but their edits are ignored.
      const sub = decoding.readVarUint(decoder);
      if (sub === syncProtocol.messageYjsSyncStep1) syncProtocol.readSyncStep1(decoder, encoder, room.doc);
    } else {
      syncProtocol.readSyncMessage(decoder, encoder, room.doc, conn);
    }
    if (encoding.length(encoder) > 1) send(conn, encoding.toUint8Array(encoder));
  } else if (type === MSG_AWARENESS) {
    awarenessProtocol.applyAwarenessUpdate(room.awareness, decoding.readVarUint8Array(decoder), conn);
  }
}

/** Handles WebSocket upgrades for /collab/:pageId and /events/:workspaceId. Returns undefined when not a socket route. */
export async function handleUpgrade(req: Request, server: Server<SocketData>): Promise<Response | undefined> {
  const url = new URL(req.url);
  const match = stripBasePath(url.pathname).match(/^\/(collab|events)\/([0-9a-f-]{36})$/);
  if (!match) return undefined;

  const origin = req.headers.get("origin");
  if (origin && !isAllowedOrigin(origin)) return new Response("Bad origin", { status: 403 });

  // Browsers can't add headers to a WebSocket, so the app sends its login token as ?token=.
  const headers = new Headers(req.headers);
  const token = url.searchParams.get("token");
  if (token) headers.set("authorization", `Bearer ${token}`);
  const user = await getSessionUser(headers);
  if (!user) return new Response("Sign in required", { status: 401 });

  const [, kind, id] = match as unknown as [string, "collab" | "events", string];
  if (kind === "collab") {
    const access = await resolveAccess(user.id, id);
    if (!access?.level) return new Response("Not found", { status: 404 });
    const readOnly = access.inTrash || !levelAtLeast(access.level, "edit") || (await isLocked(id));
    const ok = server.upgrade(req, {
      data: {
        kind: "doc",
        pageId: id,
        userId: user.id,
        readOnly,
        queue: Promise.resolve(),
        awarenessIds: new Set(),
      },
    });
    return ok ? new Response(null) : new Response("Upgrade failed", { status: 400 });
  }

  const role = await getRole(id, user.id);
  if (!role) return new Response("Not found", { status: 404 });
  const ok = server.upgrade(req, { data: { kind: "events", workspaceId: id, userId: user.id } });
  return ok ? new Response(null) : new Response("Upgrade failed", { status: 400 });
}

async function isLocked(pageId: string) {
  const [row] = await db.select({ isLocked: pages.isLocked }).from(pages).where(eq(pages.id, pageId));
  return row?.isLocked ?? false;
}

/** Only forward an event to someone who can see the page it's about. */
async function canSee(userId: string, event: WorkspaceEvent) {
  if (
    event.type === "page" ||
    event.type === "comments" ||
    event.type === "permissions" ||
    event.type === "trash"
  ) {
    const access = await resolveAccess(userId, event.pageId);
    return Boolean(access?.level);
  }
  if (event.type === "database") {
    const access = await resolveAccess(userId, event.databaseId);
    return Boolean(access?.level);
  }
  return true;
}

export const websocket = {
  idleTimeout: 120,
  async open(conn: Conn) {
    if (conn.data.kind === "events") {
      const { userId } = conn.data;
      conn.data.unsubscribe = subscribe(conn.data.workspaceId, (event) => {
        void canSee(userId, event).then(
          (ok) => ok && conn.readyState === 1 && conn.send(JSON.stringify(event)),
        );
      });
      return;
    }
    const room = getRoom(conn.data.pageId);
    room.conns.add(conn);
    await room.ready;
    const encoder = encoding.createEncoder();
    encoding.writeVarUint(encoder, MSG_SYNC);
    syncProtocol.writeSyncStep1(encoder, room.doc);
    send(conn, encoding.toUint8Array(encoder));
    const states = room.awareness.getStates();
    if (states.size > 0) {
      const enc = encoding.createEncoder();
      encoding.writeVarUint(enc, MSG_AWARENESS);
      encoding.writeVarUint8Array(
        enc,
        awarenessProtocol.encodeAwarenessUpdate(room.awareness, [...states.keys()]),
      );
      send(conn, encoding.toUint8Array(enc));
    }
  },
  message(conn: Conn, message: string | Buffer) {
    if (conn.data.kind !== "doc") return;
    const data = conn.data;
    const room = rooms.get(data.pageId);
    if (!room || typeof message === "string") return;
    const bytes = new Uint8Array(message);
    // Handle messages one at a time, after the document has loaded.
    data.queue = data.queue
      .then(() => room.ready)
      .then(() => onDocMessage(conn, room, bytes))
      .catch((e) => console.error("collab message failed", e));
  },
  async close(conn: Conn) {
    if (conn.data.kind === "events") {
      conn.data.unsubscribe?.();
      return;
    }
    const room = rooms.get(conn.data.pageId);
    if (!room) return;
    room.conns.delete(conn);
    awarenessProtocol.removeAwarenessStates(room.awareness, [...conn.data.awarenessIds], null);
    if (room.conns.size === 0) {
      await room.save();
      // Someone may have reconnected while saving.
      if (room.conns.size === 0) {
        rooms.delete(room.pageId);
        room.awareness.destroy();
        room.doc.destroy();
      }
    }
  },
};

/** Saves every open document. Called on shutdown. */
export async function flushAll() {
  await Promise.all([...rooms.values()].map((r) => r.save()));
}
