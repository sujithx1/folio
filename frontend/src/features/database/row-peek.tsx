import { Link } from "@tanstack/react-router";
import { Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { PageContent } from "@/features/pages/page-content";
import type { SessionUser } from "@/lib/auth-client";
import { useIsPhone } from "@/lib/platform";
import { useRowPeek } from "@/stores/peek";

/**
 * A database row opened without leaving the database: a side panel on a desktop,
 * a sheet from the bottom on a phone.
 */
export function RowPeek({ user }: { user: SessionUser }) {
  const { peek, close } = useRowPeek();
  const phone = useIsPhone();

  const content = peek && (
    <PageContent
      pageId={peek.rowId}
      user={user}
      variant="peek"
      headerExtra={
        <Button asChild variant="ghost" size="sm" className="mr-auto h-7" onClick={close}>
          <Link to="/w/$workspaceId/p/$pageId" params={{ workspaceId: peek.workspaceId, pageId: peek.rowId }}>
            <Maximize2 className="size-3.5" /> Open as page
          </Link>
        </Button>
      }
    />
  );

  if (phone)
    return (
      <Drawer open={Boolean(peek)} onOpenChange={(o) => !o && close()}>
        <DrawerContent className="h-[92svh] bg-background">
          <DrawerTitle className="sr-only">Row</DrawerTitle>
          <DrawerDescription className="sr-only">A row of this database</DrawerDescription>
          {/* Dragging the handle closes the sheet; inside it, a drag scrolls or selects text. */}
          <div data-vaul-no-drag className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {content}
          </div>
        </DrawerContent>
      </Drawer>
    );

  return (
    <Sheet open={Boolean(peek)} onOpenChange={(o) => !o && close()}>
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto p-0 sm:max-w-3xl"
        showCloseButton={false}
      >
        <SheetTitle className="sr-only">Row</SheetTitle>
        {content}
      </SheetContent>
    </Sheet>
  );
}
