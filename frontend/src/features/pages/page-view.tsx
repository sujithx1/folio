import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  Copy,
  Download,
  Eye,
  FileCode2,
  FileText,
  History,
  ImageIcon,
  LayoutTemplate,
  Link2,
  Lock,
  LockKeyhole,
  LockOpen,
  MessageSquare,
  MoreVertical,
  Printer,
  RotateCcw,
  Sheet,
  Smile,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { Fragment, lazy, type ReactNode, Suspense, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api, unwrap } from "@/api/client";
import { CoverPicker, coverStyle, randomCover } from "@/components/pickers/cover-picker";
import { EmojiPicker } from "@/components/pickers/emoji-picker";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { MobilePageHeader } from "@/features/mobile/mobile-page-header";
import { SharePopover } from "@/features/sharing/share-popover";
import { copyText, pageUrl, useIsPhone } from "@/lib/platform";
import { timeAgo } from "@/lib/time";
import { cn } from "@/lib/utils";
import { useActiveEditor } from "@/stores/editor";
import { useUi } from "@/stores/ui";
import { exportCsv, exportHtml, exportMarkdown, printPage } from "./export";
import { PageIcon } from "./page-tree";
import {
  type Page,
  useDeleteForever,
  useDuplicatePage,
  useFavorite,
  useRestorePage,
  useTrashPage,
  useUpdatePage,
} from "./queries";

export const canEdit = (page: Page) =>
  !page.inTrash && !page.isLocked && (page.access === "edit" || page.access === "full");

const HistoryDialog = lazy(() => import("./history-dialog").then((m) => ({ default: m.HistoryDialog })));

/** The bar above a page: breadcrumbs and actions on a desktop, back and a menu on a phone. */
export function PageHeaderBar({ page, actions }: { page: Page; actions?: ReactNode }) {
  const phone = useIsPhone();
  return phone ? (
    <MobilePageHeader page={page} actions={actions} />
  ) : (
    <DesktopPageHeader page={page} actions={actions} />
  );
}

function DesktopPageHeader({ page, actions }: { page: Page; actions?: ReactNode }) {
  const navigate = useNavigate();
  const sidebarOpen = useUi((s) => s.sidebarOpen);
  const fav = useFavorite(page.workspaceId);
  const crumbs =
    page.breadcrumbs.length > 4
      ? [page.breadcrumbs[0]!, null, ...page.breadcrumbs.slice(-2)]
      : page.breadcrumbs;

  return (
    <header
      className={cn(
        "sticky top-0 z-10 flex h-12 items-center gap-1 bg-background/90 px-4 backdrop-blur",
        !sidebarOpen && "pl-12",
      )}
    >
      <nav
        className="flex min-w-0 flex-1 items-center text-[14px] text-muted-foreground"
        aria-label="Breadcrumbs"
      >
        {crumbs.map((c, i) => (
          <Fragment key={c?.id ?? "gap"}>
            {i > 0 && <span className="px-1 text-muted-foreground/45">/</span>}
            {c ? (
              <button
                type="button"
                onClick={() =>
                  navigate({
                    to: "/w/$workspaceId/p/$pageId",
                    params: { workspaceId: page.workspaceId, pageId: c.id },
                  })
                }
                className={cn(
                  "flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-1 transition-colors hover:bg-accent hover:text-foreground",
                  i === crumbs.length - 1 && "text-foreground/80",
                )}
              >
                <PageIcon page={c} className="size-4 text-sm" />
                <span className="max-w-40 truncate">{c.title || "Untitled"}</span>
              </button>
            ) : (
              <span className="px-1 text-muted-foreground">…</span>
            )}
          </Fragment>
        ))}
        {page.isLocked && (
          <Lock className="ml-2 size-3.5 shrink-0 text-muted-foreground" aria-label="Locked" />
        )}
      </nav>
      <span className="mr-1 hidden text-xs text-muted-foreground lg:inline">
        Edited {timeAgo(page.updatedAt)}
      </span>
      {actions}
      {page.type !== "row" && <SharePopover page={page} />}
      <Button
        variant="ghost"
        size="icon"
        className="size-8 text-foreground/75"
        onClick={() => fav.mutate({ pageId: page.id, favorite: !page.isFavorite })}
        aria-label={page.isFavorite ? "Remove from favorites" : "Add to favorites"}
      >
        <Star
          className={cn("size-[18px]", page.isFavorite && "fill-amber-400 text-amber-400")}
          strokeWidth={1.75}
        />
      </Button>
      <PageMenu page={page} />
    </header>
  );
}

