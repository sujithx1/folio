import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { haptic } from "@/lib/platform";
import { cn } from "@/lib/utils";

export type SheetAction = {
  icon: LucideIcon;
  label: string;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** Shown at the right edge: a value, a check mark, a switch. */
  trailing?: ReactNode;
  /** Don't close the sheet after the tap (for switches). */
  keepOpen?: boolean;
};

/** A card of rows, the way grouped lists look on a phone. */
export function ListGroup({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl bg-card shadow-[0_0_0_1px_var(--border)] [&>*+*]:border-t [&>*+*]:border-border/70",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function ListRow({
  icon: Icon,
  label,
  onClick,
  destructive,
  disabled,
  trailing,
}: {
  icon?: LucideIcon;
  label: ReactNode;
  onClick?: () => void;
  destructive?: boolean;
  disabled?: boolean;
  trailing?: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-h-[52px] w-full items-center gap-3.5 px-4 text-left text-[16px] transition-colors active:bg-foreground/[0.06] disabled:opacity-40",
        destructive && "text-destructive",
      )}
    >
      {Icon && (
        <Icon
          className={cn("size-[21px] shrink-0", destructive ? "text-destructive" : "text-foreground/60")}
          strokeWidth={1.75}
        />
      )}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {trailing}
    </button>
  );
}

/**
 * A menu for phones: a sheet from the bottom with big rows.
 * `quick` actions sit on top as a row of tiles; `groups` follow as cards of rows.
 */
export function ActionSheet({
  open,
  onOpenChange,
  title,
  description,
  header,
  quick,
  groups,
  footer,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** Replaces the plain title at the top (the title is still read out by screen readers). */
  header?: ReactNode;
  quick?: SheetAction[];
  groups: SheetAction[][];
  footer?: ReactNode;
}) {
  const run = (a: SheetAction) => {
    haptic.tap();
    if (a.keepOpen) return a.onSelect();
    onOpenChange(false);
    // Let the sheet start closing first, so whatever opens next isn't fighting it for focus.
    setTimeout(a.onSelect, 140);
  };

  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent>
        <div className="overflow-y-auto overscroll-contain px-4 pt-3 pb-[max(env(safe-area-inset-bottom),1rem)]">
          {header ? (
            <>
              <DrawerTitle className="sr-only">{title}</DrawerTitle>
              {header}
            </>
          ) : (
            <DrawerTitle className="px-1 pb-1">{title}</DrawerTitle>
          )}
          {description ? (
            <DrawerDescription className={cn("px-1", header && "sr-only")}>{description}</DrawerDescription>
          ) : (
            <DrawerDescription className="sr-only">{title}</DrawerDescription>
          )}

          {quick && quick.length > 0 && (
            <div className="mt-3 grid auto-cols-fr grid-flow-col gap-2">
              {quick.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  disabled={a.disabled}
                  onClick={() => run(a)}
                  className="flex h-[68px] flex-col items-center justify-center gap-1.5 rounded-2xl bg-card text-[12.5px] font-medium shadow-[0_0_0_1px_var(--border)] transition-transform active:scale-[0.96] disabled:opacity-40"
                >
                  {a.trailing ?? <a.icon className="size-[22px] text-foreground/70" strokeWidth={1.75} />}
                  <span className="max-w-full truncate px-1">{a.label}</span>
                </button>
              ))}
            </div>
          )}

          {groups
            .filter((g) => g.length > 0)
            .map((group) => (
              <ListGroup key={group.map((a) => a.label).join("|")} className="mt-3">
                {group.map((a) => (
                  <ListRow
                    key={a.label}
                    icon={a.icon}
                    label={a.label}
                    destructive={a.destructive}
                    disabled={a.disabled}
                    trailing={a.trailing}
                    onClick={() => run(a)}
                  />
                ))}
              </ListGroup>
            ))}
          {footer}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
