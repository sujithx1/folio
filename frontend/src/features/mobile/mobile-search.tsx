import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Clock, FilePlus2, Search, Sparkles, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api, unwrap } from "@/api/client";
import { PageIcon } from "@/features/pages/page-tree";
import { useCreatePage } from "@/features/pages/queries";
import { Snippet, useDebounced } from "@/features/search/search-dialog";
import { haptic } from "@/lib/platform";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useRecent } from "@/stores/recent";
import { useUi } from "@/stores/ui";
import { ListGroup } from "./action-sheet";

/** Search on a phone: a full screen with the keyboard up, recent pages first, results as you type. */
export function MobileSearch({
  workspaceId,
  canCreateShared,
}: {
  workspaceId: string;
  canCreateShared: boolean;
}) {
  const { searchOpen, setSearchOpen } = useUi();
  // Stays on screen for a moment while it fades out. That is also what stops the tap that
  // closed it from landing on whatever is underneath.
  const [shown, setShown] = useState(searchOpen);
  if (searchOpen && !shown) setShown(true);
  useEffect(() => {
    if (searchOpen || !shown) return;
    const t = setTimeout(() => setShown(false), 180);
    return () => clearTimeout(t);
  }, [searchOpen, shown]);

  if (!shown) return null;
  return (
    <SearchScreen
      workspaceId={workspaceId}
      canCreateShared={canCreateShared}
      leaving={!searchOpen}
      onClose={() => setSearchOpen(false)}
    />
  );
}

function SearchScreen({
  workspaceId,
  canCreateShared,
  leaving,
  onClose,
}: {
  workspaceId: string;
  canCreateShared: boolean;
  leaving: boolean;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const query = q.trim();
  const debounced = useDebounced(query, 150);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const create = useCreatePage(workspaceId);
  const recentAll = useRecent((s) => s.items);
  const recent = useMemo(
    () => recentAll.filter((i) => i.workspaceId === workspaceId).slice(0, 12),
    [recentAll, workspaceId],
  );

  const results = useQuery({
    queryKey: ["search", workspaceId, debounced],
    queryFn: () =>
      unwrap(
        api.GET("/api/workspaces/{workspaceId}/search", {
          params: { path: { workspaceId }, query: { q: debounced, limit: 20 } },
        }),
      ),
    enabled: debounced.length > 0,
    placeholderData: keepPreviousData,
  });

  useEffect(() => input.current?.focus(), []);

  const go = (pageId: string) => {
    onClose();
    navigate({ to: "/w/$workspaceId/p/$pageId", params: { workspaceId, pageId } });
  };

  const newPage = async () => {
    haptic.tap();
    try {
      const { id } = await create.mutateAsync({ title: query || undefined, isPrivate: !canCreateShared });
      go(id);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const typing = debounced.length > 0;
  const found = typing ? (results.data ?? []) : [];
  const nothing = typing && !results.isFetching && results.data?.length === 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      className={cn(
        "fixed inset-0 z-40 flex flex-col bg-sidebar",
        leaving
          ? "animate-out fill-mode-forwards duration-150 fade-out-0 slide-out-to-bottom-3"
          : "animate-in duration-200 fade-in-0 slide-in-from-bottom-3",
      )}
    >
      <search>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            input.current?.blur();
          }}
          className="flex items-center gap-1 px-4 pt-[calc(env(safe-area-inset-top)+0.5rem)] pb-2"
        >
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-card px-3.5 shadow-[0_0_0_1px_var(--border)] focus-within:shadow-[0_0_0_2px_var(--ring)]">
            <Search className="size-[18px] shrink-0 text-muted-foreground" strokeWidth={2} />
            <input
              ref={input}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search pages"
              aria-label="Search pages"
              type="search"
              enterKeyHint="search"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              className="h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
            />
            {q && (
              <button
                type="button"
                onClick={() => {
                  setQ("");
                  input.current?.focus();
                }}
                aria-label="Clear search"
                className="-mr-1.5 grid size-8 place-items-center"
              >
                <span className="grid size-[18px] place-items-center rounded-full bg-muted-foreground/45 text-card">
                  <X className="size-3" strokeWidth={3} />
                </span>
              </button>
            )}
          </label>
          <button
            type="button"
            onClick={onClose}
            className="h-11 shrink-0 px-2.5 text-[16px] font-medium text-primary"
          >
            Cancel
          </button>
        </form>
      </search>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-2 pb-[max(env(safe-area-inset-bottom),1.5rem)]">
        {!typing && recent.length > 0 && (
          <>
            <h2 className="px-1 pb-2 text-[13.5px] font-medium text-muted-foreground">Recent</h2>
            <ListGroup>
              {recent.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => go(r.id)}
                  className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[16px] active:bg-foreground/[0.06]"
                >
                  <PageIcon page={r} className="size-6 shrink-0 text-[20px] [&_svg]:size-5" />
                  <span className="min-w-0 flex-1 truncate">{r.title || "Untitled"}</span>
                  <Clock className="size-4 shrink-0 text-muted-foreground/60" />
                </button>
              ))}
            </ListGroup>
          </>
        )}

        {found.length > 0 && (
          <ListGroup>
            {found.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => go(r.id)}
                className="flex w-full items-start gap-3 px-4 py-3 text-left active:bg-foreground/[0.06]"
              >
                <PageIcon page={r} className="mt-px size-6 shrink-0 text-[20px] [&_svg]:size-5" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className="truncate text-[16px] font-medium">{r.title || "Untitled"}</span>
                    {r.match === "meaning" && (
                      <span className="flex shrink-0 items-center gap-1 text-[11.5px] text-muted-foreground">
                        <Sparkles className="size-3" /> similar
                      </span>
                    )}
                  </span>
                  <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
                    {r.parentTitle !== null && <>in {r.parentTitle || "Untitled"} · </>}
                    {timeAgo(r.updatedAt)}
                  </span>
                  <Snippet text={r.snippet} />
                </span>
              </button>
            ))}
          </ListGroup>
        )}

        {nothing && (
          <p className="px-6 pt-10 pb-6 text-center text-[15px] text-muted-foreground">
            No pages match “{debounced}”.
          </p>
        )}

        {(query || recent.length === 0) && (
          <ListGroup className="mt-3">
            <button
              type="button"
              onClick={() => void newPage()}
              disabled={create.isPending}
              className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[16px] text-primary active:bg-foreground/[0.06] disabled:opacity-60"
            >
              <FilePlus2 className="size-[21px] shrink-0" strokeWidth={1.75} />
              <span className="min-w-0 flex-1 truncate">{query ? `New page “${query}”` : "New page"}</span>
            </button>
          </ListGroup>
        )}
      </div>
    </div>
  );
}
