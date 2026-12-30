import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { api, unwrap } from "@/api/client";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { WorkspaceIcon } from "@/components/user-avatar";
import { authClient } from "@/lib/auth-client";
import { clearOfflineData } from "@/lib/offline-cache";

export const Route = createFileRoute("/_app/invite/$token")({ component: Invite });

function Invite() {
  const { token } = Route.useParams();
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const preview = useQuery({
    queryKey: ["invite", token],
    queryFn: () => unwrap(api.GET("/api/invitations/{token}", { params: { path: { token } } })),
    retry: false,
  });
  const accept = useMutation({
    mutationFn: () => unwrap(api.POST("/api/invitations/{token}/accept", { params: { path: { token } } })),
    onSuccess: async ({ workspaceId, pageId }) => {
      await qc.invalidateQueries({ queryKey: ["workspaces"] });
      if (pageId) navigate({ to: "/w/$workspaceId/p/$pageId", params: { workspaceId, pageId } });
      else navigate({ to: "/w/$workspaceId", params: { workspaceId } });
    },
    onError: (e) => toast.error(e.message),
  });

  const inv = preview.data;
  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-muted/30 px-4">
      <Logo className="mb-8 text-xl" />
      <div className="w-full max-w-sm rounded-xl border bg-background p-6 text-center shadow-sm">
        {preview.isPending && <p className="text-sm text-muted-foreground">Loading invite…</p>}
        {preview.isError && (
          <>
            <h1 className="text-lg font-semibold">Invite not found</h1>
            <p className="mt-1 text-sm text-muted-foreground">{preview.error.message}</p>
            <Button asChild variant="outline" className="mt-6 w-full">
              <Link to="/">Go to Folio</Link>
            </Button>
          </>
        )}
        {inv && (
          <>
            <WorkspaceIcon
              ws={{ name: inv.workspaceName, icon: inv.workspaceIcon }}
              className="mx-auto size-12 rounded-lg text-2xl"
            />
            <h1 className="mt-4 text-lg font-semibold">
              {inv.pageTitle !== null ? `Open “${inv.pageTitle || "Untitled"}”` : `Join ${inv.workspaceName}`}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {inv.pageTitle !== null
                ? `${inv.inviterName} shared a page from ${inv.workspaceName} with you.`
                : `${inv.inviterName} invited you as a ${inv.role}.`}
            </p>
            {inv.status === "pending" && (
              <Button className="mt-6 w-full" onClick={() => accept.mutate()} disabled={accept.isPending}>
                {accept.isPending ? "Joining…" : "Accept invite"}
              </Button>
            )}
            {inv.status === "accepted" && (
              <Button asChild className="mt-6 w-full">
                <Link to="/w/$workspaceId" params={{ workspaceId: inv.workspaceId }}>
                  Open workspace
                </Link>
              </Button>
            )}
            {inv.status === "expired" && (
              <p className="mt-6 text-sm">This invite has expired. Ask {inv.inviterName} for a new one.</p>
            )}
            {inv.status === "wrong_account" && (
              <div className="mt-6 space-y-3 text-sm">
                <p>
                  This invite is for <b>{inv.email}</b>, but you're signed in as <b>{user.email}</b>.
                </p>
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={async () => {
                    await authClient.signOut();
                    qc.setQueryData(["session"], null);
                    await navigate({ to: "/login", search: { redirect: `/invite/${token}` } });
                    await clearOfflineData(qc);
                  }}
                >
                  Sign in with another account
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
