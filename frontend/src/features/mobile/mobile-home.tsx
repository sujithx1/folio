import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FilePlus2,
  LayoutTemplate,
  Link2,
  PenLine,
  Plus,
  Search,
  Share,
  SquarePen,
  Star,
  StarOff,
  Trash2,
  Upload,
  UserPlus,
} from "lucide-react";
import { type FormEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api, unwrap } from "@/api/client";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { UserAvatar } from "@/components/user-avatar";
import { ImportItem, TemplatesItem } from "@/features/pages/import-templates";
import { PageIcon } from "@/features/pages/page-tree";
import {
  childrenQuery,
  favoritesQuery,
  pageKeys,
  type Section,
  type TreeItem,
  useCreatePage,
  useDuplicatePage,
  useFavorite,
  useTrashPage,
  useUpdatePage,
} from "@/features/pages/queries";
import { TrashSheet } from "@/features/pages/trash-popover";
import type { Workspace } from "@/features/workspace/queries";
import type { SessionUser } from "@/lib/auth-client";
import { copyText, haptic, pageUrl, shareLink } from "@/lib/platform";
import { cn } from "@/lib/utils";
import { useRecent } from "@/stores/recent";
import { useTree } from "@/stores/tree";
import { useUi } from "@/stores/ui";
import { AccountSheet } from "./account-sheet";
import { ActionSheet, ListGroup, ListRow } from "./action-sheet";
import { useLongPress } from "./use-long-press";

/** Where each workspace's home was scrolled to, so coming back from a page lands where you left. */
const savedScroll = new Map<string, number>();

/**
 * The first screen on a phone: the workspace, recent pages and the page tree,
 * with search and "new page" under the thumb.
 */
