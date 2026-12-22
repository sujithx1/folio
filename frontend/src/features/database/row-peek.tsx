import { Link } from "@tanstack/react-router";
import { Maximize2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { PageContent } from "@/features/pages/page-content";
import type { SessionUser } from "@/lib/auth-client";
import { useRowPeek } from "@/stores/peek";

/** A database row opened in a side panel, without leaving the database. */
export function RowPeek({ user }: { user: SessionUser }) {
  const { peek, close } = useRowPeek();
  return (
    <Sheet open={Boolean(peek)} onOpenChange={(o) => !o && close()}>
      <SheetContent
        side="right"
        className="w-full gap-0 overflow-y-auto p-0 sm:max-w-3xl"
        showCloseButton={false}
      >
        <SheetTitle className="sr-only">Row</SheetTitle>
        {peek && (
          <PageContent
            pageId={peek.rowId}
            user={user}
            variant="peek"
            headerExtra={
              <Button asChild variant="ghost" size="sm" className="mr-auto h-7" onClick={close}>
                <Link
                  to="/w/$workspaceId/p/$pageId"
                  params={{ workspaceId: peek.workspaceId, pageId: peek.rowId }}
                >
                  <Maximize2 className="size-3.5" /> Open as page
                </Link>
              </Button>
            }
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
