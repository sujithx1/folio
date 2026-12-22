import {
  DndContext,
  type DragEndEvent,
  type DragMoveEvent,
  DragOverlay,
  type DragStartEvent,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import {
  ChevronRight,
  Copy,
  FileText,
  Link2,
  MoreHorizontal,
  PenLine,
  Plus,
  Star,
  StarOff,
  Table2,
  Trash2,
} from "lucide-react";
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { api, unwrap } from "@/api/client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useTree } from "@/stores/tree";
import {
  childrenQuery,
  favoritesQuery,
  pageKeys,
  type Section,
  type TreeItem,
  useCreatePage,
  useDuplicatePage,
  useFavorite,
  useMovePage,
  useTrashPage,
  useUpdatePage,
} from "./queries";

type DropPos = "before" | "inside" | "after";
type DropTarget = { id: string; pos: DropPos } | null;

const TreeCtx = createContext<{ workspaceId: string; drop: DropTarget; draggingId: string | null }>({
  workspaceId: "",
  drop: null,
  draggingId: null,
});

export function PageIcon({ page, className }: { page: Pick<TreeItem, "icon" | "type">; className?: string }) {
  if (page.icon)
    return (
      <span className={cn("grid size-5 place-items-center text-[15px] leading-none", className)}>
        {page.icon}
      </span>
    );
  const Icon = page.type === "database" ? Table2 : FileText;
  return (
    <span className={cn("grid size-5 place-items-center", className)}>
      <Icon className="size-4 text-muted-foreground" />
    </span>
  );
}

/** Sidebar sections: favorites, workspace pages and private pages, with drag and drop between them. */
export function PageTree({
  workspaceId,
  canEditWorkspace,
}: {
  workspaceId: string;
  canEditWorkspace: boolean;
}) {
  const move = useMovePage(workspaceId);
  const [drop, setDrop] = useState<DropTarget>(null);
  const [dragging, setDragging] = useState<TreeItem | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const onMove = (e: DragMoveEvent) => {
    if (!e.over || e.over.id === e.active.id) return setDrop(null);
    const overId = String(e.over.id);
    if (overId.startsWith("section:")) return setDrop({ id: overId, pos: "inside" });
    const pointerY = (e.activatorEvent as PointerEvent).clientY + e.delta.y;
    const { top, height } = e.over.rect;
    const ratio = (pointerY - top) / height;
    setDrop({ id: overId, pos: ratio < 0.25 ? "before" : ratio > 0.75 ? "after" : "inside" });
  };

  const onEnd = (e: DragEndEvent) => {
    const target = drop;
    setDrop(null);
    setDragging(null);
    if (!target || !e.over) return;
    const pageId = (e.active.data.current?.page as TreeItem | undefined)?.id;
    if (!pageId) return;
    if (target.id.startsWith("section:")) {
      const section = target.id.slice(8) as Section;
      move.mutate(
        { pageId, parentId: null, isPrivate: section === "private" },
        { onError: (err) => toast.error(err.message) },
      );
      return;
    }
    const over = e.over.data.current?.page as TreeItem | undefined;
    if (!over) return;
    const args =
      target.pos === "inside"
        ? { pageId, parentId: over.id }
        : {
            pageId,
            parentId: over.parentId,
            isPrivate: over.isPrivate,
            ...(target.pos === "before" ? { beforeId: over.id } : { afterId: over.id }),
          };
    if (target.pos === "inside") useTree.getState().expand([over.id]);
    move.mutate(args, { onError: (err) => toast.error(err.message) });
  };

  return (
    <TreeCtx.Provider value={{ workspaceId, drop, draggingId: dragging?.id ?? null }}>
      <DndContext
        sensors={sensors}
        onDragStart={(e: DragStartEvent) => setDragging((e.active.data.current?.page as TreeItem) ?? null)}
        onDragMove={onMove}
        onDragEnd={onEnd}
        onDragCancel={() => {
          setDrop(null);
          setDragging(null);
        }}
      >
        <Favorites workspaceId={workspaceId} />
        <SharedWithMe workspaceId={workspaceId} />
        {canEditWorkspace && <RootSection workspaceId={workspaceId} section="workspace" label="Workspace" />}
        <RootSection workspaceId={workspaceId} section="private" label="Private" />
        <DragOverlay dropAnimation={null}>
          {dragging && (
            <div className="flex h-7 items-center gap-1.5 rounded-md bg-sidebar-accent px-2 text-sm shadow-md">
              <PageIcon page={dragging} />
              <span className="truncate">{dragging.title || "Untitled"}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </TreeCtx.Provider>
  );
}

function SectionHeader({
  label,
  children,
  droppableId,
}: {
  label: string;
  children?: ReactNode;
  droppableId?: string;
}) {
  const { drop } = useContext(TreeCtx);
  const { setNodeRef } = useDroppable({ id: droppableId ?? `noop:${label}`, disabled: !droppableId });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "group/section mt-3 flex h-7 items-center rounded-md px-2 text-xs font-medium text-muted-foreground",
        droppableId && drop?.id === droppableId && "bg-primary/10 ring-1 ring-primary/40",
      )}
    >
      <span className="flex-1">{label}</span>
      {children}
    </div>
  );
}