export function MobileHome({ workspace, user }: { workspace: Workspace; user: SessionUser }) {
  const workspaceId = workspace.id;
  const guest = workspace.role === "guest";
  const navigate = useNavigate();
  const create = useCreatePage(workspaceId);
  const { setSearchOpen, openSettings } = useUi();
  const [accountOpen, setAccountOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const [actions, setActions] = useState<{ page: TreeItem; open: boolean } | null>(null);

  const scroller = useRef<HTMLDivElement>(null);
  // The top bar gets its frosted background as soon as the list moves under it, and the small
  // title once the large one has scrolled out of sight.
  const [scrolled, setScrolled] = useState(false);
  const [pastTitle, setPastTitle] = useState(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    el.scrollTop = savedScroll.get(workspaceId) ?? 0;
    const onScroll = () => {
      savedScroll.set(workspaceId, el.scrollTop);
      setScrolled(el.scrollTop > 4);
      setPastTitle(el.scrollTop > 56);
    };
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [workspaceId]);

  // Whatever you tap next is almost certainly a page, so fetch the editor while the list is read.
  useEffect(() => {
    const t = setTimeout(() => void import("@/features/editor/editor"), 1200);
    return () => clearTimeout(t);
  }, []);

  const open = (pageId: string) =>
    navigate({ to: "/w/$workspaceId/p/$pageId", params: { workspaceId, pageId } });

  const newPage = async (body: { isPrivate?: boolean; parentId?: string } = { isPrivate: guest }) => {
    haptic.tap();
    try {
      const { id } = await create.mutateAsync(body);
      if (body.parentId) useTree.getState().expand([body.parentId]);
      await open(id);
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const today = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(
        new Date(),
      ),
    [],
  );

  return (
    <div className="relative h-full bg-sidebar">
      {/* Compact title bar: appears once the large title has scrolled away. */}
      <div
        className={cn(
          "pointer-events-none absolute inset-x-0 top-0 z-20 border-b pt-[env(safe-area-inset-top)] transition-[background-color,border-color,backdrop-filter] duration-200",
          scrolled ? "border-border/70 bg-sidebar/80 backdrop-blur-xl" : "border-transparent",
        )}
      >
        <div
          className={cn(
            "flex h-11 items-center justify-center px-16 text-[16px] font-semibold tracking-tight transition-opacity duration-200",
            pastTitle ? "opacity-100" : "opacity-0",
          )}
          aria-hidden={!pastTitle}
        >
          <span className="truncate">{workspace.name}</span>
        </div>
      </div>

      <div
        ref={scroller}
        className="h-full overflow-y-auto overscroll-y-contain pt-[calc(env(safe-area-inset-top)+0.75rem)] pb-[calc(env(safe-area-inset-bottom)+6.5rem)]"
      >
        <header className="flex items-start gap-3 px-5">
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              setAccountOpen(true);
            }}
            className="min-w-0 flex-1 text-left"
            aria-label={`${workspace.name}. Switch workspace`}
          >
            <span className="block text-[13.5px] text-muted-foreground">{today}</span>
            <span className="mt-0.5 flex items-center gap-1.5">
              <span className="truncate text-[2rem] leading-[1.15] font-semibold tracking-[-0.02em]">
                {workspace.name}
              </span>
              <ChevronDown className="mt-1 size-5 shrink-0 text-muted-foreground" strokeWidth={2.25} />
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              setAccountOpen(true);
            }}
            className="mt-1 rounded-full transition-transform active:scale-95"
            aria-label="Account and settings"
          >
            <UserAvatar user={user} className="size-10 [&_[data-slot=avatar-fallback]]:text-[14px]" />
          </button>
        </header>

        <Recent workspaceId={workspaceId} />

        <FavoritesSection workspaceId={workspaceId} onActions={(page) => setActions({ page, open: true })} />
        <SharedSection workspaceId={workspaceId} onActions={(page) => setActions({ page, open: true })} />
        {!guest && (
          <RootSection
            workspaceId={workspaceId}
            section="workspace"
            label="Workspace"
            onAdd={() => newPage({ isPrivate: false })}
            onActions={(page) => setActions({ page, open: true })}
          />
        )}
        <RootSection
          workspaceId={workspaceId}
          section="private"
          label="Private"
          onAdd={() => newPage({ isPrivate: true })}
          onActions={(page) => setActions({ page, open: true })}
        />

        <div className="mt-8 px-4">
          <ListGroup>
            <TemplatesItem
              workspaceId={workspaceId}
              privateOnly={guest}
              trigger={(show) => (
                <ListRow icon={LayoutTemplate} label="Templates" onClick={show} trailing={<RowChevron />} />
              )}
            />
            <ImportItem
              workspaceId={workspaceId}
              privateOnly={guest}
              trigger={(show) => (
                <ListRow icon={Upload} label="Import" onClick={show} trailing={<RowChevron />} />
              )}
            />
            <ListRow
              icon={Trash2}
              label="Trash"
              onClick={() => setTrashOpen(true)}
              trailing={<RowChevron />}
            />
            {(workspace.role === "owner" || workspace.role === "admin") && (
              <ListRow
                icon={UserPlus}
                label="Invite members"
                onClick={() => openSettings("members")}
                trailing={<RowChevron />}
              />
            )}
          </ListGroup>
        </div>
      </div>

      {/* Search and compose, floating over the end of the list. */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-sidebar from-45% to-transparent px-4 pt-8 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <div className="pointer-events-auto flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              setSearchOpen(true);
            }}
            className="flex h-[52px] min-w-0 flex-1 items-center gap-2.5 rounded-full bg-card px-[18px] text-left text-[16px] text-muted-foreground shadow-[0_0_0_1px_var(--border),0_6px_20px_-6px_oklch(0.3_0.02_70/0.18)] transition-transform active:scale-[0.985]"
          >
            <Search className="size-[19px] shrink-0" strokeWidth={2} />
            <span className="truncate">Search {workspace.name}</span>
          </button>
          <button
            type="button"
            onClick={() => void newPage()}
            disabled={create.isPending}
            aria-label="New page"
            className="grid size-[52px] shrink-0 place-items-center rounded-full bg-primary text-primary-foreground shadow-[0_6px_20px_-6px_color-mix(in_oklab,var(--primary)_70%,transparent)] transition-transform active:scale-[0.94] disabled:opacity-70"
          >
            <SquarePen className="size-[22px]" strokeWidth={1.9} />
          </button>
        </div>
      </div>

      <AccountSheet workspace={workspace} user={user} open={accountOpen} onOpenChange={setAccountOpen} />
      <TrashSheet workspaceId={workspaceId} open={trashOpen} onOpenChange={setTrashOpen} />
      {actions && (
        <RowActions
          workspaceId={workspaceId}
          page={actions.page}
          open={actions.open}
          onOpenChange={(o) => setActions((a) => (a ? { ...a, open: o } : a))}
          onAddInside={() => newPage({ parentId: actions.page.id })}
        />
      )}
    </div>
  );
}

