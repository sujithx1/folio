import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

const COLORS = [
  "bg-rose-500",
  "bg-orange-500",
  "bg-amber-500",
  "bg-emerald-500",
  "bg-teal-500",
  "bg-sky-500",
  "bg-indigo-500",
  "bg-fuchsia-500",
];

const HEX = ["#f43f5e", "#f97316", "#f59e0b", "#10b981", "#14b8a6", "#0ea5e9", "#6366f1", "#d946ef"];

const hash = (id: string) => {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
};

export function colorFor(id: string) {
  return COLORS[hash(id) % COLORS.length];
}

/** The same colour as a hex value, for collaborator cursors. */
export function hexColorFor(id: string) {
  return HEX[hash(id) % HEX.length]!;
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function UserAvatar({
  user,
  className,
}: {
  user: { id?: string; userId?: string; name: string; image?: string | null };
  className?: string;
}) {
  const id = user.id ?? user.userId ?? user.name;
  return (
    <Avatar className={cn("size-6", className)}>
      {user.image && <AvatarImage src={user.image} alt="" />}
      <AvatarFallback className={cn("text-[10px] font-medium text-white", colorFor(id))}>
        {initials(user.name)}
      </AvatarFallback>
    </Avatar>
  );
}

const TINTS = [
  "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
  "bg-sky-500/15 text-sky-800 dark:text-sky-300",
  "bg-amber-500/20 text-amber-800 dark:text-amber-300",
  "bg-rose-500/15 text-rose-800 dark:text-rose-300",
  "bg-teal-500/15 text-teal-800 dark:text-teal-300",
  "bg-orange-500/15 text-orange-800 dark:text-orange-300",
];

/** A workspace's emoji, or two letters of its name on a soft colour picked from the name. */
export function WorkspaceIcon({
  ws,
  className,
}: {
  ws: { name: string; icon?: string | null };
  className?: string;
}) {
  const letters = ws.name.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 2);
  return (
    <span
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold",
        ws.icon ? "bg-muted text-sm" : TINTS[hash(ws.name) % TINTS.length],
        className,
      )}
    >
      {ws.icon || (letters ? letters[0]!.toUpperCase() + letters.slice(1).toLowerCase() : "?")}
    </span>
  );
}
