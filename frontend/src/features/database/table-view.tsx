import { useVirtualizer } from "@tanstack/react-virtual";
import { Plus, Trash2 } from "lucide-react";
import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { type CellContext, EditableCell, OpenButton } from "./cells";
import { AddPropertyButton, PropertyMenu, PropIcon } from "./property-menu";
import { type Database, type Property, type Row, useDeleteRows, useUpdateView, type View } from "./queries";

export type ViewProps = {
  db: Database;
  view: View;
  rows: Row[];
  ctx: CellContext;
  onOpen: (rowId: string) => void;
  onNew: (properties?: Record<string, unknown>) => void;
};

export function visibleProps(db: Database, view: View): Property[] {
  const hidden = new Set((view.config.hidden as string[] | undefined) ?? []);
  return db.properties.filter((p) => p.type === "title" || !hidden.has(p.id));
}

const ROW_H = 34;

/** Finds the element that scrolls the page, so long tables render only the rows on screen. */
function useScrollParent(ref: React.RefObject<HTMLElement | null>) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    let node = ref.current?.parentElement ?? null;
    while (node && !/(auto|scroll)/.test(getComputedStyle(node).overflowY)) node = node.parentElement;
    setEl(node ?? document.documentElement);
  }, [ref]);
  return el;
}

// A virtualized grid: rows are absolutely positioned divs, so ARIA table roles stand in for <table> elements.
export function TableView({ db, view, rows, ctx, onOpen, onNew }: ViewProps) {
  const props = visibleProps(db, view);
  const widths = (view.config.widths as Record<string, number> | undefined) ?? {};
  const widthOf = (p: Property) =>
    widths[p.id] ?? (p.type === "title" ? 280 : p.type === "checkbox" ? 90 : 190);
  const updateView = useUpdateView(db.id);
  const del = useDeleteRows(db.id);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [liveWidths, setLiveWidths] = useState<Record<string, number>>({});

  const bodyRef = useRef<HTMLDivElement>(null);
  const scrollEl = useScrollParent(bodyRef);
  const [margin, setMargin] = useState(0);
  // Re-measure where the table starts when rows are added or removed above it.
  // biome-ignore lint/correctness/useExhaustiveDependencies: rows.length is the trigger, not a value used.
  useLayoutEffect(() => {
    if (!bodyRef.current || !scrollEl) return;
    const top =
      bodyRef.current.getBoundingClientRect().top - scrollEl.getBoundingClientRect().top + scrollEl.scrollTop;
    setMargin(top);
  }, [scrollEl, rows.length]);

  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollEl,
    estimateSize: () => ROW_H,
    overscan: 12,
    scrollMargin: margin,
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: widths come from the view config captured at drag start.
  const startResize = useCallback(
    (p: Property, e: React.PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const startX = e.clientX;
      const start = widthOf(p);
      const move = (ev: PointerEvent) =>
        setLiveWidths((w) => ({ ...w, [p.id]: Math.max(80, start + ev.clientX - startX) }));
      const up = (ev: PointerEvent) => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        const w = Math.max(80, start + ev.clientX - startX);
        updateView.mutate({ viewId: view.id, config: { widths: { ...widths, [p.id]: w } } });
        setLiveWidths({});
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
    },
    [view.id, widths],
  );

  const w = (p: Property) => liveWidths[p.id] ?? widthOf(p);
  const total = props.reduce((s, p) => s + w(p), 0) + 32 + 40;
  const allSelected = rows.length > 0 && selected.size === rows.length;

  return (
    <div className="relative">
      {selected.size > 0 && (
        <div className="absolute -top-9 left-0 z-20 flex items-center gap-2 rounded-md border bg-background px-2 py-1 text-sm shadow-sm">
          <span className="text-sky-600 dark:text-sky-400">{selected.size} selected</span>
          {ctx.editable && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 text-destructive"
              onClick={() => {
                del.mutate([...selected]);
                setSelected(new Set());
              }}
            >
              <Trash2 className="size-3.5" /> Delete
            </Button>
          )}
          <Button variant="ghost" size="sm" className="h-6" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      )}
      <div className="overflow-x-auto">
        <div
          style={{ width: total, minWidth: "100%" }}
          role="table"
          aria-label={db.title || "Database"}
          aria-rowcount={rows.length}
        >
          <div className="flex h-8 border-y text-sm text-muted-foreground" role="row">
            <div className="flex w-8 shrink-0 items-center justify-center">
              <Checkbox
                checked={allSelected}
                onCheckedChange={(c) => setSelected(c ? new Set(rows.map((r) => r.id)) : new Set())}
                aria-label="Select all rows"
                className={cn(!allSelected && "opacity-0 hover:opacity-100 pointer-coarse:opacity-100")}
              />
            </div>
            {props.map((p) => (
              <div
                key={p.id}
                role="columnheader"
                style={{ width: w(p) }}
                className="relative flex shrink-0 border-r last:border-r-0"
              >
                <PropertyMenu db={db} view={view} prop={p} editable={ctx.editable}>
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center gap-1.5 px-2 hover:bg-accent"
                  >
                    <PropIcon type={p.type} />
                    <span className="truncate">{p.name}</span>
                  </button>
                </PropertyMenu>
                <span
                  onPointerDown={(e) => startResize(p, e)}
                  className="absolute inset-y-0 -right-1 z-10 w-2 cursor-col-resize hover:bg-ring/40"
                />
              </div>
            ))}
            {ctx.editable && <AddPropertyButton db={db} afterId={props.at(-1)?.id} />}
          </div>

          <div ref={bodyRef} style={{ height: virtual.getTotalSize(), position: "relative" }}>
            {virtual.getVirtualItems().map((item) => {
              const row = rows[item.index]!;
              const isSel = selected.has(row.id);
              return (
                <div
                  key={row.id}
                  role="row"
                  className={cn(
                    "group/row absolute inset-x-0 flex border-b text-sm",
                    isSel && "bg-sky-500/5",
                  )}
                  style={{
                    height: ROW_H,
                    transform: `translateY(${item.start - virtual.options.scrollMargin}px)`,
                  }}
                >
                  <div className="flex w-8 shrink-0 items-center justify-center">
                    <Checkbox
                      checked={isSel}
                      onCheckedChange={(c) =>
                        setSelected((s) => {
                          const n = new Set(s);
                          if (c) n.add(row.id);
                          else n.delete(row.id);
                          return n;
                        })
                      }
                      aria-label="Select row"
                      className={cn(
                        !isSel && "opacity-0 group-hover/row:opacity-100 pointer-coarse:opacity-100",
                      )}
                    />
                  </div>
                  {props.map((p) => (
                    <div
                      key={p.id}
                      role="cell"
                      style={{ width: w(p) }}
                      className="relative flex shrink-0 items-center overflow-hidden border-r last:border-r-0"
                    >
                      <EditableCell prop={p} row={row} ctx={ctx} className="h-full" />
                      {p.type === "title" && (
                        <span className="absolute right-1.5">
                          <OpenButton onClick={() => onOpen(row.id)} />
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
          {ctx.editable && (
            <button
              type="button"
              onClick={() => onNew()}
              className="flex h-8 w-full items-center gap-2 border-b px-3 text-sm text-muted-foreground hover:bg-accent"
            >
              <Plus className="size-4" /> New
            </button>
          )}
        </div>
      </div>
      <p className="px-3 py-1.5 text-xs text-muted-foreground">
        {rows.length} {rows.length === 1 ? "row" : "rows"}
      </p>
    </div>
  );
}
