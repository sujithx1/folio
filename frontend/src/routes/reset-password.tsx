import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { AuthLayout } from "@/features/auth/auth-layout";
import { authClient } from "@/lib/auth-client";
import { optionalString } from "@/lib/search-params";

export const Route = createFileRoute("/reset-password")({
  validateSearch: (search: Record<string, unknown>): { token?: string; error?: string } => ({
    token: optionalString(search.token),
    error: optionalString(search.error),
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const { token, error } = Route.useSearch();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  if (!token || error) {
    return (
      <AuthLayout title="Link expired" subtitle="This reset link is invalid or has expired.">
        <Button asChild className="w-full">
          <Link to="/forgot-password">Request a new link</Link>
        </Button>
      </AuthLayout>
    );
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    const { error } = await authClient.resetPassword({
      token: token!,
      newPassword: String(new FormData(e.currentTarget).get("password")),
    });
    setPending(false);
    if (error) {
      toast.error(error.message ?? "Couldn't reset your password");
      return;
    }
    toast.success("Password updated. Sign in with your new password.");
    navigate({ to: "/login" });
  }

  return (
    <AuthLayout title="Choose a new password">
      <form onSubmit={onSubmit} className="grid gap-4">
        <div className="grid gap-2">
          <Label htmlFor="password">New password</Label>
          <Input
            id="password"
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
            autoFocus
          />
        </div>
        <Button type="submit" disabled={pending} className="w-full">
          {pending ? "Saving…" : "Set new password"}
        </Button>
      </form>
    </AuthLayout>
  );
}
