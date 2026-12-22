import type { QueryClient } from "@tanstack/react-query";
import { createRootRouteWithContext, Link, Outlet, useRouter } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: () => <Outlet />,
  notFoundComponent: () => (
    <Centered title="Page not found" body="This link doesn't go anywhere.">
      <Button asChild variant="outline">
        <Link to="/">Back to Folio</Link>
      </Button>
    </Centered>
  ),
  errorComponent: ({ error: err }) => {
    const error = err as Error;
    const router = useRouter();
    return (
      <Centered title="Something went wrong" body={error.message}>
        <Button variant="outline" onClick={() => router.invalidate()}>
          Try again
        </Button>
      </Centered>
    );
  },
});

function Centered({ title, body, children }: { title: string; body: string; children: React.ReactNode }) {
  return (
    <main className="grid min-h-svh place-items-center p-6 text-center">
      <div>
        <h1 className="text-lg font-semibold">{title}</h1>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">{body}</p>
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
