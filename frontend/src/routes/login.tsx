import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthLayout, GoogleButton } from "@/features/auth/auth-layout";
import { authClient, authFeaturesQuery, loadSession, refreshSession, WEB_URL } from "@/lib/auth-client";
import { isNative } from "@/lib/platform";
import { optionalString } from "@/lib/search-params";

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: optionalString(search.redirect),
  }),
  beforeLoad: async ({ context }) => {
    if (await loadSession(context.queryClient)) throw redirect({ to: "/" });
  },
  component: Login,
});

function Login() {
  const { redirect: to } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const features = useQuery(authFeaturesQuery);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    const { error } = await authClient.signIn.email({
      email: String(form.get("email")),
      password: String(form.get("password")),
    });
    setPending(false);
    if (error) {
      toast.error(
        error.status === 403
          ? "Verify your email first — check your inbox."
          : (error.message ?? "Couldn't sign in"),
      );
      return;
    }
    await refreshSession(qc);
    navigate({ to: to ?? "/" });
  }

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Welcome back to Folio."
      footer={
        <>
          New here?{" "}
          <Link
            to="/signup"
            search={{ redirect: to }}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Create an account
          </Link>
        </>
      }
    >
      {/* Google refuses to sign people in inside an app's web view, so the app offers email only. */}
      {features.data?.google && !isNative && (
        <>
          <Button
            variant="outline"
            className="w-full"
            onClick={() =>
              authClient.signIn.social({ provider: "google", callbackURL: `${WEB_URL}${to ?? "/"}` })
            }
          >
            <GoogleButton label="Continue with Google" />
          </Button>
          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" /> or <div className="h-px flex-1 bg-border" />
          </div>
        </>
      )}
      <form onSubmit={onSubmit} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required autoFocus />
        </div>
        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link to="/forgot-password" className="text-[13px] text-muted-foreground hover:text-primary">
              Forgot password?
            </Link>
          </div>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </div>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </AuthLayout>
  );
}
