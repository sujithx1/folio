import { useQuery } from "@tanstack/react-query";
import { Check, ExternalLink, Plus, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { api, unwrap } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { UserAvatar } from "@/components/user-avatar";
import { PageIcon } from "@/features/pages/page-tree";
import { type Member, membersQuery } from "@/features/workspace/queries";
import { cn } from "@/lib/utils";
import { colorClass, formatDate, formatNumber } from "./meta";
import {
  type DateValue,
  optionsOf,
  type Property,
  type Row,
  type SelectOption,
  useUpdateProperty,
} from "./queries";

export type CellContext = {
  databaseId: string;
  workspaceId: string;
  linked: Record<string, { title: string; icon: string | null }>;
  editable: boolean;
  onChange: (rowId: string, patch: { title?: string; properties?: Record<string, unknown> }) => void;
};

export function OptionBadge({ option, onRemove }: { option: SelectOption; onRemove?: () => void }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 truncate rounded px-1.5 py-0.5 text-xs leading-4",
        colorClass(option.color).bg,
      )}
    >
      {option.group !== undefined && (
        <span className={cn("size-1.5 shrink-0 rounded-full", colorClass(option.color).dot)} />
      )}
      <span className="truncate">{option.name}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="opacity-60 hover:opacity-100"
          aria-label={`Remove ${option.name}`}
        >
          <X className="size-3" />
        </button>
      )}
    </span>
  );
}

function useMembers(workspaceId: string) {
  return useQuery({ ...membersQuery(workspaceId), staleTime: 5 * 60_000 }).data ?? [];
}

function People({ ids, members }: { ids: string[]; members: Member[] }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {ids.map((id) => {
        const m = members.find((x) => x.userId === id);
        return (
          <span key={id} className="inline-flex items-center gap-1 text-sm">
            <UserAvatar user={m ?? { userId: id, name: "Former member" }} className="size-5" />
            <span className="truncate">{m?.name ?? "Former member"}</span>
          </span>
        );
      })}
    </span>
  );
}

