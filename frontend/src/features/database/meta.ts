import {
  ArrowUpRight,
  AtSign,
  Calendar,
  CheckSquare,
  CircleDot,
  Clock,
  Hash,
  Link,
  List,
  Loader,
  Phone,
  Sigma,
  Text,
  Type,
  UserRound,
  UserRoundPen,
} from "lucide-react";
import type { Property, PropertyType } from "./queries";

export const TYPE_META: Record<PropertyType, { label: string; icon: typeof Text; computed?: boolean }> = {
  title: { label: "Title", icon: Type },
  text: { label: "Text", icon: Text },
  number: { label: "Number", icon: Hash },
  select: { label: "Select", icon: CircleDot },
  multi_select: { label: "Multi-select", icon: List },
  status: { label: "Status", icon: Loader },
  date: { label: "Date", icon: Calendar },
  checkbox: { label: "Checkbox", icon: CheckSquare },
  person: { label: "Person", icon: UserRound },
  url: { label: "URL", icon: Link },
  email: { label: "Email", icon: AtSign },
  phone: { label: "Phone", icon: Phone },
  relation: { label: "Relation", icon: ArrowUpRight },
  rollup: { label: "Rollup", icon: Sigma, computed: true },
  created_time: { label: "Created time", icon: Clock, computed: true },
  created_by: { label: "Created by", icon: UserRound, computed: true },
  last_edited_time: { label: "Last edited time", icon: Clock, computed: true },
  last_edited_by: { label: "Last edited by", icon: UserRoundPen, computed: true },
};

/** Types offered when adding a column, in menu order. */
export const ADDABLE_TYPES: PropertyType[] = [
  "text",
  "number",
  "select",
  "multi_select",
  "status",
  "date",
  "person",
  "checkbox",
  "url",
  "email",
  "phone",
  "relation",
  "rollup",
  "created_time",
  "created_by",
  "last_edited_time",
  "last_edited_by",
];

export const isComputed = (t: PropertyType) => Boolean(TYPE_META[t].computed);

export const OPTION_COLORS: Record<string, { bg: string; dot: string; label: string }> = {
  gray: { bg: "bg-zinc-500/15 text-zinc-700 dark:text-zinc-300", dot: "bg-zinc-400", label: "Gray" },
  brown: { bg: "bg-amber-900/15 text-amber-900 dark:text-amber-200", dot: "bg-amber-700", label: "Brown" },
  orange: {
    bg: "bg-orange-500/15 text-orange-700 dark:text-orange-300",
    dot: "bg-orange-500",
    label: "Orange",
  },
  yellow: {
    bg: "bg-yellow-500/20 text-yellow-800 dark:text-yellow-200",
    dot: "bg-yellow-500",
    label: "Yellow",
  },
  green: {
    bg: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    dot: "bg-emerald-500",
    label: "Green",
  },
  blue: { bg: "bg-sky-500/15 text-sky-700 dark:text-sky-300", dot: "bg-sky-500", label: "Blue" },
  purple: {
    bg: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
    dot: "bg-violet-500",
    label: "Purple",
  },
  pink: { bg: "bg-pink-500/15 text-pink-700 dark:text-pink-300", dot: "bg-pink-500", label: "Pink" },
  red: { bg: "bg-rose-500/15 text-rose-700 dark:text-rose-300", dot: "bg-rose-500", label: "Red" },
};
export const colorClass = (c: string) => OPTION_COLORS[c] ?? OPTION_COLORS.gray!;

type Op = { value: string; label: string; needsValue: boolean };
const EMPTY: Op[] = [
  { value: "is_empty", label: "Is empty", needsValue: false },
  { value: "is_not_empty", label: "Is not empty", needsValue: false },
];

