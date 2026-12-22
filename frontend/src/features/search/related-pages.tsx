import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { api, unwrap } from "@/api/client";
import { PageIcon } from "@/features/pages/page-tree";

/** Pages similar in meaning to this one, found with the local embeddings. */
export function RelatedPages({ pageId, workspaceId }: { pageId: string; workspaceId: string }) {
  const { data } = useQuery({
    queryKey: ["related", pageId],
    queryFn: () => unwrap(api.GET("/api/pages/{pageId}/related", { params: { path: { pageId } } })),
    staleTime: 5 * 60_000,
  });
  if (!data?.length) return null;
  return (
    <section className="mt-16 border-t pt-4">
      <h2 className="text-xs font-medium text-muted-foreground">Related pages</h2>
      <ul className="mt-2 grid gap-0.5">
        {data.map((p) => (
          <li key={p.id}>
            <Link
              to="/w/$workspaceId/p/$pageId"
              params={{ workspaceId, pageId: p.id }}
              className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-accent"
            >
              <PageIcon page={p} />
              <span className="truncate">{p.title || "Untitled"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