function Favorites({ workspaceId }: { workspaceId: string }) {
  const { data } = useQuery(favoritesQuery(workspaceId));
  if (!data?.length) return null;
  return (
    <div>
      <SectionHeader label="Favorites" />
      {data.map((p) => (
        <TreeRow key={`fav:${p.id}`} page={p} depth={0} draggable={false} keyPrefix="fav" />
      ))}
    </div>
  );
}

function SharedWithMe({ workspaceId }: { workspaceId: string }) {
  const { data } = useQuery({
    queryKey: [...pageKeys.all(workspaceId), "shared"],
    queryFn: () =>
      unwrap(api.GET("/api/workspaces/{workspaceId}/shared", { params: { path: { workspaceId } } })),
  });
  if (!data?.length) return null;
  return (
    <div>
      <SectionHeader label="Shared with me" />
      {data.map((p) => (
        <TreeRow key={`shared:${p.id}`} page={p} depth={0} draggable={false} keyPrefix="shared" />
      ))}
    </div>
  );
}

function RootSection({
  workspaceId,
  section,
  label,
}: {
  workspaceId: string;
  section: Section;
  label: string;
}) {
  const { data, isPending } = useQuery(childrenQuery(workspaceId, null, section));
  const create = useCreatePage(workspaceId);
  const navigate = useNavigate();

  const add = async () => {
    const { id } = await create.mutateAsync({ isPrivate: section === "private" });
    navigate({ to: "/w/$workspaceId/p/$pageId", params: { workspaceId, pageId: id } });
  };

  return (
    <div>
      <SectionHeader label={label} droppableId={`section:${section}`}>
        <button
          type="button"
          onClick={add}
          className="grid size-5 place-items-center rounded opacity-0 hover:bg-sidebar-accent group-hover/section:opacity-100"
          aria-label={`New ${label.toLowerCase()} page`}
        >
          <Plus className="size-3.5" />
        </button>
      </SectionHeader>
      {isPending && <div className="mx-2 h-6 animate-pulse rounded bg-sidebar-accent/60" />}
      {data?.map((p) => (
        <TreeRow key={p.id} page={p} depth={0} />
      ))}
      {data?.length === 0 && (
        <button
          type="button"
          onClick={add}
          className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-sm text-muted-foreground hover:bg-sidebar-accent"
        >
          <Plus className="size-4" /> Add a page
        </button>
      )}
    </div>
  );
}

