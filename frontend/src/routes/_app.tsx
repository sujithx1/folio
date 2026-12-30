import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { loadSession } from "@/lib/auth-client";

/** Everything under this layout needs a signed-in user. */
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    const session = await loadSession(context.queryClient);
    if (!session) throw redirect({ to: "/login", search: { redirect: location.href } });
    return { user: session.user };
  },
  component: () => <Outlet />,
});
