import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { UserAvatar } from "@/components/user-avatar";
import { PageIcon } from "@/features/pages/page-tree";
import { membersQuery } from "@/features/workspace/queries";
import { cn } from "@/lib/utils";
import { CellDisplay, OptionBadge } from "./cells";
import { type DateValue, optionsOf, type Row } from "./queries";
import { type ViewProps, visibleProps } from "./table-view";

function isEmpty(v: unknown) {
  return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || v === false;
}

/** A compact card used by boards, galleries and calendars. */
function Card({
  row,
  props,
  ctx,
  onOpen,
  cover,
}: Pick<ViewProps, "ctx" | "onOpen"> & { row: Row; props: ViewProps["db"]["properties"]; cover?: boolean }) {
  const shown = props.filter(
    (p) =>
      p.type !== "title" &&
      (p.type === "rollup" ? !isEmpty(row.properties[p.id]) : !isEmpty(row.properties[p.id])),
  );
  return (
    <button
      type="button"
      onClick={() => onOpen(row.id)}
      className="block w-full overflow-hidden rounded-lg border bg-card text-left shadow-xs transition-shadow hover:shadow-md"
    >
      {cover && (
        <div className="grid h-28 place-items-center bg-muted/60 text-4xl">
          {row.icon ?? <span className="text-base text-muted-foreground/50">No preview</span>}
        </div>
      )}
      <div className="grid gap-1.5 p-2.5">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          {!cover && row.icon && <span>{row.icon}</span>}
          <span className="line-clamp-2">
            {row.title || <span className="text-muted-foreground">Untitled</span>}
          </span>
        </span>
        {shown.map((p) => (
          <div key={p.id} className="min-w-0 text-xs">
            <CellDisplay prop={p} row={row} ctx={ctx} compact />
          </div>
        ))}
      </div>
    </button>
  );
}

function DraggableCard({ id, children, disabled }: { id: string; children: ReactNode; disabled: boolean }) {
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id, disabled });
  return (
    <div ref={setNodeRef} {...listeners} {...attributes} className={cn(isDragging && "opacity-30")}>
      {children}
    </div>
  );
}

// ── Board ──

type Column = { key: string; label: ReactNode; value: unknown };

