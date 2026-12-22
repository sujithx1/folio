import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";
import { Logo } from "@/components/logo";
import { EmojiPicker } from "@/components/pickers/emoji-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreateWorkspace } from "@/features/workspace/queries";

export const Route = createFileRoute("/_app/onboarding")({ component: Onboarding });

function Onboarding() {
  const { user } = Route.useRouteContext();
  const navigate = useNavigate();
  const create = useCreateWorkspace();
  const [icon, setIcon] = useState<string | null>("🏠");
  const [name, setName] = useState(`${user.name.split(" ")[0]}'s workspace`);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    try {
      const ws = await create.mutateAsync({ name, icon });
      navigate({ to: "/w/$workspaceId", params: { workspaceId: ws.id } });
    } catch (err) {
      toast.error((err as Error).message);
    }
  }

  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-muted/30 px-4">
      <Logo className="mb-8 text-xl" />
      <form onSubmit={onSubmit} className="w-full max-w-sm rounded-xl border bg-background p-6 shadow-sm">
        <h1 className="text-lg font-semibold">Create a workspace</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A home for your pages and databases. You can invite people later.
        </p>
        <div className="mt-6 grid gap-2">
          <Label htmlFor="ws-name">Workspace name</Label>
          <div className="flex gap-2">
            <EmojiPicker value={icon} onChange={setIcon}>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0 text-lg"
                aria-label="Choose icon"
              >
                {icon ?? "＋"}
              </Button>
            </EmojiPicker>
            <Input
              id="ws-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={80}
              autoFocus
            />
          </div>
        </div>
        <Button type="submit" className="mt-6 w-full" disabled={create.isPending || !name.trim()}>
          {create.isPending ? "Creating…" : "Continue"}
        </Button>
      </form>
    </main>
  );
}
