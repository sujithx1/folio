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

export const Route = createFileRoute("/signup")({
  validateSearch: (search: Record<string, unknown>): { redirect?: string } => ({
    redirect: optionalString(search.redirect),
  }),
  beforeLoad: async ({ context }) => {
    if (await loadSession(context.queryClient)) throw redirect({ to: "/" });
  },
  component: Signup,
});

function Signup() {
  const { redirect: to } = Route.useSearch();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const features = useQuery(authFeaturesQuery);
  const [pending, setPending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const email = String(form.get("email"));
    setPending(true);
    const { error } = await authClient.signUp.email({
      name: String(form.get("name")),
      email,
      password: String(form.get("password")),
      callbackURL: `${WEB_URL}${to ?? "/"}`,
    });
    setPending(false);
    if (error) {
      toast.error(error.message ?? "Couldn't create your account");
      return;
    }
    if (features.data?.emailVerificationRequired) {
      setSentTo(email);
      return;
    }
    await refreshSession(qc);
    navigate({ to: to ?? "/" });
  }

  if (sentTo) {
    return (
      <AuthLayout
        title="Check your email"
        subtitle={
          <>
            We sent a verification link to <b>{sentTo}</b>.
          </>
        }
      >
        <p className="text-sm text-muted-foreground">Open the link to finish creating your account.</p>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Folio is free. No card, no trial."
      footer={
        <>
          Already have an account?{" "}
          <Link
            to="/login"
            search={{ redirect: to }}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            Sign in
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
            <GoogleButton label="Sign up with Google" />
          </Button>
          <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
            <div className="h-px flex-1 bg-border" /> or <div className="h-px flex-1 bg-border" />
          </div>
        </>
      )}
      <form onSubmit={onSubmit} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="name">Name</Label>
          <Input id="name" name="name" autoComplete="name" required autoFocus />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
          <p className="text-xs text-muted-foreground">At least 8 characters.</p>
        </div>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Creating account…" : "Create account"}
        </Button>
      </form>
    </AuthLayout>
  );
}
