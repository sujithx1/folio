import { cn } from "@/lib/utils";

export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2 font-semibold tracking-tight", className)}>
      <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
        <rect x="3" y="2.5" width="15" height="19" rx="2.5" className="fill-foreground" />
        <path
          d="M7 7.5h7M7 11h7M7 14.5h4"
          className="stroke-background"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <path
          d="M18 6.5h1.5A1.5 1.5 0 0 1 21 8v12a2.5 2.5 0 0 1-2.5 2.5H8"
          className="stroke-foreground"
          strokeWidth="1.6"
          fill="none"
        />
      </svg>
      Folio
    </span>
  );
}