const RowChevron = () => <ChevronRight className="size-[18px] shrink-0 text-muted-foreground/60" />;

function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mt-7 flex h-9 items-center px-5">
      <h2 className="flex-1 text-[13.5px] font-medium text-muted-foreground">{children}</h2>
      {action}
    </div>
  );
}

/** The pages you opened last, as a row of cards you can flick through. */
function Recent({ workspaceId }: { workspaceId: string }) {
  const all = useRecent((s) => s.items);
  const items = useMemo(
    () => all.filter((i) => i.workspaceId === workspaceId).slice(0, 10),
    [all, workspaceId],
  );
  if (items.length < 2) return null;
  return (
    <section aria-label="Recent pages">
      <SectionTitle>Recent</SectionTitle>
      <div className="flex snap-x snap-mandatory scroll-px-5 gap-2.5 overflow-x-auto px-5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {items.map((p) => (
          <Link
            key={p.id}
            to="/w/$workspaceId/p/$pageId"
            params={{ workspaceId, pageId: p.id }}
            className="flex h-[108px] w-[136px] shrink-0 snap-start flex-col justify-between rounded-2xl bg-card p-3.5 shadow-[0_0_0_1px_var(--border)] transition-transform active:scale-[0.97]"
          >
            <PageIcon page={p} className="size-7 justify-items-start text-[24px] [&_svg]:size-6" />
            <span className="line-clamp-2 text-[14.5px] leading-snug font-medium">
              {p.title || "Untitled"}
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

type RowsProps = { workspaceId: string; onActions: (page: TreeItem) => void };

function FavoritesSection({ workspaceId, onActions }: RowsProps) {
  const { data } = useQuery(favoritesQuery(workspaceId));
  if (!data?.length) return null;
  return (
    <section>
      <SectionTitle>Favorites</SectionTitle>
      <div className="px-4">
        <ListGroup>
          {data.map((p) => (
            <TreeRow
              key={p.id}
              page={p}
              depth={0}
              keyPrefix="fav"
              workspaceId={workspaceId}
              onActions={onActions}
            />
          ))}
        </ListGroup>
      </div>
    </section>
  );
}

function SharedSection({ workspaceId, onActions }: RowsProps) {
  const { data } = useQuery({
    queryKey: [...pageKeys.all(workspaceId), "shared"],
    queryFn: () =>
      unwrap(api.GET("/api/workspaces/{workspaceId}/shared", { params: { path: { workspaceId } } })),
  });
  if (!data?.length) return null;
  return (
    <section>
      <SectionTitle>Shared with me</SectionTitle>
      <div className="px-4">
        <ListGroup>
          {data.map((p) => (
            <TreeRow
              key={p.id}
              page={p}
              depth={0}
              keyPrefix="shared"
              workspaceId={workspaceId}
              onActions={onActions}
            />
          ))}
        </ListGroup>
      </div>
    </section>
  );
}

function RootSection({
  workspaceId,
  section,
  label,
  onAdd,
  onActions,
}: RowsProps & { section: Section; label: string; onAdd: () => void }) {
  const { data, isPending } = useQuery(childrenQuery(workspaceId, null, section));
  return (
    <section>
      <SectionTitle
        action={
          <button
            type="button"
            onClick={onAdd}
            aria-label={`New ${label.toLowerCase()} page`}
            className="-mr-2 grid size-9 place-items-center rounded-full text-muted-foreground transition-colors active:bg-foreground/[0.07]"
          >
            <Plus className="size-5" strokeWidth={2} />
          </button>
        }
      >
        {label}
      </SectionTitle>
      <div className="px-4">
        <ListGroup>
          {isPending && (
            <div className="space-y-3 p-4" role="status" aria-label="Loading pages">
              <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
              <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
            </div>
          )}
          {data?.map((p) => (
            <TreeRow key={p.id} page={p} depth={0} workspaceId={workspaceId} onActions={onActions} />
          ))}
          {data?.length === 0 && (
            <button
              type="button"
              onClick={onAdd}
              className="flex min-h-[52px] w-full items-center gap-3 px-4 text-left text-[16px] text-muted-foreground active:bg-foreground/[0.06]"
            >
              <FilePlus2 className="size-5" strokeWidth={1.75} /> Add a page
            </button>
          )}
        </ListGroup>
      </div>
    </section>
  );
}

/** One page in the tree. Tap opens it, the arrow shows what's inside, press and hold for actions. */
function TreeRow({
  page,
  depth,
  keyPrefix = "",
  workspaceId,
  onActions,
}: RowsProps & { page: TreeItem; depth: number; keyPrefix?: string }) {
  const treeKey = `${keyPrefix}${page.id}`;
  const expanded = useTree((s) => Boolean(s.expanded[treeKey]));
  const toggle = useTree((s) => s.toggle);
  // Database children are rows, which live inside the database view instead of the tree.
  const canExpand = page.type !== "database" && page.hasChildren;
  const children = useQuery({ ...childrenQuery(workspaceId, page.id), enabled: expanded && canExpand });
  const press = useLongPress(() => onActions(page));

  return (
    <div>
      <div className="flex min-h-[52px] items-stretch" style={{ paddingLeft: depth * 26 }}>
        <Link
          to="/w/$workspaceId/p/$pageId"
          params={{ workspaceId, pageId: page.id }}
          draggable={false}
          {...press.handlers}
          onClick={(e) => {
            if (press.consumed()) e.preventDefault();
          }}
          className={cn(
            "flex min-w-0 flex-1 items-center gap-3 pl-4 text-[16px] transition-colors select-none active:bg-foreground/[0.06]",
            !canExpand && "pr-4",
          )}
        >
          <PageIcon page={page} className="size-6 shrink-0 text-[20px] [&_svg]:size-5" />
          <span className="truncate">
            {page.title || <span className="text-muted-foreground">Untitled</span>}
          </span>
        </Link>
        {canExpand && (
          <button
            type="button"
            onClick={() => {
              haptic.tap();
              toggle(treeKey);
            }}
            aria-label={
              expanded
                ? `Hide pages inside ${page.title || "Untitled"}`
                : `Show pages inside ${page.title || "Untitled"}`
            }
            aria-expanded={expanded}
            className="grid w-12 shrink-0 place-items-center text-muted-foreground/60 transition-colors active:bg-foreground/[0.06] active:text-foreground"
          >
            <ChevronRight
              className={cn("size-[18px] transition-transform duration-200", expanded && "rotate-90")}
              strokeWidth={2.25}
            />
          </button>
        )}
      </div>
      {expanded && canExpand && (
        <div className="border-t border-border/70 [&>*+*]:border-t [&>*+*]:border-border/70">
          {children.isPending && (
            <div className="p-4" style={{ paddingLeft: (depth + 1) * 26 + 16 }}>
              <div className="h-4 w-1/2 animate-pulse rounded bg-muted" />
            </div>
          )}
          {children.data?.map((c) => (
            <TreeRow
              key={c.id}
              page={c}
              depth={depth + 1}
              keyPrefix={keyPrefix}
              workspaceId={workspaceId}
              onActions={onActions}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** What you can do with a page from the list: the sheet that opens on press and hold. */
function RowActions({
  workspaceId,
  page,
  open,
  onOpenChange,
  onAddInside,
}: {
  workspaceId: string;
  page: TreeItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAddInside: () => void;
}) {
  const favorites = useQuery(favoritesQuery(workspaceId));
  const isFav = favorites.data?.some((f) => f.id === page.id) ?? false;
  const fav = useFavorite(workspaceId);
  const dup = useDuplicatePage(workspaceId);
  const trash = useTrashPage(workspaceId);
  const [renaming, setRenaming] = useState(false);
  const title = page.title || "Untitled";
  const url = pageUrl(workspaceId, page.id);

  return (
    <>
      <ActionSheet
        open={open}
        onOpenChange={onOpenChange}
        title={title}
        header={
          <div className="flex items-center gap-3 px-1 pb-1">
            <PageIcon
              page={page}
              className="size-9 rounded-xl bg-card text-[20px] shadow-[0_0_0_1px_var(--border)]"
            />
            <span className="min-w-0 flex-1 truncate text-[17px] font-semibold tracking-tight">{title}</span>
          </div>
        }
        quick={[
          {
            icon: isFav ? StarOff : Star,
            label: isFav ? "Unfavorite" : "Favorite",
            onSelect: () => fav.mutate({ pageId: page.id, favorite: !isFav }),
          },
          { icon: Share, label: "Share", onSelect: () => void shareLink(title, url) },
          { icon: Link2, label: "Copy link", onSelect: () => void copyText(url) },
        ]}
        groups={[
          [
            ...(page.type !== "database"
              ? [{ icon: FilePlus2, label: "Add a page inside", onSelect: onAddInside }]
              : []),
            { icon: PenLine, label: "Rename", onSelect: () => setRenaming(true) },
            {
              icon: Copy,
              label: "Duplicate",
              onSelect: () =>
                dup.mutate(page.id, {
                  onSuccess: () => toast.success("Page duplicated"),
                  onError: (e) => toast.error(e.message),
                }),
            },
          ],
          [
            {
              icon: Trash2,
              label: "Move to trash",
              destructive: true,
              onSelect: () =>
                trash.mutate(page.id, {
                  onSuccess: () => {
                    haptic.warning();
                    toast.success("Moved to trash");
                  },
                  onError: (e) => toast.error(e.message),
                }),
            },
          ],
        ]}
      />
      <RenameSheet page={page} open={renaming} onOpenChange={setRenaming} />
    </>
  );
}

function RenameSheet({
  page,
  open,
  onOpenChange,
}: {
  page: TreeItem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const update = useUpdatePage(page.id);
  const [title, setTitle] = useState(page.title);
  useEffect(() => {
    if (open) setTitle(page.title);
  }, [open, page.title]);

  const save = (e: FormEvent) => {
    e.preventDefault();
    if (title !== page.title) update.mutate({ title });
    onOpenChange(false);
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <form onSubmit={save} className="px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
          <DrawerTitle className="px-1">Rename</DrawerTitle>
          <DrawerDescription className="sr-only">Give this page a new name</DrawerDescription>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Untitled"
            aria-label="Page name"
            enterKeyHint="done"
            // biome-ignore lint/a11y/noAutofocus: the sheet exists only to type the name.
            autoFocus
            className="mt-3 h-[52px] w-full rounded-2xl bg-card px-4 text-[17px] shadow-[0_0_0_1px_var(--border)] outline-none placeholder:text-muted-foreground/60 focus:shadow-[0_0_0_2px_var(--ring)]"
          />
          <button
            type="submit"
            className="mt-3 h-[52px] w-full rounded-2xl bg-primary text-[16px] font-semibold text-primary-foreground transition-transform active:scale-[0.98]"
          >
            Save
          </button>
        </form>
      </DrawerContent>
    </Drawer>
  );
}