function PageMenu({ page }: { page: Page }) {
  const update = useUpdatePage(page.id);
  const dup = useDuplicatePage(page.workspaceId);
  const trash = useTrashPage(page.workspaceId);
  const navigate = useNavigate();
  const full = page.access === "full";
  const editable = page.access === "edit" || page.access === "full";
  const editor = useActiveEditor((s) => s.byPage[page.id]);
  const [historyOpen, setHistoryOpen] = useState(false);
  // Mounted on first open (it pulls in the editor), then kept so closing still animates.
  const [historyUsed, setHistoryUsed] = useState(false);
  if (historyOpen && !historyUsed) setHistoryUsed(true);
  const qc = useQueryClient();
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
      toast.success(
        isTemplate ? "Saved as a template. Find it under New page → From template." : "No longer a template",
      );
    },
    onError: (e) => toast.error(e.message),
  });

  return (
    <>
      {historyUsed && (
        <Suspense fallback={null}>
          <HistoryDialog page={page} open={historyOpen} onOpenChange={setHistoryOpen} />
        </Suspense>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="size-8 text-foreground/75" aria-label="Page options">
            <MoreVertical className="size-[18px]" strokeWidth={1.75} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Page</DropdownMenuLabel>
          {editable && (
            <DropdownMenuItem
              onSelect={(e) => e.preventDefault()}
              onClick={() => update.mutate({ fullWidth: !page.fullWidth })}
            >
              <ArrowLeftRight className="size-4" /> Full width
              <Switch checked={page.fullWidth} className="ml-auto" />
            </DropdownMenuItem>
          )}
          {full && (
            <DropdownMenuItem
              onSelect={(e) => e.preventDefault()}
              onClick={() => update.mutate({ isLocked: !page.isLocked })}
            >
              {page.isLocked ? <LockOpen className="size-4" /> : <Lock className="size-4" />} Lock page
              <Switch checked={page.isLocked} className="ml-auto" />
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void copyText(pageUrl(page.workspaceId, page.id))}>
            <Link2 className="size-4" /> Copy link
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={() =>
              dup.mutate(page.id, {
                onSuccess: ({ id }) =>
                  navigate({
                    to: "/w/$workspaceId/p/$pageId",
                    params: { workspaceId: page.workspaceId, pageId: id },
                  }),
              })
            }
          >
            <Copy className="size-4" /> Duplicate
          </DropdownMenuItem>
          {page.type !== "database" && (
            <DropdownMenuItem onSelect={() => setHistoryOpen(true)}>
              <History className="size-4" /> Version history
            </DropdownMenuItem>
          )}
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <Download className="size-4" /> Export
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {page.type === "database" ? (
                <DropdownMenuItem
                  onSelect={() => void exportCsv(page.id).catch((e) => toast.error(e.message))}
                >
                  <Sheet className="size-4" /> CSV
                </DropdownMenuItem>
              ) : (
                <>
                  <DropdownMenuItem
                    disabled={!editor}
                    onSelect={() => editor && exportMarkdown(editor, page.title)}
                  >
                    <FileText className="size-4" /> Markdown
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={!editor}
                    onSelect={() => editor && exportHtml(editor, page.title)}
                  >
                    <FileCode2 className="size-4" /> HTML
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => setTimeout(printPage, 100)}>
                    <Printer className="size-4" /> PDF (print)
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
          {full && page.type !== "row" && (
            <DropdownMenuItem onSelect={() => template.mutate(!page.isTemplate)}>
              <LayoutTemplate className="size-4" />{" "}
              {page.isTemplate ? "Stop using as template" : "Save as template"}
            </DropdownMenuItem>
          )}
          {full && !page.inTrash && (
            <DropdownMenuItem
              variant="destructive"
              onSelect={() => trash.mutate(page.id, { onSuccess: () => toast.success("Moved to trash") })}
            >
              <Trash2 className="size-4" /> Move to trash
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            Created by {page.createdBy.name}
            {page.updatedBy && (
              <>
                <br />
                Last edited by {page.updatedBy.name}, {timeAgo(page.updatedAt)}
              </>
            )}
          </p>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}

export function TrashBanner({ page }: { page: Page }) {
  const restore = useRestorePage(page.workspaceId);
  const del = useDeleteForever(page.workspaceId);
  const navigate = useNavigate();
  if (!page.inTrash) return null;
  const isSelf = Boolean(page.deletedAt);
  return (
    <div className="flex flex-wrap items-center justify-center gap-3 bg-destructive px-4 py-2 text-sm text-white">
      <span>{isSelf ? "This page is in the trash." : "A page above this one is in the trash."}</span>
      {isSelf && page.access === "full" && (
        <>
          <Button
            size="sm"
            variant="outline"
            className="h-7 border-white/60 bg-transparent text-white hover:bg-white/10"
            onClick={() => restore.mutate(page.id)}
          >
            <RotateCcw className="size-3.5" /> Restore page
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="h-7 border-white/60 bg-transparent text-white hover:bg-white/10"
            onClick={() => {
              if (confirm("Delete this page and everything inside it forever? This can't be undone.")) {
                del.mutate(page.id, {
                  onSuccess: () =>
                    navigate({ to: "/w/$workspaceId", params: { workspaceId: page.workspaceId } }),
                });
              }
            }}
          >
            Delete forever
          </Button>
        </>
      )}
    </div>
  );
}

const BADGE_TONES = {
  green: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  amber: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  sky: "bg-sky-500/12 text-sky-700 dark:text-sky-300",
  orange: "bg-orange-500/12 text-orange-700 dark:text-orange-300",
  gray: "bg-muted text-muted-foreground",
} as const;

/** Small status chips above the title: who can see the page and how you can use it. */
function PageBadges({ page }: { page: Page }) {
  if (page.type === "row") return null;
  const badges: { icon: typeof Lock; label: string; tone: keyof typeof BADGE_TONES; hint: string }[] = [
    page.isPrivate
      ? { icon: Lock, label: "Private", tone: "amber", hint: "Only you and people you share it with" }
      : { icon: Users, label: "Workspace", tone: "green", hint: "Everyone in this workspace can find it" },
  ];
  if (page.isLocked)
    badges.push({ icon: LockKeyhole, label: "Locked", tone: "sky", hint: "Editing is turned off" });
  if (page.isTemplate)
    badges.push({ icon: LayoutTemplate, label: "Template", tone: "orange", hint: "Used for new pages" });
  if (page.access === "view")
    badges.push({ icon: Eye, label: "View only", tone: "gray", hint: "You can read it" });
  if (page.access === "comment")
    badges.push({
      icon: MessageSquare,
      label: "Can comment",
      tone: "gray",
      hint: "You can read and comment",
    });

  return (
    <div className="mt-1 flex flex-wrap gap-1.5">
      {badges.map(({ icon: Icon, label, tone, hint }) => (
        <span
          key={label}
          title={hint}
          className={cn(
            "inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium",
            BADGE_TONES[tone],
          )}
        >
          <Icon className="size-3.5" strokeWidth={2} />
          {label}
        </span>
      ))}
    </div>
  );
}

/** Cover, icon and title. `onEnter` moves focus into the page body. */
export function PageTitleBlock({
  page,
  onEnter,
  compact,
}: {
  page: Page;
  onEnter?: () => void;
  compact?: boolean;
}) {
  const update = useUpdatePage(page.id);
  const editable = canEdit(page);
  const style = coverStyle(page.cover);

  return (
    <>
      {style && (
        <div className="folio-cover group/cover relative h-[30vh] max-h-72 min-h-36 w-full" style={style}>
          {editable && (
            <div className="absolute right-4 bottom-3 flex gap-1 opacity-0 transition-opacity group-hover/cover:opacity-100 pointer-coarse:opacity-100">
              <CoverPicker onChange={(cover) => update.mutate({ cover })}>
                <Button size="sm" variant="secondary" className="h-7 bg-background/80 text-xs backdrop-blur">
                  Change cover
                </Button>
              </CoverPicker>
              <Button
                size="sm"
                variant="secondary"
                className="h-7 bg-background/80 text-xs backdrop-blur"
                onClick={() => update.mutate({ cover: null })}
              >
                Remove
              </Button>
            </div>
          )}
        </div>
      )}
      <div
        className={cn(
          "group/title mx-auto w-full px-5 sm:px-24",
          (compact || page.type === "database") && "px-5 sm:px-12",
          compact && "[&_.mt-16]:mt-4",
          page.fullWidth || page.type === "database" ? "max-w-none" : "max-w-[52rem]",
        )}
      >
        {page.icon && (
          <EmojiPicker value={page.icon} onChange={(icon) => editable && update.mutate({ icon })}>
            <button
              type="button"
              disabled={!editable}
              className={cn(
                "relative z-[1] -ml-1 rounded-lg p-1 text-6xl leading-none hover:bg-accent disabled:hover:bg-transparent sm:text-7xl",
                style ? "-mt-10 sm:-mt-12" : "mt-16 max-sm:mt-5",
              )}
            >
              {page.icon}
            </button>
          </EmojiPicker>
        )}
        {editable && (
          <div
            className={cn(
              // No hover on a touch screen, so the buttons are simply there.
              "flex h-8 gap-1 pt-2 opacity-0 transition-opacity group-hover/title:opacity-100 pointer-coarse:-ml-2 pointer-coarse:opacity-100",
              !page.icon && !style && "mt-16 max-sm:mt-3",
            )}
          >
            {!page.icon && (
              <EmojiPicker onChange={(icon) => update.mutate({ icon })} allowRemove={false}>
                <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground">
                  <Smile className="size-3.5" /> Add icon
                </Button>
              </EmojiPicker>
            )}
            {!page.cover && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-muted-foreground"
                onClick={() => update.mutate({ cover: randomCover() })}
              >
                <ImageIcon className="size-3.5" /> Add cover
              </Button>
            )}
          </div>
        )}
        {!editable && !page.icon && <div className={cn(!style && "mt-16 max-sm:mt-3", "h-8")} />}
        <PageBadges page={page} />
        <TitleInput
          page={page}
          editable={editable}
          onEnter={onEnter}
          save={(title) => update.mutate({ title })}
        />
      </div>
    </>
  );
}

function TitleInput({
  page,
  editable,
  save,
  onEnter,
}: {
  page: Page;
  editable: boolean;
  save: (title: string) => void;
  onEnter?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(page.title);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const focused = useRef(false);

  // Take outside changes (rename in sidebar, another person) unless the user is typing here.
  useEffect(() => {
    if (!focused.current) setValue(page.title);
  }, [page.title]);

  // Grow with the text, and re-measure when the width changes (sidebar or comments opening).
  // biome-ignore lint/correctness/useExhaustiveDependencies: value is the trigger to re-measure.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      el.style.height = "0px";
      el.style.height = `${el.scrollHeight}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value]);

  // Leaving the page with a save still waiting: send it now (this box belongs to one page only).
  const pending = useRef<string | null>(null);
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(
    () => () => {
      clearTimeout(timer.current);
      if (pending.current !== null) saveRef.current(pending.current);
    },
    [],
  );

  return (
    <textarea
      ref={ref}
      value={value}
      readOnly={!editable}
      rows={1}
      placeholder="Untitled"
      aria-label="Page title"
      onFocus={() => {
        focused.current = true;
      }}
      onBlur={() => {
        focused.current = false;
        clearTimeout(timer.current);
        pending.current = null;
        if (value !== page.title) save(value);
      }}
      onChange={(e) => {
        const v = e.target.value.replace(/\n/g, "");
        setValue(v);
        clearTimeout(timer.current);
        pending.current = v;
        timer.current = setTimeout(() => {
          pending.current = null;
          save(v);
        }, 400);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          onEnter?.();
        }
      }}
      className="mt-2 mb-2 block w-full resize-none overflow-hidden bg-transparent text-[1.75rem] leading-tight font-semibold tracking-tight outline-none placeholder:text-muted-foreground/45 sm:text-[2rem]"
    />
  );
}
