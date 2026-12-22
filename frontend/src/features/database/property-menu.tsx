import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, EyeOff, Filter, Plus, Trash2, X } from "lucide-react";
import { type ReactNode, useState } from "react";
import { toast } from "sonner";
import { api, unwrap } from "@/api/client";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { OptionBadge } from "./cells";
import {
  ADDABLE_TYPES,
  colorClass,
  NUMBER_FORMATS,
  OPTION_COLORS,
  operatorsFor,
  ROLLUP_FNS,
  TYPE_META,
} from "./meta";
import {
  type Database,
  optionsOf,
  type Property,
  type PropertyType,
  type SelectOption,
  useCreateProperty,
  useDeleteProperty,
  useUpdateProperty,
  useUpdateView,
  type View,
} from "./queries";

export function PropIcon({ type, className }: { type: PropertyType; className?: string }) {
  const Icon = TYPE_META[type].icon;
  return <Icon className={cn("size-3.5 shrink-0 text-muted-foreground", className)} />;
}

/** The menu on a column header: rename, change type, sort, filter, hide, delete. */
export function PropertyMenu({
  db,
  view,
  prop,
  editable,
  children,
}: {
  db: Database;
  view: View;
  prop: Property;
  editable: boolean;
  children: ReactNode;
}) {
  const update = useUpdateProperty(db.id);
  const del = useDeleteProperty(db.id);
  const updateView = useUpdateView(db.id);
  const [name, setName] = useState(prop.name);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const hidden = (view.config.hidden as string[] | undefined) ?? [];

  const sort = (direction: "asc" | "desc") =>
    updateView.mutate({
      viewId: view.id,
      sorts: [{ propertyId: prop.id, direction }, ...view.sorts.filter((s) => s.propertyId !== prop.id)],
    });

  const addFilter = () => {
    const op = operatorsFor(prop.type)[0]!;
    const cond = {
      propertyId: prop.id,
      operator: op.value,
      value: prop.type === "checkbox" ? true : undefined,
    };
    const filters = view.filters ?? { op: "and" as const, conditions: [] };
    updateView.mutate({
      viewId: view.id,
      filters: { ...filters, conditions: [...filters.conditions, cond] },
    });
    window.dispatchEvent(new CustomEvent("folio:open-filters", { detail: view.id }));
  };

  return (
    <>
      <DropdownMenu onOpenChange={(o) => o && setName(prop.name)}>
        <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          {editable && (
            <div className="p-1">
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === "Enter" && name.trim() && name !== prop.name)
                    update.mutate({ propertyId: prop.id, name: name.trim() });
                }}
                onBlur={() =>
                  name.trim() &&
                  name !== prop.name &&
                  update.mutate({ propertyId: prop.id, name: name.trim() })
                }
                className="h-8"
                aria-label="Column name"
              />
            </div>
          )}
          {editable && prop.type !== "title" && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <PropIcon type={prop.type} /> Type: {TYPE_META[prop.type].label}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="max-h-80 overflow-y-auto">
                {ADDABLE_TYPES.filter((t) => t !== "relation" && t !== "rollup").map((t) => (
                  <DropdownMenuItem
                    key={t}
                    onSelect={() =>
                      update.mutate(
                        { propertyId: prop.id, type: t },
                        { onError: (e) => toast.error(e.message) },
                      )
                    }
                  >
                    <PropIcon type={t} /> {TYPE_META[t].label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          {editable && prop.type === "number" && (
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>Number format</DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {NUMBER_FORMATS.map((f) => (
                  <DropdownMenuItem
                    key={f.value}
                    onSelect={() => update.mutate({ propertyId: prop.id, config: { format: f.value } })}
                  >
                    {f.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          )}
          {editable && (prop.type === "select" || prop.type === "multi_select" || prop.type === "status") && (
            <DropdownMenuItem onSelect={() => setTimeout(() => setOptionsOpen(true), 0)}>
              Edit options…
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => sort("asc")}>
            <ArrowUp className="size-4" /> Sort ascending
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => sort("desc")}>
            <ArrowDown className="size-4" /> Sort descending
          </DropdownMenuItem>
          {prop.type !== "rollup" && (
            <DropdownMenuItem onSelect={addFilter}>
              <Filter className="size-4" /> Filter
            </DropdownMenuItem>
          )}
          {prop.type !== "title" && (
            <DropdownMenuItem
              onSelect={() =>
                updateView.mutate({ viewId: view.id, config: { hidden: [...hidden, prop.id] } })
              }
            >
              <EyeOff className="size-4" /> Hide in view
            </DropdownMenuItem>
          )}
          {editable && prop.type !== "title" && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onSelect={() => {
                  if (confirm(`Delete the "${prop.name}" column and its values in every row?`))
                    del.mutate(prop.id);
                }}
              >
                <Trash2 className="size-4" /> Delete column
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      {optionsOpen && <OptionsDialog db={db} prop={prop} onClose={() => setOptionsOpen(false)} />}
    </>
  );
}

function OptionsDialog({ db, prop, onClose }: { db: Database; prop: Property; onClose: () => void }) {
  const update = useUpdateProperty(db.id);
  const [options, setOptions] = useState<SelectOption[]>(optionsOf(prop));
  const [newName, setNewName] = useState("");
  const save = (next: SelectOption[]) => {
    setOptions(next);
    update.mutate({ propertyId: prop.id, config: { options: next } });
  };
  return (
    <Popover open onOpenChange={(o) => !o && onClose()}>
      <PopoverTrigger asChild>
        <span className="fixed top-1/3 left-1/2" />
      </PopoverTrigger>
      <PopoverContent className="w-80">
        <p className="mb-2 text-sm font-medium">Options for {prop.name}</p>
        <ul className="max-h-72 space-y-1 overflow-y-auto">
          {options.map((o, i) => (
            <li key={o.id} className="flex items-center gap-2">
              <DropdownMenu>
                <DropdownMenuTrigger
                  className={cn("size-5 shrink-0 rounded", colorClass(o.color).dot)}
                  aria-label="Color"
                />
                <DropdownMenuContent>
                  {Object.entries(OPTION_COLORS).map(([c, meta]) => (
                    <DropdownMenuItem
                      key={c}
                      onSelect={() => save(options.map((x, j) => (j === i ? { ...x, color: c } : x)))}
                    >
                      <span className={cn("size-3 rounded", meta.dot)} /> {meta.label}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Input
                defaultValue={o.name}
                className="h-7"
                onBlur={(e) =>
                  e.target.value.trim() &&
                  e.target.value !== o.name &&
                  save(options.map((x, j) => (j === i ? { ...x, name: e.target.value.trim() } : x)))
                }
              />
              {prop.type === "status" && (
                <Select
                  value={o.group ?? "todo"}
                  onValueChange={(g) =>
                    save(options.map((x, j) => (j === i ? { ...x, group: g as SelectOption["group"] } : x)))
                  }
                >
                  <SelectTrigger className="h-7 w-28 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todo">To do</SelectItem>
                    <SelectItem value="in_progress">In progress</SelectItem>
                    <SelectItem value="done">Complete</SelectItem>
                  </SelectContent>
                </Select>
              )}
              <button
                type="button"
                onClick={() => save(options.filter((_, j) => j !== i))}
                aria-label={`Delete ${o.name}`}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
        </ul>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            save([
              ...options,
              {
                id: crypto.randomUUID(),
                name: newName.trim(),
                color: "gray",
                ...(prop.type === "status" ? { group: "todo" as const } : {}),
              },
            ]);
            setNewName("");
          }}
        >
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New option"
            className="h-8"
          />
          <Button size="sm" type="submit">
            Add
          </Button>
        </form>
        <div className="mt-3 flex flex-wrap gap-1">
          {options.map((o) => (
            <OptionBadge key={o.id} option={o} />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** "+" at the end of the header: pick a type, then name it (relations and rollups need a little setup). */
export function AddPropertyButton({
  db,
  afterId,
  className,
}: {
  db: Database;
  afterId?: string;
  className?: string;
}) {
  const create = useCreateProperty(db.id);
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<PropertyType | null>(null);

  const done = () => {
    setOpen(false);
    setType(null);
  };
  const quickCreate = (t: PropertyType) =>
    create.mutate(
      { name: TYPE_META[t].label, type: t, afterId },
      { onSuccess: done, onError: (e) => toast.error(e.message) },
    );

  return (
    <Popover open={open} onOpenChange={(o) => (o ? setOpen(true) : done())}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn("grid h-8 w-10 place-items-center text-muted-foreground hover:bg-accent", className)}
          aria-label="Add a column"
        >
          <Plus className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-1">
        {type === "relation" ? (
          <RelationSetup
            db={db}
            onCreate={(name, config) =>
              create.mutate(
                { name, type: "relation", config, afterId },
                { onSuccess: done, onError: (e) => toast.error(e.message) },
              )
            }
          />
        ) : type === "rollup" ? (
          <RollupSetup
            db={db}
            onCreate={(name, config) =>
              create.mutate(
                { name, type: "rollup", config, afterId },
                { onSuccess: done, onError: (e) => toast.error(e.message) },
              )
            }
          />
        ) : (
          <>
            <DropdownMenuLabelStatic>Add a column</DropdownMenuLabelStatic>
            <div className="max-h-80 overflow-y-auto">
              {ADDABLE_TYPES.map((t) => (
                <button
                  type="button"
                  key={t}
                  onClick={() => (t === "relation" || t === "rollup" ? setType(t) : quickCreate(t))}
                  className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
                >
                  <PropIcon type={t} /> {TYPE_META[t].label}
                </button>
              ))}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

function DropdownMenuLabelStatic({ children }: { children: ReactNode }) {
  return <p className="px-2 py-1.5 text-xs text-muted-foreground">{children}</p>;
}

function RelationSetup({
  db,
  onCreate,
}: {
  db: Database;
  onCreate: (name: string, config: Record<string, unknown>) => void;
}) {
  const dbs = useQuery({
    queryKey: ["databases", db.workspaceId],
    queryFn: () =>
      unwrap(
        api.GET("/api/workspaces/{workspaceId}/databases", {
          params: { path: { workspaceId: db.workspaceId } },
        }),
      ),
  });
  const [target, setTarget] = useState<string>("");
  const [twoWay, setTwoWay] = useState(true);
  const targetTitle = dbs.data?.find((d) => d.id === target)?.title;
  return (
    <div className="grid gap-3 p-2">
      <p className="text-sm font-medium">Link to another database</p>
      <Select value={target} onValueChange={setTarget}>
        <SelectTrigger className="h-8">
          <SelectValue placeholder="Choose a database" />
        </SelectTrigger>
        <SelectContent>
          {dbs.data?.map((d) => (
            <SelectItem key={d.id} value={d.id}>
              {d.icon} {d.title || "Untitled"} {d.id === db.id ? "(this one)" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {target && target !== db.id && (
        <label className="flex items-center justify-between text-sm">
          Show on {targetTitle || "Untitled"} too
          <Switch checked={twoWay} onCheckedChange={setTwoWay} />
        </label>
      )}
      <Button
        size="sm"
        disabled={!target}
        onClick={() =>
          onCreate(targetTitle || "Related", { databaseId: target, twoWay: twoWay && target !== db.id })
        }
      >
        Add relation
      </Button>
    </div>
  );
}

function RollupSetup({
  db,
  onCreate,
}: {
  db: Database;
  onCreate: (name: string, config: Record<string, unknown>) => void;
}) {
  const relations = db.properties.filter((p) => p.type === "relation");
  const [rel, setRel] = useState(relations[0]?.id ?? "");
  const relProp = relations.find((p) => p.id === rel);
  const target = useQuery({
    queryKey: ["database", relProp?.config.databaseId as string],
    queryFn: async () =>
      unwrap(
        api.GET("/api/databases/{databaseId}", {
          params: { path: { databaseId: relProp!.config.databaseId as string } },
        }),
      ),
    enabled: Boolean(relProp),
  });
  const [targetProp, setTargetProp] = useState("");
  const [fn, setFn] = useState("count");

  if (!relations.length) {
    return (
      <p className="p-3 text-sm text-muted-foreground">
        Add a relation column first. Rollups summarize the pages it links to.
      </p>
    );
  }
  return (
    <div className="grid gap-3 p-2">
      <p className="text-sm font-medium">Summarize linked pages</p>
      <div className="grid gap-1.5">
        <Label className="text-xs">Relation</Label>
        <Select value={rel} onValueChange={setRel}>
          <SelectTrigger className="h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {relations.map((r) => (
              <SelectItem key={r.id} value={r.id}>
                {r.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label className="text-xs">Column</Label>
        <Select value={targetProp} onValueChange={setTargetProp}>
          <SelectTrigger className="h-8">
            <SelectValue placeholder="Choose a column" />
          </SelectTrigger>
          <SelectContent>
            {target.data?.properties
              .filter((p) => p.type !== "rollup")
              .map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-1.5">
        <Label className="text-xs">Calculate</Label>
        <Select value={fn} onValueChange={setFn}>
          <SelectTrigger className="h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ROLLUP_FNS.map((f) => (
              <SelectItem key={f.value} value={f.value}>
                {f.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <Button
        size="sm"
        disabled={!rel || !targetProp}
        onClick={() => {
          const tName = target.data?.properties.find((p) => p.id === targetProp)?.name ?? "";
          const fnName = ROLLUP_FNS.find((f) => f.value === fn)?.label ?? fn;
          onCreate(`${fnName} of ${tName}`, { relationPropertyId: rel, targetPropertyId: targetProp, fn });
        }}
      >
        Add rollup
      </Button>
    </div>
  );
}

export { DropdownMenuLabel };
