import { FileText, Users } from "lucide-react";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";

/**
 * Sign-in, sign-up and password screens: the same framed window as the app.
 * A warm side panel tells you what Folio is; the white card holds the form.
 */
export function AuthLayout({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    // Phones: no card, the form sits straight on the page under the logo, with thumb-sized fields.
    <main className="flex min-h-svh items-center justify-center bg-sidebar px-4 py-10 max-md:items-stretch max-md:px-6 max-md:pt-[calc(env(safe-area-inset-top)+2.5rem)] max-md:pb-[max(env(safe-area-inset-bottom),1.5rem)] sm:px-8">
      <div className="grid w-full max-w-[56rem] md:grid-cols-[1fr_1.1fr] md:rounded-2xl md:border md:border-sidebar-border md:p-1.5 md:shadow-[0_1px_3px_oklch(0.3_0.02_70/0.06)]">
        <aside className="hidden flex-col gap-10 p-8 md:flex">
          <Logo className="text-lg" />
          <div>
            <h2 className="text-[1.65rem] leading-tight font-semibold tracking-tight text-sidebar-accent-foreground">
              Notes, docs and databases in one quiet place.
            </h2>
            <p className="mt-3 max-w-xs text-[14px] leading-relaxed text-muted-foreground">
              Write together in real time, plan work in tables and boards, and find anything by what it means.
            </p>
          </div>
          <MiniPreview />
        </aside>

        <section className="flex flex-col rounded-xl border border-sidebar-border bg-background p-7 shadow-[0_1px_3px_oklch(0.3_0.02_70/0.06)] max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:p-0 max-md:shadow-none sm:p-10 md:shadow-none">
          <Logo className="mb-10 text-xl md:hidden [&_svg]:size-8" />
          <h1 className="text-2xl font-semibold tracking-tight max-md:text-[1.75rem]">{title}</h1>
          {subtitle && (
            <p className="mt-1.5 text-[14px] text-muted-foreground max-md:text-[16px]">{subtitle}</p>
          )}
          <div
            className={[
              "mt-7",
              "[&_[data-slot=label]]:text-[13px] [&_[data-slot=label]]:text-foreground/80",
              "[&_[data-slot=input]]:h-10 [&_[data-slot=input]]:bg-background [&_[data-slot=input]]:px-3",
              "[&_[data-slot=button]]:h-10 [&_[data-slot=button]]:text-[14px]",
              "max-md:[&_[data-slot=label]]:text-[14px]",
              "max-md:[&_[data-slot=input]]:h-[52px] max-md:[&_[data-slot=input]]:rounded-2xl max-md:[&_[data-slot=input]]:bg-card max-md:[&_[data-slot=input]]:px-4 max-md:[&_[data-slot=input]]:text-[17px]",
              "max-md:[&_[data-slot=button]]:h-[52px] max-md:[&_[data-slot=button]]:rounded-2xl max-md:[&_[data-slot=button]]:text-[16px] max-md:[&_[data-slot=button]]:font-semibold",
            ].join(" ")}
          >
            {children}
          </div>
          {footer && (
            <div className="mt-auto pt-8">
              <div className="border-t pt-5 text-[14px] text-muted-foreground max-md:border-0 max-md:text-center max-md:text-[15px]">
                {footer}
              </div>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

/** A small, decorative picture of the app: sidebar on the frame, a page card beside it. */
function MiniPreview() {
  const rows = [
    { icon: "👋", label: "Getting started" },
    { icon: "🚀", label: "Projects", active: true },
    { icon: null, label: "Roadmap", child: true },
    { icon: "✅", label: "Tasks" },
  ];
  return (
    <div
      aria-hidden="true"
      className="mt-auto grid grid-cols-[7.5rem_1fr] gap-1.5 rounded-xl border border-sidebar-border bg-sidebar p-1.5 select-none"
    >
      <div className="space-y-px py-1.5 text-[11px] text-sidebar-foreground">
        <p className="px-2 pb-1 text-[10px] text-muted-foreground">Workspace</p>
        {rows.map((r) => (
          <div
            key={r.label}
            className={[
              "flex h-6 items-center gap-1.5 rounded-md px-2",
              r.child ? "pl-5" : "",
              r.active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "",
            ].join(" ")}
          >
            {r.icon ? (
              <span className="text-[11px] leading-none">{r.icon}</span>
            ) : (
              <FileText className="size-3 text-sidebar-foreground/60" />
            )}
            <span className="truncate">{r.label}</span>
          </div>
        ))}
      </div>
      <div className="rounded-lg border border-sidebar-border bg-background p-3.5">
        <span className="inline-flex h-5 items-center gap-1 rounded-full bg-emerald-500/12 px-2 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
          <Users className="size-2.5" strokeWidth={2.25} /> Workspace
        </span>
        <p className="mt-2 text-[15px] font-semibold tracking-tight">Projects</p>
        <div className="mt-2.5 space-y-1.5">
          <div className="h-1.5 w-11/12 rounded-full bg-muted" />
          <div className="h-1.5 w-4/5 rounded-full bg-muted" />
          <div className="h-1.5 w-3/5 rounded-full bg-muted" />
        </div>
      </div>
    </div>
  );
}

export function GoogleButton({ label }: { label: string }) {
  return (
    <>
      <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
        <path
          fill="#4285F4"
          d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"
        />
        <path
          fill="#34A853"
          d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z"
        />
        <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8l3.7-2.8z" />
        <path
          fill="#EA4335"
          d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z"
        />
      </svg>
      {label}
    </>
  );
}
