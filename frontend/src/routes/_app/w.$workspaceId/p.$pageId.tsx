import { createFileRoute, Link } from "@tanstack/react-router";
import { ApiError } from "@/api/client";
import { Button } from "@/components/ui/button";
import { PageContent } from "@/features/pages/page-content";
import { pageQuery } from "@/features/pages/queries";
import { ensureCached, notSavedOffline } from "@/lib/offline-cache";
import { useTree } from "@/stores/tree";

export const Route = createFileRoute("/_app/w/$workspaceId/p/$pageId")({
  loader: async ({ context, params }) => {
    const page = await ensureCached(context.queryClient, pageQuery(params.pageId), notSavedOffline("page"));
    // Open the sidebar down to this page.
    useTree.getState().expand(page.breadcrumbs.slice(0, -1).map((c) => c.id));
    return null;
  },
  component: PageRoute,
  errorComponent: ({ error: err }) => {
    const error = err as Error;
    const { workspaceId } = Route.useParams();
    const missing = error instanceof ApiError && (error.status === 404 || error.status === 400);
    return (
      <div className="grid h-full place-items-center p-6 text-center">
        <div>
          <h1 className="text-lg font-semibold">
            {missing ? "This page doesn't exist" : "Couldn't load this page"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {missing ? "It may have been deleted, or you don't have access." : error.message}
          </p>
          <Button asChild variant="outline" className="mt-6">
            <Link to="/w/$workspaceId" params={{ workspaceId }}>
              Back to workspace
            </Link>
          </Button>
        </div>
      </div>
    );
  },
});

function PageRoute() {
  const { pageId } = Route.useParams();
  const { user } = Route.useRouteContext();
  return <PageContent pageId={pageId} user={user} />;
}
