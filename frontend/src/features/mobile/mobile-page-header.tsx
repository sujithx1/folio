import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCanGoBack, useNavigate, useRouter } from "@tanstack/react-router";
import {
  ChevronLeft,
  Copy,
  Ellipsis,
  FileCode2,
  FileText,
  History,
  LayoutTemplate,
  Link2,
  Lock,
  Share,
  Sheet,
  Star,
  Trash2,
  UserPlus,
} from "lucide-react";
import { lazy, type ReactNode, Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api, unwrap } from "@/api/client";
import { Switch } from "@/components/ui/switch";
import { exportCsv, exportHtml, exportMarkdown } from "@/features/pages/export";
import { PageIcon } from "@/features/pages/page-tree";
import {
  type Page,
  useDuplicatePage,
  useFavorite,
  useTrashPage,
  useUpdatePage,
} from "@/features/pages/queries";
import { ShareSheet } from "@/features/sharing/share-popover";
import { copyText, haptic, isNative, pageUrl, shareLink } from "@/lib/platform";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useActiveEditor } from "@/stores/editor";
import { ActionSheet, type SheetAction } from "./action-sheet";

const HistoryDialog = lazy(() =>
  import("@/features/pages/history-dialog").then((m) => ({ default: m.HistoryDialog })),
);

/**
 * The bar at the top of a page on a phone: back, where you are, and the page's actions.
 * The page's own title takes over the middle once the big title has scrolled out of view.
 */
export function MobilePageHeader({ page, actions }: { page: Page; actions?: ReactNode }) {
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const [menuOpen, setMenuOpen] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const [pastTitle, setPastTitle] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const parent = page.breadcrumbs.at(-2);

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new page has a new title element.
  useEffect(() => {
    const root = ref.current?.closest("main");
    if (!root) return;
    const onScroll = () => setScrolled(root.scrollTop > 4);
    onScroll();
    root.addEventListener("scroll", onScroll, { passive: true });

    const title = root.querySelector('[aria-label="Page title"]');
    const io = new IntersectionObserver(
      ([entry]) => entry && setPastTitle(!entry.isIntersecting && entry.boundingClientRect.top < 120),
      { root, rootMargin: "-64px 0px 0px 0px" },
    );
    if (title) io.observe(title);
    return () => {
      root.removeEventListener("scroll", onScroll);
      io.disconnect();
    };
  }, [page.id]);

  const home = () =>
    navigate({ to: "/w/$workspaceId", params: { workspaceId: page.workspaceId }, replace: true });
  const back = () => {
    haptic.tap();
    if (canGoBack) router.history.back();
    else void home();
  };

  return (
    <header
      ref={ref}
      className={cn(
        "sticky top-0 z-10 border-b bg-background/85 pt-[env(safe-area-inset-top)] backdrop-blur-xl transition-colors duration-200",
        scrolled ? "border-border/70" : "border-transparent",
      )}
    >
      <div className="flex h-11 items-center gap-0.5 pr-1.5 pl-1">
        <button
          type="button"
          onClick={back}
          aria-label="Back"
          className="grid size-10 shrink-0 place-items-center rounded-full text-foreground/80 transition-colors active:bg-foreground/[0.07]"
        >
          <ChevronLeft className="size-[26px]" strokeWidth={2} />
        </button>

        <div className="relative h-full min-w-0 flex-1">
          {/* Where this page lives, until its own title scrolls away. */}
          <div
            className={cn(
              "absolute inset-0 flex items-center transition-[opacity,transform] duration-200",
              pastTitle && "pointer-events-none -translate-y-1 opacity-0",
            )}
          >
            {parent && (
              <button
                type="button"
                onClick={() =>
                  navigate({
                    to: "/w/$workspaceId/p/$pageId",
                    params: { workspaceId: page.workspaceId, pageId: parent.id },
                  })
                }
                className="flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-full px-2 text-[15px] text-muted-foreground active:bg-foreground/[0.07]"
              >
                <PageIcon page={parent} className="size-[18px] shrink-0 text-[15px] [&_svg]:size-4" />
                <span className="truncate">{parent.title || "Untitled"}</span>
              </button>
            )}
            {page.isLocked && (
              <Lock className="ml-1 size-3.5 shrink-0 text-muted-foreground" aria-label="Locked" />
            )}
          </div>
          <div
            aria-hidden={!pastTitle}
            className={cn(
              "absolute inset-0 flex items-center gap-1.5 px-1 text-[16px] font-semibold tracking-tight transition-[opacity,transform] duration-200",
              !pastTitle && "pointer-events-none translate-y-1 opacity-0",
            )}
          >
            <PageIcon page={page} className="size-[18px] shrink-0 text-[15px] [&_svg]:size-4" />
            <span className="truncate">{page.title || "Untitled"}</span>
          </div>
        </div>

        {actions}
        <button
          type="button"
          onClick={() => {
            haptic.tap();
            setMenuOpen(true);
          }}
          aria-label="Page options"
          className="grid size-10 shrink-0 place-items-center rounded-full text-foreground/80 transition-colors active:bg-foreground/[0.07]"
        >
          <Ellipsis className="size-[22px]" strokeWidth={2} />
        </button>
      </div>
      <PageSheet page={page} open={menuOpen} onOpenChange={setMenuOpen} onGone={home} />
    </header>
  );
}

