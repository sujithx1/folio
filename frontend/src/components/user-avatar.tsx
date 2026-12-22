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

export function WorkspaceIcon({
  ws,
  className,
}: {
  ws: { name: string; icon?: string | null };
  className?: string;
}) {
  return (
    <span
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded bg-muted text-xs font-semibold",
        className,
      )}
    >
      {ws.icon || ws.name.slice(0, 1).toUpperCase()}
    </span>
  );
}
