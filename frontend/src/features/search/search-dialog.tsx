import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Clock, FilePlus2, Moon, Settings, Sparkles, Sun } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { api, unwrap } from "@/api/client";
import { useTheme } from "@/components/theme";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { PageIcon } from "@/features/pages/page-tree";
import { useCreatePage } from "@/features/pages/queries";
import { timeAgo } from "@/lib/time";
import { useRecent } from "@/stores/recent";
import { useUi } from "@/stores/ui";

export function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** Shows search matches with the matching words in bold. The server marks them with << >>. */
export function Snippet({ text }: { text: string }) {
  if (!text) return null;
  const parts = text.replace(/\s+/g, " ").split(/(<<.*?>>)/g);
  return (
    <span className="line-clamp-1 text-xs text-muted-foreground">
      {/* Snippet pieces never reorder, so their position is a fine key. */}
      {parts.map((p, i) =>
        p.startsWith("<<") ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static list
          <b key={i} className="font-semibold text-foreground">
            {p.slice(2, -2)}
          </b>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: static list
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </span>
  );
}

export function SearchDialog({
  workspaceId,
  canCreateShared,
}: {
  workspaceId: string;
  canCreateShared: boolean;
}) {
  const { searchOpen, setSearchOpen, openSettings } = useUi();
  const [q, setQ] = useState("");
  const debounced = useDebounced(q.trim(), 150);
  const navigate = useNavigate();
  const create = useCreatePage(workspaceId);
  const { resolvedTheme, setTheme } = useTheme();
  const recentAll = useRecent((s) => s.items);
  const recent = useMemo(
    () => recentAll.filter((i) => i.workspaceId === workspaceId).slice(0, 8),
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
    enabled: searchOpen && debounced.length > 0,
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "p")) {
        e.preventDefault();
        setSearchOpen(!useUi.getState().searchOpen);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSearchOpen]);

  useEffect(() => {
    if (!searchOpen) setQ("");
  }, [searchOpen]);

  const go = (pageId: string) => {
    setSearchOpen(false);
    navigate({ to: "/w/$workspaceId/p/$pageId", params: { workspaceId, pageId } });
  };

  const newPage = async (title?: string) => {
    const { id } = await create.mutateAsync({ title, isPrivate: !canCreateShared });
    go(id);
  };

  const showResults = debounced.length > 0;

  return (
    <CommandDialog
      open={searchOpen}
      onOpenChange={setSearchOpen}
      title="Search"
      description="Search pages or run a command"
      className="top-[15%] translate-y-0 sm:max-w-2xl"
    >
      <Command shouldFilter={false}>
        <CommandInput value={q} onValueChange={setQ} placeholder="Search pages, or type a command…" />
        <CommandList className="max-h-[60vh]">
          {showResults && !results.isFetching && results.data?.length === 0 && (
            <CommandEmpty>No pages match “{debounced}”.</CommandEmpty>
          )}
          {showResults && results.data && results.data.length > 0 && (
            <CommandGroup heading="Pages">
              {results.data.map((r) => (
                <CommandItem
                  key={r.id}
                  value={`page:${r.id}`}
                  onSelect={() => go(r.id)}
                  className="items-start gap-3 py-2"
                >
                  <PageIcon page={r} className="mt-0.5" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium">{r.title || "Untitled"}</span>
                      {r.parentTitle !== null && (
                        <span className="truncate text-xs text-muted-foreground">
                          in {r.parentTitle || "Untitled"}
                        </span>
                      )}
                      {r.match === "meaning" && (
                        <span
                          className="ml-auto flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground"
                          title="Found by meaning, not exact words"
                        >
                          <Sparkles className="size-3" /> similar
                        </span>
                      )}
                    </span>
                    <Snippet text={r.snippet} />
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(r.updatedAt)}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          {!showResults && recent.length > 0 && (
            <CommandGroup heading="Recent">
              {recent.map((r) => (
                <CommandItem key={r.id} value={`recent:${r.id}`} onSelect={() => go(r.id)}>
                  <PageIcon page={r} />
                  <span className="truncate">{r.title || "Untitled"}</span>
                  <Clock className="ml-auto size-3.5 text-muted-foreground" />
                </CommandItem>
              ))}
            </CommandGroup>
          )}
          <CommandSeparator />
          <CommandGroup heading="Actions">
            <CommandItem value="action:new" onSelect={() => void newPage(showResults ? q.trim() : undefined)}>
              <FilePlus2 className="size-4" /> {showResults ? `New page “${q.trim()}”` : "New page"}
            </CommandItem>
            {!showResults && (
              <>
                <CommandItem
                  value="action:settings"
                  onSelect={() => {
                    setSearchOpen(false);
                    openSettings("account");
                  }}
                >
                  <Settings className="size-4" /> Settings
                </CommandItem>
                <CommandItem
                  value="action:theme"
                  onSelect={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                >
                  {resolvedTheme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
                  Switch to {resolvedTheme === "dark" ? "light" : "dark"} mode
                </CommandItem>
              </>
            )}
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