function TreeRow({
  page,
  depth,
  draggable = true,
  keyPrefix = "",
}: {
  page: TreeItem;
  depth: number;
  draggable?: boolean;
  keyPrefix?: string;
}) {
  const { workspaceId, drop, draggingId } = useContext(TreeCtx);
  const params = useParams({ strict: false }) as { pageId?: string };
  const expanded = useTree((s) => Boolean(s.expanded[`${keyPrefix}${page.id}`]));
  const toggle = useTree((s) => s.toggle);
  const [renaming, setRenaming] = useState(false);
  const navigate = useNavigate();
  const create = useCreatePage(workspaceId);

  // Favorites show the same pages again, so their drag ids get a prefix to stay unique.
  const dndId = keyPrefix ? `${keyPrefix}:${page.id}` : page.id;
  const drag = useDraggable({ id: dndId, data: { page }, disabled: !draggable || renaming });
  const dropZone = useDroppable({
    id: dndId,
    data: { page },
    disabled: !draggable || draggingId === page.id,
  });
  const isTarget = drop?.id === dndId;
  const active = params.pageId === page.id;
  // Database children are rows, which live inside the database view instead of the sidebar.
  const canExpand = page.type !== "database";

  const children = useQuery({
    ...childrenQuery(workspaceId, page.id),
    enabled: expanded && canExpand,
  });

  const addChild = async () => {
    const { id } = await create.mutateAsync({ parentId: page.id });
    useTree.getState().expand([`${keyPrefix}${page.id}`]);
    navigate({ to: "/w/$workspaceId/p/$pageId", params: { workspaceId, pageId: id } });
  };

  return (
    <div>
      <div
        ref={(el) => {
          drag.setNodeRef(el);
          dropZone.setNodeRef(el);
        }}
        {...drag.attributes}
        {...drag.listeners}
        style={{ paddingLeft: depth * 14 + 4 }}
        className={cn(
          "group/row relative flex h-7 items-center gap-1 rounded-md pr-1 text-sm text-sidebar-foreground/85 hover:bg-sidebar-accent",
          active && "bg-sidebar-accent font-medium text-sidebar-foreground",
          drag.isDragging && "opacity-40",
          isTarget && drop?.pos === "inside" && "bg-primary/10 ring-1 ring-primary/40",
        )}
      >
        {isTarget && drop?.pos === "before" && (
          <span className="absolute inset-x-1 -top-px h-0.5 rounded bg-primary" />
        )}
        {isTarget && drop?.pos === "after" && (
          <span className="absolute inset-x-1 -bottom-px h-0.5 rounded bg-primary" />
        )}
        <button
          type="button"
          onClick={() => canExpand && toggle(`${keyPrefix}${page.id}`)}
          className="relative grid size-5 shrink-0 place-items-center rounded hover:bg-foreground/10"
          aria-label={expanded ? "Collapse" : "Expand"}
          tabIndex={-1}
        >
          <PageIcon page={page} className={cn(canExpand && "group-hover/row:invisible")} />
          {canExpand && (
            <ChevronRight
              className={cn(
                "invisible absolute size-3.5 text-muted-foreground transition-transform group-hover/row:visible",
                expanded && "rotate-90",
              )}
            />
          )}
        </button>
        {renaming ? (
          <RenameInput page={page} onDone={() => setRenaming(false)} />
        ) : (
          <Link
            to="/w/$workspaceId/p/$pageId"
            params={{ workspaceId, pageId: page.id }}
            className="min-w-0 flex-1 truncate py-1"
            draggable={false}
          >
            {page.title || <span className="text-muted-foreground">Untitled</span>}
          </Link>
        )}
        <RowMenu page={page} onRename={() => setRenaming(true)} />
        {canExpand && (
          <button
            type="button"
            onClick={addChild}
            className="grid size-5 shrink-0 place-items-center rounded opacity-0 hover:bg-foreground/10 group-hover/row:opacity-100"
            aria-label="Add a page inside"
          >
            <Plus className="size-3.5 text-muted-foreground" />
          </button>
        )}
      </div>
      {expanded && canExpand && (
        <div>
          {children.data?.map((c) => (
            <TreeRow key={c.id} page={c} depth={depth + 1} draggable={draggable} keyPrefix={keyPrefix} />
          ))}
          {children.data?.length === 0 && (
            <p
              style={{ paddingLeft: (depth + 1) * 14 + 30 }}
              className="h-7 py-1 text-sm text-muted-foreground"
            >
              No pages inside
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function RenameInput({ page, onDone }: { page: TreeItem; onDone: () => void }) {
  const update = useUpdatePage(page.id);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.select(), []);
  const commit = () => {
    const title = ref.current?.value ?? "";
    if (title !== page.title) update.mutate({ title });
    onDone();
  };
  return (
    <input
      ref={ref}
      defaultValue={page.title}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") onDone();
        e.stopPropagation();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      className="h-6 min-w-0 flex-1 rounded border bg-background px-1.5 text-sm outline-none focus:ring-2 focus:ring-ring"
    />
  );
}

function RowMenu({ page, onRename }: { page: TreeItem; onRename: () => void }) {
  const { workspaceId } = useContext(TreeCtx);
  const favorites = useQuery(favoritesQuery(workspaceId));
  const isFav = favorites.data?.some((f) => f.id === page.id) ?? false;
  const fav = useFavorite(workspaceId);
  const dup = useDuplicatePage(workspaceId);
  const trash = useTrashPage(workspaceId);
  const navigate = useNavigate();
  const params = useParams({ strict: false }) as { pageId?: string };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="grid size-5 shrink-0 place-items-center rounded opacity-0 outline-none hover:bg-foreground/10 group-hover/row:opacity-100 data-[state=open]:opacity-100"
        aria-label="Page actions"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <MoreHorizontal className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-52">
        <DropdownMenuItem onSelect={() => fav.mutate({ pageId: page.id, favorite: !isFav })}>
          {isFav ? <StarOff className="size-4" /> : <Star className="size-4" />}
          {isFav ? "Remove from favorites" : "Add to favorites"}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            navigator.clipboard.writeText(`${window.location.origin}/w/${workspaceId}/p/${page.id}`);
            toast.success("Link copied");
          }}
        >
          <Link2 className="size-4" /> Copy link
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => dup.mutate(page.id, { onSuccess: () => toast.success("Page duplicated") })}
        >
          <Copy className="size-4" /> Duplicate
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setTimeout(onRename, 0)}>
          <PenLine className="size-4" /> Rename
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onSelect={() =>
            trash.mutate(page.id, {
              onSuccess: () => {
                toast.success("Moved to trash");
                if (params.pageId === page.id) navigate({ to: "/w/$workspaceId", params: { workspaceId } });
              },
              onError: (e) => toast.error(e.message),
            })
          }
        >
          <Trash2 className="size-4" /> Move to trash
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