export function BoardView({ db, view, rows, ctx, onOpen, onNew }: ViewProps) {
  const group = db.properties.find((p) => p.id === view.groupBy);
  const members = useQuery({ ...membersQuery(db.workspaceId), enabled: group?.type === "person" }).data ?? [];
  const props = visibleProps(db, view).filter((p) => p.id !== group?.id);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const [dragging, setDragging] = useState<Row | null>(null);

  const columns: Column[] = useMemo(() => {
    if (!group) return [];
    if (group.type === "checkbox")
      return [
        { key: "false", label: "Unchecked", value: false },
        { key: "true", label: "Checked", value: true },
      ];
    if (group.type === "person") {
      return [
        { key: "", label: `No ${group.name}`, value: [] },
        ...members.map((m) => ({
          key: m.userId,
          label: (
            <span className="flex items-center gap-1.5">
              <UserAvatar user={m} className="size-5" />
              {m.name}
            </span>
          ),
          value: [m.userId],
        })),
      ];
    }
    const opts = optionsOf(group);
    return [
      { key: "", label: `No ${group.name}`, value: group.type === "multi_select" ? [] : null },
      ...opts.map((o) => ({
        key: o.id,
        label: <OptionBadge option={o} />,
        value: group.type === "multi_select" ? [o.id] : o.id,
      })),
    ];
  }, [group, members]);

  if (!group) {
    return (
      <p className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
        Choose a column to group by in Layout. Boards work with select, status, person and checkbox columns.
      </p>
    );
  }

  const keyOf = (r: Row): string[] => {
    const v = r.properties[group.id];
    if (group.type === "checkbox") return [String(v === true)];
    if (Array.isArray(v)) return v.length ? (v as string[]) : [""];
    return [typeof v === "string" ? v : ""];
  };
  const byColumn = new Map<string, Row[]>(columns.map((c) => [c.key, []]));
  for (const r of rows) for (const k of keyOf(r)) (byColumn.get(k) ?? byColumn.get(""))?.push(r);
  const hideEmpty = Boolean(view.config.hideEmptyGroups);

  const onEnd = (e: DragEndEvent) => {
    setDragging(null);
    const row = rows.find((r) => r.id === e.active.id);
    const col = columns.find((c) => c.key === e.over?.id);
    if (!row || !col || keyOf(row).includes(col.key)) return;
    let value = col.value;
    // Moving a multi-select card replaces the column it came from, keeping its other values.
    if (group.type === "multi_select" || group.type === "person") {
      const from = keyOf(row).filter(
        (k) => k && k !== String((e.active.data.current as { from?: string })?.from ?? ""),
      );
      value = [...new Set([...from, ...(col.value as string[])])];
    }
    ctx.onChange(row.id, { properties: { [group.id]: value } });
  };

  return (
    <DndContext
      sensors={sensors}
      onDragStart={(e) => setDragging(rows.find((r) => r.id === e.active.id) ?? null)}
      onDragEnd={onEnd}
      onDragCancel={() => setDragging(null)}
    >
      <div className="flex gap-3 overflow-x-auto pb-4">
        {columns
          .filter((c) => !hideEmpty || (byColumn.get(c.key)?.length ?? 0) > 0)
          .map((c) => (
            <BoardColumn
              key={c.key}
              column={c}
              count={byColumn.get(c.key)?.length ?? 0}
              canAdd={ctx.editable}
              onAdd={() => onNew({ [group.id]: c.value })}
            >
              {byColumn.get(c.key)?.map((r) => (
                <DraggableCard key={`${c.key}:${r.id}`} id={r.id} disabled={!ctx.editable}>
                  <Card row={r} props={props} ctx={ctx} onOpen={onOpen} />
                </DraggableCard>
              ))}
            </BoardColumn>
          ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {dragging && (
          <div className="w-64 rotate-2">
            <Card row={dragging} props={props} ctx={ctx} onOpen={() => {}} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

function BoardColumn({
  column,
  count,
  children,
  canAdd,
  onAdd,
}: {
  column: Column;
  count: number;
  children: ReactNode;
  canAdd: boolean;
  onAdd: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: column.key });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex w-64 shrink-0 flex-col gap-2 rounded-lg p-1.5 transition-colors",
        isOver ? "bg-sky-500/10" : "bg-muted/40",
      )}
    >
      <div className="flex items-center gap-2 px-1 py-1 text-sm">
        {column.label}
        <span className="text-xs text-muted-foreground">{count}</span>
      </div>
      {children}
      {canAdd && (
        <button
          type="button"
          onClick={onAdd}
          className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground hover:bg-accent"
        >
          <Plus className="size-4" /> New
        </button>
      )}
    </div>
  );
}

// ── List ──

export function ListView({ db, view, rows, ctx, onOpen, onNew }: ViewProps) {
  const props = visibleProps(db, view).filter((p) => p.type !== "title");
  return (
    <div className="border-t">
      {rows.map((r) => (
        <button
          key={r.id}
          type="button"
          onClick={() => onOpen(r.id)}
          className="flex w-full items-center gap-3 border-b px-2 py-2 text-left hover:bg-accent/50"
        >
          <PageIcon page={{ icon: r.icon, type: "row" }} />
          <span className="min-w-0 flex-1 truncate text-sm font-medium">
            {r.title || <span className="text-muted-foreground">Untitled</span>}
          </span>
          <span className="flex max-w-[60%] shrink-0 items-center gap-3 overflow-hidden">
            {props
              .filter(
                (p) =>
                  !isEmpty(r.properties[p.id]) ||
                  ["created_time", "last_edited_time", "created_by", "rollup"].includes(p.type),
              )
              .slice(0, 4)
              .map((p) => (
                <span key={p.id} className="max-w-48 min-w-0 text-xs">
                  <CellDisplay prop={p} row={r} ctx={ctx} />
                </span>
              ))}
          </span>
        </button>
      ))}
      {rows.length === 0 && (
        <p className="p-6 text-center text-sm text-muted-foreground">No rows match this view.</p>
      )}
      {ctx.editable && (
        <button
          type="button"
          onClick={() => onNew()}
          className="flex w-full items-center gap-2 px-2 py-2 text-sm text-muted-foreground hover:bg-accent"
        >
          <Plus className="size-4" /> New
        </button>
      )}
    </div>
  );
}

// ── Gallery ──

export function GalleryView({ db, view, rows, ctx, onOpen, onNew }: ViewProps) {
  const props = visibleProps(db, view);
  const size = (view.config.cardSize as string) ?? "medium";
  const cols =
    size === "small"
      ? "grid-cols-[repeat(auto-fill,minmax(160px,1fr))]"
      : size === "large"
        ? "grid-cols-[repeat(auto-fill,minmax(300px,1fr))]"
        : "grid-cols-[repeat(auto-fill,minmax(220px,1fr))]";
  return (
    <div className={cn("grid gap-3", cols)}>
      {rows.map((r) => (
        <Card key={r.id} row={r} props={props} ctx={ctx} onOpen={onOpen} cover />
      ))}
      {ctx.editable && (
        <button
          type="button"
          onClick={() => onNew()}
          className="grid min-h-40 place-items-center rounded-lg border border-dashed text-sm text-muted-foreground hover:bg-accent"
        >
          <span className="flex items-center gap-1.5">
            <Plus className="size-4" /> New
          </span>
        </button>
      )}
    </div>
  );
}

// ── Calendar ──

const iso = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export function CalendarView({ db, view, rows, ctx, onOpen, onNew }: ViewProps) {
  const dateProp = db.properties.find((p) => p.id === view.config.dateProperty);
  const [month, setMonth] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  if (!dateProp) {
    return (
      <p className="rounded-md border border-dashed p-8 text-center text-sm text-muted-foreground">
        Add a date column, then choose it in Layout to see rows on a calendar.
      </p>
    );
  }

  const startOf = (r: Row): string | null => {
    if (dateProp.type === "created_time") return r.createdAt.slice(0, 10);
    if (dateProp.type === "last_edited_time") return r.updatedAt.slice(0, 10);
    return (r.properties[dateProp.id] as DateValue | undefined)?.start?.slice(0, 10) ?? null;
  };
  const endOf = (r: Row) => (r.properties[dateProp.id] as DateValue | undefined)?.end?.slice(0, 10) ?? null;

  const first = new Date(month);
  first.setDate(1 - ((first.getDay() + 6) % 7)); // Weeks start on Monday.
  const days = Array.from(
    { length: 42 },
    (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i),
  );
  const byDay = new Map<string, Row[]>();
  for (const r of rows) {
    const s = startOf(r);
    if (!s) continue;
    const e = endOf(r) ?? s;
    for (const d of days) {
      const k = iso(d);
      if (k >= s && k <= e) byDay.set(k, [...(byDay.get(k) ?? []), r]);
    }
  }
  const today = iso(new Date());
  const editableDate = ctx.editable && dateProp.type === "date";

  const onEnd = (e: DragEndEvent) => {
    const row = rows.find((r) => r.id === String(e.active.id).split("@")[0]);
    const day = e.over?.id as string | undefined;
    if (!row || !day || startOf(row) === day) return;
    const cur = row.properties[dateProp.id] as DateValue | undefined;
    let end = cur?.end;
    if (cur?.start && cur.end) {
      const shift = (new Date(day).getTime() - new Date(cur.start.slice(0, 10)).getTime()) / 86_400_000;
      const ne = new Date(cur.end.slice(0, 10));
      ne.setDate(ne.getDate() + shift);
      end = iso(ne);
    }
    ctx.onChange(row.id, { properties: { [dateProp.id]: { start: day, ...(end ? { end } : {}) } } });
  };

  return (
    <div>
      <div className="mb-2 flex items-center gap-2">
        <h3 className="text-base font-semibold">
          {month.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
        </h3>
        <div className="ml-auto flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))}
            aria-label="Previous month"
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-7"
            onClick={() => setMonth(new Date(new Date().getFullYear(), new Date().getMonth(), 1))}
          >
            Today
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-7"
            onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))}
            aria-label="Next month"
          >
            <ChevronRight className="size-4" />
          </Button>
        </div>
      </div>
      <DndContext sensors={sensors} onDragEnd={onEnd}>
        <div className="grid grid-cols-7 border-t border-l text-xs">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
            <div key={d} className="border-r border-b px-2 py-1 text-muted-foreground">
              {d}
            </div>
          ))}
          {days.map((d) => {
            const k = iso(d);
            return (
              <CalendarDay
                key={k}
                id={k}
                inMonth={d.getMonth() === month.getMonth()}
                isToday={k === today}
                day={d.getDate()}
                onAdd={editableDate ? () => onNew({ [dateProp.id]: { start: k } }) : undefined}
              >
                {(byDay.get(k) ?? []).map((r) => (
                  <DraggableCard key={r.id} id={`${r.id}@${k}`} disabled={!editableDate}>
                    <button
                      type="button"
                      onClick={() => onOpen(r.id)}
                      className="flex w-full items-center gap-1 truncate rounded border bg-card px-1.5 py-0.5 text-left text-xs shadow-xs hover:bg-accent"
                    >
                      {r.icon && <span>{r.icon}</span>}
                      <span className="truncate">{r.title || "Untitled"}</span>
                    </button>
                  </DraggableCard>
                ))}
              </CalendarDay>
            );
          })}
        </div>
      </DndContext>
    </div>
  );
}

function CalendarDay({
  id,
  day,
  inMonth,
  isToday,
  children,
  onAdd,
}: {
  id: string;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  children: ReactNode;
  onAdd?: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "group/day flex min-h-24 flex-col gap-1 border-r border-b p-1",
        !inMonth && "bg-muted/30 text-muted-foreground",
        isOver && "bg-sky-500/10",
      )}
    >
      <div className="flex items-center justify-between">
        {onAdd ? (
          <button
            type="button"
            onClick={onAdd}
            className="grid size-5 place-items-center rounded opacity-0 hover:bg-accent group-hover/day:opacity-100 pointer-coarse:opacity-100"
            aria-label="Add on this day"
          >
            <Plus className="size-3" />
          </button>
        ) : (
          <span />
        )}
        <span
          className={cn(
            "grid size-6 place-items-center rounded-full",
            isToday && "bg-rose-500 font-medium text-white",
          )}
        >
          {day}
        </span>
      </div>
      {children}
    </div>
  );
}
