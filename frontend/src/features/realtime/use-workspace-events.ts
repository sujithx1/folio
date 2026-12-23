import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { WS_URL } from "@/features/editor/use-collab-doc";
import { pageKeys, patchPageInCaches } from "@/features/pages/queries";
import { tokenQuery } from "@/lib/auth-token";

type WorkspaceEvent =
  | { type: "tree"; parentId: string | null; isPrivate: boolean }
  | { type: "page"; pageId: string; title: string; icon: string | null; parentId: string | null }
  | { type: "trash"; pageId: string }
  | { type: "database"; databaseId: string }
  | { type: "comments"; pageId: string }
  | { type: "permissions"; pageId: string };

/** Keeps the sidebar and open pages in step with changes other people make. Reconnects on its own. */
export function useWorkspaceEvents(workspaceId: string) {
  const qc = useQueryClient();
  const [online, setOnline] = useState(true);

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const handle = (e: WorkspaceEvent) => {
      switch (e.type) {
        case "tree":
          qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) });
          break;
        case "page":
          patchPageInCaches(qc, e.pageId, { title: e.title, icon: e.icon });
          break;
        case "trash":
          qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) });
          qc.invalidateQueries({ queryKey: pageKeys.page(e.pageId) });
          break;
        case "database":
          qc.invalidateQueries({ queryKey: ["database", e.databaseId] });
          break;
        case "comments":
          qc.invalidateQueries({ queryKey: ["comments", e.pageId] });
          break;
        case "permissions":
          qc.invalidateQueries({ queryKey: pageKeys.page(e.pageId) });
          qc.invalidateQueries({ queryKey: ["permissions", e.pageId] });
          qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) });
          break;
      }
    };

    const connect = () => {
      ws = new WebSocket(`${WS_URL}/events/${workspaceId}${tokenQuery()}`);
      ws.onopen = () => {
        // Anything could have changed while we were away.
        if (retry > 0) qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) });
        retry = 0;
        setOnline(true);
      };
      ws.onmessage = (m) => {
        try {
          handle(JSON.parse(m.data as string) as WorkspaceEvent);
        } catch {
          /* ignore malformed */
        }
      };
      ws.onclose = () => {
        if (stopped) return;
        setOnline(false);
        retry++;
        timer = setTimeout(connect, Math.min(10_000, 500 * 2 ** retry));
      };
    };
    connect();

    return () => {
      stopped = true;
      clearTimeout(timer);
      ws?.close();
    };
  }, [workspaceId, qc]);

  return online;
}