/** Everything in the desktop page menu, as a sheet with finger-sized rows. */
function PageSheet({
  page,
  open,
  onOpenChange,
  onGone,
}: {
  page: Page;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The page left the screen (trashed): go somewhere that still exists. */
  onGone: () => void;
}) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const update = useUpdatePage(page.id);
  const fav = useFavorite(page.workspaceId);
  const dup = useDuplicatePage(page.workspaceId);
  const trash = useTrashPage(page.workspaceId);
  const editor = useActiveEditor((s) => s.byPage[page.id]);
  const [shareOpen, setShareOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Mounted on first open (it pulls in the editor), then kept so closing still animates.
  const [historyUsed, setHistoryUsed] = useState(false);
  if (historyOpen && !historyUsed) setHistoryUsed(true);

  const full = page.access === "full";
  const title = page.title || "Untitled";
  const url = pageUrl(page.workspaceId, page.id);
  const onError = (e: Error) => toast.error(e.message);

  const template = useMutation({
    mutationFn: (isTemplate: boolean) =>
      unwrap(
        api.PUT("/api/pages/{pageId}/template", {
          params: { path: { pageId: page.id } },
          body: { isTemplate },
        }),
      ),
    onSuccess: (_d, isTemplate) => {
      qc.invalidateQueries({ queryKey: ["page", page.id] });
      qc.invalidateQueries({ queryKey: ["templates", page.workspaceId] });
      toast.success(isTemplate ? "Saved as a template" : "No longer a template");
    },
    onError,
  });

  const quick: SheetAction[] = [
    {
      icon: Star,
      label: page.isFavorite ? "Favorited" : "Favorite",
      trailing: (
        <Star
          className={cn(
            "size-[22px]",
            page.isFavorite ? "fill-amber-400 text-amber-400" : "text-foreground/70",
          )}
          strokeWidth={1.75}
        />
      ),
      keepOpen: true,
      onSelect: () => fav.mutate({ pageId: page.id, favorite: !page.isFavorite }),
    },
    ...(page.type !== "row" ? [{ icon: UserPlus, label: "Share", onSelect: () => setShareOpen(true) }] : []),
    { icon: Link2, label: "Copy link", onSelect: () => void copyText(url) },
    { icon: Share, label: "Send", onSelect: () => void shareLink(title, url) },
  ];

  const pageActions: SheetAction[] = [
    {
      icon: Copy,
      label: "Duplicate",
      onSelect: () =>
        dup.mutate(page.id, {
          onSuccess: ({ id }) =>
            navigate({
              to: "/w/$workspaceId/p/$pageId",
              params: { workspaceId: page.workspaceId, pageId: id },
            }),
          onError,
        }),
    },
  ];
  if (page.type !== "database")
    pageActions.push({ icon: History, label: "Version history", onSelect: () => setHistoryOpen(true) });
  if (full && page.type !== "row")
    pageActions.push({
      icon: LayoutTemplate,
      label: page.isTemplate ? "Stop using as template" : "Save as template",
      onSelect: () => template.mutate(!page.isTemplate),
    });

  // Exports are file downloads, which the app's web view has nowhere to put. Browsers do.
  const exports: SheetAction[] = isNative
    ? []
    : page.type === "database"
      ? [{ icon: Sheet, label: "Export as CSV", onSelect: () => void exportCsv(page.id).catch(onError) }]
      : [
          {
            icon: FileText,
            label: "Export as Markdown",
            disabled: !editor,
            onSelect: () => editor && exportMarkdown(editor, page.title),
          },
          {
            icon: FileCode2,
            label: "Export as HTML",
            disabled: !editor,
            onSelect: () => editor && exportHtml(editor, page.title),
          },
        ];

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
              className="size-10 rounded-xl bg-card text-[21px] shadow-[0_0_0_1px_var(--border)]"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[17px] font-semibold tracking-tight">{title}</p>
              <p className="truncate text-[13px] text-muted-foreground">
                Edited {timeAgo(page.updatedAt)}
                {page.updatedBy && ` by ${page.updatedBy.name}`}
              </p>
            </div>
          </div>
        }
        quick={quick}
        groups={[
          full
            ? [
                {
                  icon: Lock,
                  label: "Lock page",
                  keepOpen: true,
                  trailing: <Switch checked={page.isLocked} tabIndex={-1} className="pointer-events-none" />,
                  onSelect: () => update.mutate({ isLocked: !page.isLocked }),
                },
              ]
            : [],
          pageActions,
          exports,
          full && !page.inTrash
            ? [
                {
                  icon: Trash2,
                  label: "Move to trash",
                  destructive: true,
                  onSelect: () =>
                    trash.mutate(page.id, {
                      onSuccess: () => {
                        haptic.warning();
                        toast.success("Moved to trash");
                        onGone();
                      },
                      onError,
                    }),
                },
              ]
            : [],
        ]}
        footer={
          <p className="px-2 pt-4 text-center text-[12.5px] text-muted-foreground">
            Created by {page.createdBy.name}
          </p>
        }
      />
      {page.type !== "row" && <ShareSheet page={page} open={shareOpen} onOpenChange={setShareOpen} />}
      {historyUsed && (
        <Suspense fallback={null}>
          <HistoryDialog page={page} open={historyOpen} onOpenChange={setHistoryOpen} />
        </Suspense>
      )}
    </>
  );
}