/** Read-only rendering of a value, used in cards, lists and table cells. */
export function CellDisplay({
  prop,
  row,
  ctx,
  compact,
}: {
  prop: Property;
  row: Row;
  ctx: CellContext;
  compact?: boolean;
}) {
  const members = useMembers(ctx.workspaceId);
  const v = prop.type === "title" ? row.title : row.properties[prop.id];
  switch (prop.type) {
    case "title":
      return (
        <span className="truncate font-medium">
          {row.title || <span className="text-muted-foreground">Untitled</span>}
        </span>
      );
    case "text":
      return (
        <span className={cn("text-sm", compact ? "line-clamp-2" : "truncate")}>{(v as string) ?? ""}</span>
      );
    case "number":
      return (
        <span className={cn("block w-full text-sm tabular-nums", !compact && "text-right")}>
          {formatNumber(v, prop.config.format as string)}
        </span>
      );
    case "url":
      return v ? (
        <a
          href={String(v)}
          target="_blank"
          rel="noreferrer noopener"
          onClick={(e) => e.stopPropagation()}
          className="truncate text-sm underline decoration-border underline-offset-2"
        >
          {String(v).replace(/^https?:\/\//, "")}
        </a>
      ) : null;
    case "email":
      return v ? (
        <a
          href={`mailto:${v}`}
          onClick={(e) => e.stopPropagation()}
          className="truncate text-sm underline decoration-border underline-offset-2"
        >
          {String(v)}
        </a>
      ) : null;
    case "phone":
      return v ? (
        <a href={`tel:${v}`} onClick={(e) => e.stopPropagation()} className="truncate text-sm">
          {String(v)}
        </a>
      ) : null;
    case "select":
    case "status": {
      const o = optionsOf(prop).find((x) => x.id === v);
      return o ? <OptionBadge option={o} /> : null;
    }
    case "multi_select": {
      const opts = optionsOf(prop);
      const ids = (v as string[] | undefined) ?? [];
      return (
        <span className={cn("flex gap-1", compact ? "flex-wrap" : "overflow-hidden")}>
          {ids.map((id) => {
            const o = opts.find((x) => x.id === id);
            return o ? <OptionBadge key={id} option={o} /> : null;
          })}
        </span>
      );
    }
    case "date":
      return <span className="truncate text-sm">{formatDate(v)}</span>;
    case "checkbox":
      return (
        <Checkbox
          checked={v === true}
          disabled={!ctx.editable}
          onClick={(e) => e.stopPropagation()}
          onCheckedChange={(c) => ctx.onChange(row.id, { properties: { [prop.id]: c === true } })}
        />
      );
    case "person":
      return <People ids={(v as string[] | undefined) ?? []} members={members} />;
    case "created_by":
      return <People ids={[row.createdBy]} members={members} />;
    case "last_edited_by":
      return row.updatedBy ? <People ids={[row.updatedBy]} members={members} /> : null;
    case "created_time":
      return <span className="truncate text-sm">{formatDate({ start: row.createdAt, time: true })}</span>;
    case "last_edited_time":
      return <span className="truncate text-sm">{formatDate({ start: row.updatedAt, time: true })}</span>;
    case "relation": {
      const ids = (v as string[] | undefined) ?? [];
      return (
        <span className={cn("flex gap-2", compact ? "flex-wrap" : "overflow-hidden")}>
          {ids.map((id) => (
            <span
              key={id}
              className="inline-flex shrink-0 items-center gap-1 text-sm underline decoration-border underline-offset-2"
            >
              <PageIcon
                page={{ icon: ctx.linked[id]?.icon ?? null, type: "row" }}
                className="size-4 text-xs"
              />
              {ctx.linked[id]?.title || "Untitled"}
            </span>
          ))}
        </span>
      );
    }
    case "rollup": {
      if (v === null || v === undefined || v === "") return null;
      const fn = prop.config.fn as string;
      if (fn === "percent_checked" || fn === "percent_done") {
        const n = Number(v);
        return (
          <span className="flex w-full items-center gap-2 text-sm">
            <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
              <span className="block h-full rounded-full bg-emerald-500" style={{ width: `${n}%` }} />
            </span>
            <span className="tabular-nums">{n}%</span>
          </span>
        );
      }
      if (fn === "earliest" || fn === "latest")
        return <span className="text-sm">{formatDate({ start: String(v) })}</span>;
      return (
        <span className={cn("text-sm", typeof v === "number" && "block w-full text-right tabular-nums")}>
          {String(v)}
        </span>
      );
    }
  }
}

/** A cell that can be edited in place: text fields inline, everything else in a popover. */
export function EditableCell({
  prop,
  row,
  ctx,
  className,
  compact,
}: {
  prop: Property;
  row: Row;
  ctx: CellContext;
  className?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const textual = ["title", "text", "number", "url", "email", "phone"].includes(prop.type);
  const readOnly =
    !ctx.editable ||
    ["rollup", "created_time", "created_by", "last_edited_time", "last_edited_by", "checkbox"].includes(
      prop.type,
    );
  const base = cn("flex min-h-8 w-full items-center px-2 py-1 text-left", className);

  if (readOnly) {
    return (
      <div className={base}>
        <CellDisplay prop={prop} row={row} ctx={ctx} compact={compact} />
      </div>
    );
  }

  if (textual && open) {
    return (
      <InlineInput prop={prop} row={row} ctx={ctx} onDone={() => setOpen(false)} className={className} />
    );
  }

  const trigger = (
    <button
      type="button"
      className={cn(base, "hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none")}
      onClick={() => setOpen(true)}
    >
      <CellDisplay prop={prop} row={row} ctx={ctx} compact={compact} />
    </button>
  );
  if (textual) return trigger;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0" onClick={(e) => e.stopPropagation()}>
        <PopoverEditor prop={prop} row={row} ctx={ctx} close={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

function InlineInput({
  prop,
  row,
  ctx,
  onDone,
  className,
}: {
  prop: Property;
  row: Row;
  ctx: CellContext;
  onDone: () => void;
  className?: string;
}) {
  const initial = prop.type === "title" ? row.title : row.properties[prop.id];
  const [value, setValue] = useState(initial === undefined || initial === null ? "" : String(initial));
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.select(), []);
  const commit = () => {
    onDone();
    if (value === String(initial ?? "")) return;
    if (prop.type === "title") ctx.onChange(row.id, { title: value });
    else if (prop.type === "number") {
      const n = Number.parseFloat(value);
      ctx.onChange(row.id, { properties: { [prop.id]: Number.isFinite(n) ? n : null } });
    } else ctx.onChange(row.id, { properties: { [prop.id]: value || null } });
  };
  return (
    <input
      ref={ref}
      value={value}
      inputMode={prop.type === "number" ? "decimal" : undefined}
      type={prop.type === "email" ? "email" : prop.type === "url" ? "url" : "text"}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") onDone();
        e.stopPropagation();
      }}
      onClick={(e) => e.stopPropagation()}
      className={cn(
        "min-h-8 w-full bg-background px-2 py-1 text-sm outline-none ring-2 ring-ring",
        prop.type === "number" && "text-right",
        className,
      )}
    />
  );
}

/** The popover body for editing one value. Also used in the row page's property list. */
export function PopoverEditor({
  prop,
  row,
  ctx,
  close,
}: {
  prop: Property;
  row: Row;
  ctx: CellContext;
  close: () => void;
}) {
  const set = (value: unknown) => ctx.onChange(row.id, { properties: { [prop.id]: value } });
  switch (prop.type) {
    case "select":
    case "status":
    case "multi_select":
      return (
        <OptionsEditor prop={prop} value={row.properties[prop.id]} ctx={ctx} onChange={set} close={close} />
      );
    case "date":
      return <DateEditor value={(row.properties[prop.id] as DateValue | null) ?? null} onChange={set} />;
    case "person":
      return (
        <PersonEditor
          workspaceId={ctx.workspaceId}
          value={(row.properties[prop.id] as string[] | undefined) ?? []}
          onChange={set}
        />
      );
    case "relation":
      return (
        <RelationEditor
          prop={prop}
          value={(row.properties[prop.id] as string[] | undefined) ?? []}
          ctx={ctx}
          onChange={set}
        />
      );
    default:
      return null;
  }
}

function SearchBox({
  value,
  onChange,
  placeholder,
  onEnter,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  onEnter?: () => void;
}) {
  return (
    <div className="border-b p-2">
      <Input
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-8"
        onKeyDown={(e) => {
          if (e.key === "Enter") onEnter?.();
          e.stopPropagation();
        }}
      />
    </div>
  );
}

const PICK_COLORS = ["gray", "brown", "orange", "yellow", "green", "blue", "purple", "pink", "red"];

function OptionsEditor({
  prop,
  value,
  ctx,
  onChange,
  close,
}: {
  prop: Property;
  value: unknown;
  ctx: CellContext;
  onChange: (v: unknown) => void;
  close: () => void;
}) {
  const [q, setQ] = useState("");
  const updateProp = useUpdateProperty(ctx.databaseId);
  const multi = prop.type === "multi_select";
  const options = optionsOf(prop);
  const selected = multi ? ((value as string[] | undefined) ?? []) : value ? [value as string] : [];
  const term = q.trim().toLowerCase();
  const matches = options.filter((o) => o.name.toLowerCase().includes(term));
  const exact = options.find((o) => o.name.toLowerCase() === term);

  const toggle = (id: string) => {
    if (multi) onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
    else {
      onChange(selected[0] === id ? null : id);
      close();
    }
  };

  const create = async () => {
    if (!term || exact) return exact && toggle(exact.id);
    const option: SelectOption = {
      id: crypto.randomUUID(),
      name: q.trim(),
      color: PICK_COLORS[Math.floor(Math.random() * PICK_COLORS.length)]!,
      ...(prop.type === "status" ? { group: "todo" as const } : {}),
    };
    await updateProp.mutateAsync({ propertyId: prop.id, config: { options: [...options, option] } });
    setQ("");
    toggle(option.id);
  };

  const groups =
    prop.type === "status"
      ? (["todo", "in_progress", "done"] as const).map((g) => ({
          g,
          items: matches.filter((o) => (o.group ?? "todo") === g),
        }))
      : [{ g: null, items: matches }];
  const groupLabel = { todo: "To do", in_progress: "In progress", done: "Complete" } as const;

  return (
    <div>
      {multi && selected.length > 0 && (
        <div className="flex flex-wrap gap-1 border-b p-2">
          {selected.map((id) => {
            const o = options.find((x) => x.id === id);
            return o ? <OptionBadge key={id} option={o} onRemove={() => toggle(id)} /> : null;
          })}
        </div>
      )}
      <SearchBox
        value={q}
        onChange={setQ}
        placeholder={prop.type === "status" ? "Search status" : "Search or create an option"}
        onEnter={create}
      />
      <div className="max-h-64 overflow-y-auto p-1">
        {groups.map(({ g, items }) => (
          <div key={g ?? "all"}>
            {g && items.length > 0 && (
              <p className="px-2 pt-1.5 pb-1 text-xs text-muted-foreground">{groupLabel[g]}</p>
            )}
            {items.map((o) => (
              <button
                type="button"
                key={o.id}
                onClick={() => toggle(o.id)}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left hover:bg-accent"
              >
                <OptionBadge option={o} />
                {selected.includes(o.id) && <Check className="ml-auto size-4" />}
              </button>
            ))}
          </div>
        ))}
        {term && !exact && prop.type !== "status" && (
          <button
            type="button"
            onClick={create}
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
          >
            <Plus className="size-4" /> Create{" "}
            <OptionBadge option={{ id: "new", name: q.trim(), color: "gray" }} />
          </button>
        )}
        {!term && options.length === 0 && (
          <p className="px-2 py-3 text-sm text-muted-foreground">Type to create the first option.</p>
        )}
      </div>
    </div>
  );
}

function DateEditor({
  value,
  onChange,
}: {
  value: DateValue | null;
  onChange: (v: DateValue | null) => void;
}) {
  const toDate = (s?: string) => (s ? new Date(s.length === 10 ? `${s}T00:00:00` : s) : undefined);
  const toIso = (d: Date) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const [range, setRange] = useState(Boolean(value?.end));

  return (
    <div className="p-2">
      {range ? (
        <Calendar
          mode="range"
          selected={{ from: toDate(value?.start), to: toDate(value?.end) }}
          onSelect={(r) =>
            r?.from && onChange({ start: toIso(r.from), ...(r.to ? { end: toIso(r.to) } : {}) })
          }
          defaultMonth={toDate(value?.start)}
        />
      ) : (
        <Calendar
          mode="single"
          selected={toDate(value?.start)}
          onSelect={(d) => onChange(d ? { start: toIso(d) } : null)}
          defaultMonth={toDate(value?.start)}
        />
      )}
      <div className="mt-2 flex items-center justify-between border-t px-1 pt-2 text-sm">
        <label className="flex items-center gap-2">
          <Switch
            checked={range}
            onCheckedChange={(r) => {
              setRange(r);
              if (!r && value?.end) onChange({ start: value.start });
            }}
          />
          End date
        </label>
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => onChange({ start: toIso(new Date()) })}>
            Today
          </Button>
          <Button variant="ghost" size="sm" onClick={() => onChange(null)}>
            Clear
          </Button>
        </div>
      </div>
    </div>
  );
}

function PersonEditor({
  workspaceId,
  value,
  onChange,
}: {
  workspaceId: string;
  value: string[];
  onChange: (v: string[]) => void;
}) {
  const members = useMembers(workspaceId);
  const [q, setQ] = useState("");
  const list = members.filter((m) => `${m.name} ${m.email}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div>
      <SearchBox value={q} onChange={setQ} placeholder="Search people" />
      <div className="max-h-64 overflow-y-auto p-1">
        {list.map((m) => (
          <button
            type="button"
            key={m.userId}
            onClick={() =>
              onChange(value.includes(m.userId) ? value.filter((x) => x !== m.userId) : [...value, m.userId])
            }
            className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
          >
            <UserAvatar user={m} className="size-5" />
            <span className="flex-1 truncate">{m.name}</span>
            {value.includes(m.userId) && <Check className="size-4" />}
          </button>
        ))}
      </div>
    </div>
  );
}

function RelationEditor({
  prop,
  value,
  ctx,
  onChange,
}: {
  prop: Property;
  value: string[];
  ctx: CellContext;
  onChange: (v: string[]) => void;
}) {
  const targetId = prop.config.databaseId as string;
  const [q, setQ] = useState("");
  const results = useQuery({
    queryKey: ["pick", targetId, q],
    queryFn: () =>
      unwrap(
        api.GET("/api/databases/{databaseId}/pick", {
          params: { path: { databaseId: targetId }, query: { q } },
        }),
      ),
    enabled: Boolean(targetId),
  });
  return (
    <div>
      <SearchBox value={q} onChange={setQ} placeholder="Link a page…" />
      <div className="max-h-64 overflow-y-auto p-1">
        {value.length > 0 && !q && (
          <>
            <p className="px-2 pt-1 pb-1 text-xs text-muted-foreground">Linked</p>
            {value.map((id) => (
              <RelationRow
                key={id}
                title={ctx.linked[id]?.title ?? "…"}
                icon={ctx.linked[id]?.icon ?? null}
                checked
                onClick={() => onChange(value.filter((x) => x !== id))}
              />
            ))}
            <p className="px-2 pt-2 pb-1 text-xs text-muted-foreground">Add more</p>
          </>
        )}
        {results.data
          ?.filter((r) => !value.includes(r.id) || q)
          .map((r) => (
            <RelationRow
              key={r.id}
              title={r.title}
              icon={r.icon}
              checked={value.includes(r.id)}
              onClick={() =>
                onChange(value.includes(r.id) ? value.filter((x) => x !== r.id) : [...value, r.id])
              }
            />
          ))}
        {results.data?.length === 0 && (
          <p className="px-2 py-3 text-sm text-muted-foreground">No pages found.</p>
        )}
      </div>
    </div>
  );
}

function RelationRow({
  title,
  icon,
  checked,
  onClick,
}: {
  title: string;
  icon: string | null;
  checked: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm hover:bg-accent"
    >
      <PageIcon page={{ icon, type: "row" }} />
      <span className="flex-1 truncate">{title || "Untitled"}</span>
      {checked && <Check className="size-4" />}
    </button>
  );
}

export function OpenButton({ onClick, children }: { onClick: () => void; children?: ReactNode }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="flex shrink-0 items-center gap-1 rounded border bg-background px-1.5 py-0.5 text-xs text-muted-foreground opacity-0 shadow-sm group-hover/row:opacity-100 hover:bg-accent pointer-coarse:opacity-100"
    >
      <ExternalLink className="size-3" /> {children ?? "Open"}
    </button>
  );
}
