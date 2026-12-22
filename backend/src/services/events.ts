/**
 * In-process event bus for live updates. The WebSocket server subscribes per workspace and
 * forwards events to connected browsers. With several API servers, swap this for Postgres
 * LISTEN/NOTIFY so every server sees every event.
 */
export type WorkspaceEvent =
  | { type: "tree"; parentId: string | null; isPrivate: boolean }
  | { type: "page"; pageId: string; title: string; icon: string | null; parentId: string | null }
  | { type: "trash"; pageId: string }
  | { type: "database"; databaseId: string }
  | { type: "comments"; pageId: string }
  | { type: "permissions"; pageId: string };

type Listener = (event: WorkspaceEvent) => void;
const listeners = new Map<string, Set<Listener>>();

export function emit(workspaceId: string, event: WorkspaceEvent) {
  for (const fn of listeners.get(workspaceId) ?? []) {
    try {
      fn(event);
    } catch (e) {
      console.error("event listener failed", e);
    }
  }
}

export function subscribe(workspaceId: string, fn: Listener) {
  let set = listeners.get(workspaceId);
  if (!set) {
    set = new Set();
    listeners.set(workspaceId, set);
  }
  const subs = set;
  subs.add(fn);
  return () => {
    subs.delete(fn);
    if (subs.size === 0) listeners.delete(workspaceId);
  };
}
