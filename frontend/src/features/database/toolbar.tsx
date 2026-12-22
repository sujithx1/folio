import { useQuery } from "@tanstack/react-query";
import {
  ArrowUpDown,
  Calendar,
  Columns3,
  Copy,
  Eye,
  EyeOff,
  Filter,
  GalleryVerticalEnd,
  KanbanSquare,
  List,
  MoreHorizontal,
  PenLine,
  Plus,
  Search,
  Table2,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { UserAvatar } from "@/components/user-avatar";
import { membersQuery } from "@/features/workspace/queries";
import { cn } from "@/lib/utils";
import { OptionBadge } from "./cells";
import { operatorsFor, RELATIVE_DATES } from "./meta";
import { PropIcon } from "./property-menu";
import {
  type Condition,
  type Database,
  type FilterGroup,
  optionsOf,
  type Property,
  type Sort,
  useCreateView,
  useDeleteView,
  useUpdateView,
  type View,
  type ViewType,
} from "./queries";

export const VIEW_META: Record<ViewType, { label: string; icon: typeof Table2 }> = {
  table: { label: "Table", icon: Table2 },
  board: { label: "Board", icon: KanbanSquare },
  list: { label: "List", icon: List },
  calendar: { label: "Calendar", icon: Calendar },
  gallery: { label: "Gallery", icon: GalleryVerticalEnd },
};

export function ViewTabs({
  db,
  activeId,
  onSelect,
  editable,
}: {
  db: Database;
  activeId: string;
  onSelect: (id: string) => void;
  editable: boolean;
}) {
  const create = useCreateView(db.id);
  const update = useUpdateView(db.id);
  const del = useDeleteView(db.id);
  const [renaming, setRenaming] = useState<string | null>(null);

  return (
    <div className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
      {db.views.map((v) => {
        const Icon = VIEW_META[v.type].icon;
        const active = v.id === activeId;
        if (renaming === v.id) {
          return (
            <Input
              key={v.id}
              autoFocus
              defaultValue={v.name}
              className="h-7 w-32"
              onBlur={(e) => {
                setRenaming(null);
                if (e.target.value.trim() && e.target.value !== v.name)
                  update.mutate({ viewId: v.id, name: e.target.value.trim() });
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                if (e.key === "Escape") setRenaming(null);
              }}
            />
          );
        }
        return (
          <div key={v.id} className={cn("group/tab flex items-center rounded-md", active && "bg-accent")}>
            <button
              type="button"
              onClick={() => onSelect(v.id)}
              className={cn(
                "flex h-7 items-center gap-1.5 px-2 text-sm whitespace-nowrap",
                active ? "font-medium" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <Icon className="size-3.5" /> {v.name}
            </button>
            {editable && active && (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="mr-1 grid size-5 place-items-center rounded hover:bg-foreground/10"
                  aria-label="View options"
                >
                  <MoreHorizontal className="size-3.5" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start">
                  <DropdownMenuItem onSelect={() => setTimeout(() => setRenaming(v.id), 0)}>
                    <PenLine className="size-4" /> Rename
                  </DropdownMenuItem>
                  {(Object.keys(VIEW_META) as ViewType[])
                    .filter((t) => t !== v.type)
                    .map((t) => {
                      const I = VIEW_META[t].icon;
                      return (
                        <DropdownMenuItem key={t} onSelect={() => update.mutate({ viewId: v.id, type: t })}>
                          <I className="size-4" /> Show as {VIEW_META[t].label.toLowerCase()}
                        </DropdownMenuItem>
                      );
                    })}
                  <DropdownMenuItem
                    onSelect={() =>
                      create.mutate(
                        { name: `${v.name} copy`, type: v.type, duplicateOf: v.id },
                        { onSuccess: (nv) => onSelect(nv.id) },
                      )
                    }
                  >
                    <Copy className="size-4" /> Duplicate view
                  </DropdownMenuItem>
                  {db.views.length > 1 && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() =>
                          del.mutate(v.id, {
                            onSuccess: () => onSelect(db.views.find((x) => x.id !== v.id)!.id),
                          })
                        }
                      >
                        <Trash2 className="size-4" /> Delete view
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        );
      })}
      {editable && (
        <DropdownMenu>
          <DropdownMenuTrigger
            className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-accent"
            aria-label="Add a view"
          >
            <Plus className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {(Object.keys(VIEW_META) as ViewType[]).map((t) => {
              const I = VIEW_META[t].icon;
              return (
                <DropdownMenuItem
                  key={t}
                  onSelect={() =>
                    create.mutate(
                      { name: VIEW_META[t].label, type: t },
                      { onSuccess: (nv) => onSelect(nv.id), onError: (e) => toast.error(e.message) },
                    )
                  }
                >
                  <I className="size-4" /> {VIEW_META[t].label}
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

export function Toolbar({
  db,
  view,
  q,
  setQ,
  editable,
  onNew,
}: {
  db: Database;
  view: View;
  q: string;
  setQ: (v: string) => void;
  editable: boolean;
  onNew: () => void;
}) {
  const [searching, setSearching] = useState(Boolean(q));
  const conditions = view.filters?.conditions.length ?? 0;
  return (
    <div className="flex items-center gap-1">
      <FilterMenu db={db} view={view} count={conditions} />
      <SortMenu db={db} view={view} />
      {(view.type === "board" ||
        view.type === "calendar" ||
        view.type === "gallery" ||
        view.type === "table" ||
        view.type === "list") && <LayoutMenu db={db} view={view} />}
      {searching ? (
        <div className="relative">
          <Input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search rows…"
            className="h-7 w-40 pr-6"
          />
          <button
            type="button"
            aria-label="Close search"
            className="absolute top-1.5 right-1.5 text-muted-foreground"
            onClick={() => {
              setQ("");
              setSearching(false);
            }}
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : (
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          onClick={() => setSearching(true)}
          aria-label="Search rows"
        >
          <Search className="size-4" />
        </Button>
      )}
      {editable && (
        <Button size="sm" className="h-7" onClick={onNew}>
          <Plus className="size-3.5" /> New
        </Button>
      )}
    </div>
  );
}

// ── Filters ──

function isGroup(c: Condition | FilterGroup): c is FilterGroup {
  return "conditions" in c;
}

function FilterMenu({ db, view, count }: { db: Database; view: View; count: number }) {
  const update = useUpdateView(db.id);
  const [open, setOpen] = useState(false);
  const root: FilterGroup = view.filters ?? { op: "and", conditions: [] };
  const filterable = db.properties.filter((p) => p.type !== "rollup");

  useEffect(() => {
    const onOpen = (e: Event) => (e as CustomEvent).detail === view.id && setOpen(true);
    window.addEventListener("folio:open-filters", onOpen);
    return () => window.removeEventListener("folio:open-filters", onOpen);
  }, [view.id]);

  const save = (next: FilterGroup) =>
    update.mutate({ viewId: view.id, filters: next.conditions.length ? next : null });

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn("h-7 px-2", count > 0 && "text-sky-600 dark:text-sky-400")}
        >
          <Filter className="size-3.5" /> {count > 0 ? `${count} filter${count > 1 ? "s" : ""}` : "Filter"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[34rem] max-w-[calc(100vw-2rem)]">
        <GroupEditor group={root} props={filterable} workspaceId={db.workspaceId} onChange={save} depth={0} />
      </PopoverContent>
    </Popover>
  );
}

function GroupEditor({
  group,
  props,
  workspaceId,
  onChange,
  depth,
}: {
  group: FilterGroup;
  props: Property[];
  workspaceId: string;
  onChange: (g: FilterGroup) => void;
  depth: number;
}) {
  const setAt = (i: number, c: Condition | FilterGroup | null) =>
    onChange({
      ...group,
      conditions:
        c === null
          ? group.conditions.filter((_, j) => j !== i)
          : group.conditions.map((x, j) => (j === i ? c : x)),
    });
  const addCondition = () => {
    const p = props[0]!;
    onChange({
      ...group,
      conditions: [...group.conditions, { propertyId: p.id, operator: operatorsFor(p.type)[0]!.value }],
    });
  };
  return (
    <div className={cn("grid gap-2", depth > 0 && "rounded-md border bg-muted/30 p-2")}>
      {group.conditions.length === 0 && (
        <p className="text-sm text-muted-foreground">
          No filters yet. Rows that match all filters are shown.
        </p>
      )}
      {group.conditions.map((c, i) => (
        // Conditions have no ids of their own and are only edited in place, so position is a stable key.
        // biome-ignore lint/suspicious/noArrayIndexKey: see above
        <div key={i} className="flex items-start gap-2">
          <div className="w-16 shrink-0 pt-1.5 text-right text-xs text-muted-foreground">
            {i === 0 ? (
              "Where"
            ) : i === 1 ? (
              <Select value={group.op} onValueChange={(op) => onChange({ ...group, op: op as "and" | "or" })}>
                <SelectTrigger className="h-7 px-2 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="and">And</SelectItem>
                  <SelectItem value="or">Or</SelectItem>
                </SelectContent>
              </Select>
            ) : group.op === "and" ? (
              "And"
            ) : (
              "Or"
            )}
          </div>
          <div className="min-w-0 flex-1">
            {isGroup(c) ? (
              <GroupEditor
                group={c}
                props={props}
                workspaceId={workspaceId}
                onChange={(g) => setAt(i, g)}
                depth={depth + 1}
              />
            ) : (
              <ConditionEditor
                cond={c}
                props={props}
                workspaceId={workspaceId}
                onChange={(nc) => setAt(i, nc)}
              />
            )}
          </div>
          <button
            type="button"
            onClick={() => setAt(i, null)}
            className="mt-1.5 text-muted-foreground hover:text-foreground"
            aria-label="Remove filter"
          >
            <X className="size-4" />
          </button>
        </div>
      ))}
      <div className="flex gap-2 pl-[4.5rem]">
        <Button variant="ghost" size="sm" className="h-7" onClick={addCondition}>
          <Plus className="size-3.5" /> Add filter
        </Button>
        {depth === 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="h-7"
            onClick={() => {
              const p = props[0]!;
              onChange({
                ...group,
                conditions: [
                  ...group.conditions,
                  { op: "or", conditions: [{ propertyId: p.id, operator: operatorsFor(p.type)[0]!.value }] },
                ],
              });
            }}
          >
            <Plus className="size-3.5" /> Add filter group
          </Button>
        )}
      </div>
    </div>
  );
}

function ConditionEditor({
  cond,
  props,
  workspaceId,
  onChange,
}: {
  cond: Condition;
  props: Property[];
  workspaceId: string;
  onChange: (c: Condition) => void;
}) {
  const prop = props.find((p) => p.id === cond.propertyId) ?? props[0]!;
  const ops = operatorsFor(prop.type);
  const op = ops.find((o) => o.value === cond.operator) ?? ops[0]!;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={prop.id}
        onValueChange={(id) => {
          const p = props.find((x) => x.id === id)!;
          onChange({
            propertyId: id,
            operator: operatorsFor(p.type)[0]!.value,
            value: p.type === "checkbox" ? true : undefined,
          });
        }}
      >
        <SelectTrigger className="h-7 w-36 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {props.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              <PropIcon type={p.type} /> {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select
        value={op.value}
        onValueChange={(o) =>
          onChange({ ...cond, operator: o, value: o === "relative" ? "past_week" : cond.value })
        }
      >
        <SelectTrigger className="h-7 w-36 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {ops.map((o) => (
            <SelectItem key={o.value} value={o.value}>
              {o.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {op.needsValue && (
        <ValueInput
          prop={prop}
          cond={cond}
          workspaceId={workspaceId}
          onChange={(value) => onChange({ ...cond, value })}
        />
      )}
    </div>
  );
}

function ValueInput({
  prop,
  cond,
  workspaceId,
  onChange,
}: {
  prop: Property;
  cond: Condition;
  workspaceId: string;
  onChange: (v: unknown) => void;
}) {
  const members = useQuery({
    ...membersQuery(workspaceId),
    enabled: ["person", "created_by", "last_edited_by"].includes(prop.type),
  });
  const [draft, setDraft] = useState(cond.value === undefined ? "" : String(cond.value));
  useEffect(() => setDraft(cond.value === undefined ? "" : String(cond.value)), [cond.value]);

  if (cond.operator === "relative") {
    return (
      <Select value={String(cond.value ?? "past_week")} onValueChange={onChange}>
        <SelectTrigger className="h-7 w-40 text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {RELATIVE_DATES.map((r) => (
            <SelectItem key={r.value} value={r.value}>
              {r.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    );
  }
  switch (prop.type) {
    case "checkbox":
      return (
        <label className="flex items-center gap-2 text-xs">
          <Switch checked={cond.value === true} onCheckedChange={onChange} />{" "}
          {cond.value === true ? "Checked" : "Unchecked"}
        </label>
      );
    case "select":
    case "status":
    case "multi_select":
      return (
        <Select value={String(cond.value ?? "")} onValueChange={onChange}>
          <SelectTrigger className="h-7 w-40 text-xs">
            <SelectValue placeholder="Choose…" />
          </SelectTrigger>
          <SelectContent>
            {optionsOf(prop).map((o) => (
              <SelectItem key={o.id} value={o.id}>
                <OptionBadge option={o} />
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    case "person":
    case "created_by":
    case "last_edited_by":
      return (
        <Select value={String(cond.value ?? "")} onValueChange={onChange}>
          <SelectTrigger className="h-7 w-40 text-xs">
            <SelectValue placeholder="Choose…" />
          </SelectTrigger>
          <SelectContent>
            {members.data?.map((m) => (
              <SelectItem key={m.userId} value={m.userId}>
                <UserAvatar user={m} className="size-4" /> {m.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    case "date":
    case "created_time":
    case "last_edited_time":
      return (
        <Input
          type="date"
          value={draft}
          onChange={(e) => onChange(e.target.value)}
          className="h-7 w-40 text-xs"
        />
      );
    case "relation":
      return (
        <Input
          value={draft}
          placeholder="Linked page id"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => onChange(draft)}
          className="h-7 w-40 text-xs"
        />
      );
    default:
      return (
        <Input
          value={draft}
          type={prop.type === "number" ? "number" : "text"}
          placeholder="Value"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => onChange(prop.type === "number" ? Number(draft) : draft)}
          onKeyDown={(e) => e.key === "Enter" && onChange(prop.type === "number" ? Number(draft) : draft)}
          className="h-7 w-40 text-xs"
        />
      );
  }
}

// ── Sorts ──

function SortMenu({ db, view }: { db: Database; view: View }) {
  const update = useUpdateView(db.id);
  const save = (sorts: Sort[]) => update.mutate({ viewId: view.id, sorts });
  const unused = db.properties.filter((p) => !view.sorts.some((s) => s.propertyId === p.id));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className={cn("h-7 px-2", view.sorts.length > 0 && "text-sky-600 dark:text-sky-400")}
        >
          <ArrowUpDown className="size-3.5" />{" "}
          {view.sorts.length > 0 ? `${view.sorts.length} sort${view.sorts.length > 1 ? "s" : ""}` : "Sort"}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96">
        <div className="grid gap-2">
          {view.sorts.length === 0 && (
            <p className="text-sm text-muted-foreground">Rows keep the order you drag them into.</p>
          )}
          {view.sorts.map((s, i) => (
            <div key={s.propertyId} className="flex items-center gap-2">
              <Select
                value={s.propertyId}
                onValueChange={(id) =>
                  save(view.sorts.map((x, j) => (j === i ? { ...x, propertyId: id } : x)))
                }
              >
                <SelectTrigger className="h-7 flex-1 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {db.properties
                    .filter((p) => p.id === s.propertyId || unused.includes(p))
                    .map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        <PropIcon type={p.type} /> {p.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <Select
                value={s.direction}
                onValueChange={(d) =>
                  save(view.sorts.map((x, j) => (j === i ? { ...x, direction: d as "asc" | "desc" } : x)))
                }
              >
                <SelectTrigger className="h-7 w-32 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="asc">Ascending</SelectItem>
                  <SelectItem value="desc">Descending</SelectItem>
                </SelectContent>
              </Select>
              <button
                type="button"
                onClick={() => save(view.sorts.filter((_, j) => j !== i))}
                className="text-muted-foreground hover:text-foreground"
                aria-label="Remove sort"
              >
                <X className="size-4" />
              </button>
            </div>
          ))}
          {unused.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 justify-start"
              onClick={() => save([...view.sorts, { propertyId: unused[0]!.id, direction: "asc" }])}
            >
              <Plus className="size-3.5" /> Add sort
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

// ── Layout (visible columns, grouping, calendar date, card size) ──

function LayoutMenu({ db, view }: { db: Database; view: View }) {
  const update = useUpdateView(db.id);
  const hidden = (view.config.hidden as string[] | undefined) ?? [];
  const toggleHidden = (id: string) =>
    update.mutate({
      viewId: view.id,
      config: { hidden: hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id] },
    });
  const groupable = db.properties.filter((p) =>
    ["select", "status", "multi_select", "person", "checkbox"].includes(p.type),
  );
  const dates = db.properties.filter((p) => ["date", "created_time", "last_edited_time"].includes(p.type));

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 px-2">
          <Columns3 className="size-3.5" /> Layout
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        {view.type === "board" && (
          <div className="mb-3 grid gap-1.5">
            <p className="text-xs text-muted-foreground">Group by</p>
            <Select
              value={view.groupBy ?? ""}
              onValueChange={(g) => update.mutate({ viewId: view.id, groupBy: g })}
            >
              <SelectTrigger className="h-8">
                <SelectValue placeholder="Choose a column" />
              </SelectTrigger>
              <SelectContent>
                {groupable.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    <PropIcon type={p.type} /> {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {view.type === "calendar" && (
          <div className="mb-3 grid gap-1.5">
            <p className="text-xs text-muted-foreground">Show on calendar by</p>
            <Select
              value={(view.config.dateProperty as string) ?? ""}
              onValueChange={(d) => update.mutate({ viewId: view.id, config: { dateProperty: d } })}
            >
              <SelectTrigger className="h-8">
                <SelectValue placeholder="Choose a date column" />
              </SelectTrigger>
              <SelectContent>
                {dates.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {view.type === "gallery" && (
          <div className="mb-3 grid gap-1.5">
            <p className="text-xs text-muted-foreground">Card size</p>
            <Select
              value={(view.config.cardSize as string) ?? "medium"}
              onValueChange={(s) => update.mutate({ viewId: view.id, config: { cardSize: s } })}
            >
              <SelectTrigger className="h-8">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="small">Small</SelectItem>
                <SelectItem value="medium">Medium</SelectItem>
                <SelectItem value="large">Large</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
        <p className="mb-1 text-xs text-muted-foreground">Columns shown</p>
        <div className="max-h-64 overflow-y-auto">
          {db.properties
            .filter((p) => p.type !== "title")
            .map((p) => (
              <button
                type="button"
                key={p.id}
                onClick={() => toggleHidden(p.id)}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
              >
                <PropIcon type={p.type} />
                <span className="flex-1 truncate">{p.name}</span>
                {hidden.includes(p.id) ? (
                  <EyeOff className="size-4 text-muted-foreground" />
                ) : (
                  <Eye className="size-4" />
                )}
              </button>
            ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