export function operatorsFor(type: PropertyType): Op[] {
  switch (type) {
    case "title":
    case "text":
    case "url":
    case "email":
    case "phone":
      return [
        { value: "contains", label: "Contains", needsValue: true },
        { value: "not_contains", label: "Does not contain", needsValue: true },
        { value: "is", label: "Is", needsValue: true },
        { value: "is_not", label: "Is not", needsValue: true },
        { value: "starts_with", label: "Starts with", needsValue: true },
        { value: "ends_with", label: "Ends with", needsValue: true },
        ...EMPTY,
      ];
    case "number":
      return [
        { value: "eq", label: "=", needsValue: true },
        { value: "neq", label: "≠", needsValue: true },
        { value: "gt", label: ">", needsValue: true },
        { value: "gte", label: "≥", needsValue: true },
        { value: "lt", label: "<", needsValue: true },
        { value: "lte", label: "≤", needsValue: true },
        ...EMPTY,
      ];
    case "select":
    case "status":
      return [
        { value: "is", label: "Is", needsValue: true },
        { value: "is_not", label: "Is not", needsValue: true },
        ...EMPTY,
      ];
    case "multi_select":
    case "person":
    case "relation":
    case "created_by":
    case "last_edited_by":
      return [
        { value: "contains", label: "Contains", needsValue: true },
        { value: "not_contains", label: "Does not contain", needsValue: true },
        ...(type === "created_by" || type === "last_edited_by" ? [] : EMPTY),
      ];
    case "checkbox":
      return [{ value: "is", label: "Is", needsValue: true }];
    case "date":
    case "created_time":
    case "last_edited_time":
      return [
        { value: "is", label: "Is", needsValue: true },
        { value: "before", label: "Is before", needsValue: true },
        { value: "after", label: "Is after", needsValue: true },
        { value: "on_or_before", label: "Is on or before", needsValue: true },
        { value: "on_or_after", label: "Is on or after", needsValue: true },
        { value: "relative", label: "Is within", needsValue: true },
        ...(type === "date" ? EMPTY : []),
      ];
    default:
      return EMPTY;
  }
}

export const RELATIVE_DATES: { value: string; label: string }[] = [
  { value: "today", label: "Today" },
  { value: "past_week", label: "The past week" },
  { value: "next_week", label: "The next week" },
  { value: "past_month", label: "The past month" },
  { value: "next_month", label: "The next month" },
  { value: "overdue", label: "Overdue (before today)" },
];

export const ROLLUP_FNS: { value: string; label: string }[] = [
  { value: "count", label: "Count all" },
  { value: "count_values", label: "Count values" },
  { value: "sum", label: "Sum" },
  { value: "average", label: "Average" },
  { value: "min", label: "Min" },
  { value: "max", label: "Max" },
  { value: "percent_checked", label: "Percent checked" },
  { value: "percent_done", label: "Percent done (status)" },
  { value: "earliest", label: "Earliest date" },
  { value: "latest", label: "Latest date" },
  { value: "show_original", label: "Show titles" },
];

export const NUMBER_FORMATS: { value: string; label: string }[] = [
  { value: "number", label: "Number" },
  { value: "comma", label: "Number with commas" },
  { value: "percent", label: "Percent" },
  { value: "dollar", label: "US dollar" },
  { value: "euro", label: "Euro" },
  { value: "pound", label: "Pound" },
  { value: "rupee", label: "Rupee" },
  { value: "yen", label: "Yen" },
];

export function formatNumber(n: unknown, format = "number") {
  if (typeof n !== "number" || !Number.isFinite(n)) return "";
  const currency: Record<string, string> = {
    dollar: "USD",
    euro: "EUR",
    pound: "GBP",
    rupee: "INR",
    yen: "JPY",
  };
  if (currency[format])
    return new Intl.NumberFormat(undefined, { style: "currency", currency: currency[format] }).format(n);
  if (format === "percent") return `${n}%`;
  if (format === "comma") return new Intl.NumberFormat().format(n);
  return String(n);
}

export function formatDate(v: unknown) {
  const d = v as { start?: string; end?: string; time?: boolean } | null;
  if (!d?.start) return "";
  const fmt = (s: string) =>
    new Date(s.length === 10 ? `${s}T00:00:00` : s).toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      ...(d.time ? { hour: "numeric", minute: "2-digit" } : {}),
    });
  return d.end ? `${fmt(d.start)} → ${fmt(d.end)}` : fmt(d.start);
}

/** Text used to show and search a cell, whatever its type. */
export function cellText(p: Property, row: { title: string; properties: Record<string, unknown> }) {
  const v = p.type === "title" ? row.title : row.properties[p.id];
  if (p.type === "number") return formatNumber(v, p.config.format as string);
  if (p.type === "date") return formatDate(v);
  return typeof v === "string" ? v : "";
}
