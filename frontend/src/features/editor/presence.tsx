import { CloudOff } from "lucide-react";
import { useEffect, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { initials } from "@/components/user-avatar";
import type { CollabState } from "./use-collab-doc";

/**
 * True when the page really isn't syncing. Every page starts out "connecting" for a moment, so
 * the notice waits a little before it shows, unless the device already says it has no network.
 */
function useOffline(collab: CollabState | null) {
  const down = collab !== null && collab.status !== "connected";
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!down) return setOffline(false);
    if (!navigator.onLine) return setOffline(true);
    const t = setTimeout(() => setOffline(true), 1500);
    return () => clearTimeout(t);
  }, [down]);
  return offline;
}

/** Avatars of the other people on this page, plus an offline notice. */
export function Presence({ collab }: { collab: CollabState | null }) {
  const offline = useOffline(collab);
  if (!collab) return null;
  // One avatar per person, even with several tabs open.
  const people = [...new Map(collab.peers.map((p) => [p.user.id, p.user])).values()];
  return (
    <div className="flex items-center gap-2">
      {offline && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span className="flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">
              <CloudOff className="size-3.5" /> Offline
            </span>
          </TooltipTrigger>
          <TooltipContent>Changes are saved on this device and sync when you're back online.</TooltipContent>
        </Tooltip>
      )}
      <div className="flex -space-x-1.5">
        {people.slice(0, 5).map((u) => (
          <Tooltip key={u.id}>
            <TooltipTrigger asChild>
              <span
                style={{ background: u.color }}
                className="grid size-6 place-items-center rounded-full text-[10px] font-medium text-white ring-2 ring-background"
              >
                {initials(u.name)}
              </span>
            </TooltipTrigger>
            <TooltipContent>{u.name} is here</TooltipContent>
          </Tooltip>
        ))}
        {people.length > 5 && (
          <span className="grid size-6 place-items-center rounded-full bg-muted text-[10px] ring-2 ring-background">
            +{people.length - 5}
          </span>
        )}
      </div>
    </div>
  );
}
