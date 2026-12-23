import { useEffect, useState } from "react";
import { IndexeddbPersistence } from "y-indexeddb";
import { WebsocketProvider } from "y-websocket";
import * as Y from "yjs";
import { authToken } from "@/lib/auth-token";

export const WS_URL: string =
  import.meta.env.VITE_WS_URL ||
  `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}`;
export const FRAGMENT = "document-store";

export type CollabUser = { id: string; name: string; color: string };
export type Presence = { clientId: number; user: CollabUser };

export type CollabState = {
  doc: Y.Doc;
  provider: WebsocketProvider;
  status: "connecting" | "connected" | "disconnected";
  /** True once the server copy (or the offline copy) has loaded. */
  ready: boolean;
  peers: Presence[];
};

/**
 * One live Yjs document per open page: synced with the server over WebSocket and kept in
 * IndexedDB so pages open instantly and edits made offline are sent when the connection returns.
 */
export function useCollabDoc(pageId: string, user: CollabUser, enabled = true): CollabState | null {
  const [state, setState] = useState<CollabState | null>(null);

  // The user object is stable for a session; reconnecting when the name changes isn't needed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: see above
  useEffect(() => {
    if (!enabled || !pageId) return;
    const doc = new Y.Doc();
    const local = new IndexeddbPersistence(`folio:${pageId}`, doc);
    const token = authToken.get();
    const provider = new WebsocketProvider(`${WS_URL}/collab`, pageId, doc, {
      // Sockets can't carry an Authorization header, so the login token goes in the URL.
      params: token ? { token } : {},
      disableBc: true,
      maxBackoffTime: 5000,
    });
    provider.awareness.setLocalStateField("user", user);

    let current: CollabState = { doc, provider, status: "connecting", ready: false, peers: [] };
    const update = (patch: Partial<CollabState>) => {
      current = { ...current, ...patch };
      setState(current);
    };
    update({});

    const onStatus = ({ status }: { status: CollabState["status"] }) => update({ status });
    const onSync = (synced: boolean) => synced && update({ ready: true });
    const onPeers = () => {
      const peers: Presence[] = [];
      provider.awareness.getStates().forEach((s, clientId) => {
        if (clientId !== doc.clientID && s.user) peers.push({ clientId, user: s.user as CollabUser });
      });
      update({ peers });
    };
    provider.on("status", onStatus);
    provider.on("sync", onSync);
    provider.awareness.on("change", onPeers);
    local.on("synced", () => {
      // Show the offline copy right away if there is one; the server sync follows.
      if (doc.getXmlFragment(FRAGMENT).length > 0) update({ ready: true });
    });
    // Offline with nothing cached: still let the user start writing.
    const fallback = setTimeout(() => update({ ready: true }), 4000);

    return () => {
      clearTimeout(fallback);
      provider.off("status", onStatus);
      provider.off("sync", onSync);
      provider.awareness.off("change", onPeers);
      provider.destroy();
      void local.destroy();
      doc.destroy();
      setState(null);
    };
  }, [pageId, enabled]);

  return state;
}
