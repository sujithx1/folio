import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { FileText, LayoutTemplate, Sheet, Upload } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import { api, unwrap } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SidebarItem } from "@/features/shell/sidebar";
import { usePendingImport } from "@/stores/imports";
import { PageIcon } from "./page-tree";
import { pageKeys } from "./queries";

/** Import a Markdown file as a page, or a CSV file as a database. Files are read in the browser. */
type ItemProps = {
  workspaceId: string;
  privateOnly: boolean;
  /** Draws the button that opens the dialog, in place of the sidebar row (the phone home screen). */
  trigger?: (open: () => void) => ReactNode;
};

export function ImportItem({ workspaceId, privateOnly, trigger }: ItemProps) {
  const [open, setOpen] = useState(false);
  const mdRef = useRef<HTMLInputElement>(null);
  const csvRef = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);

  const go = (pageId: string) => {
    qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) });
    setOpen(false);
    navigate({ to: "/w/$workspaceId/p/$pageId", params: { workspaceId, pageId } });
  };

  const importMarkdown = async (file: File) => {
    if (file.size > 5_000_000) return toast.error("That file is over 5 MB.");
    setBusy(true);
    try {
      let text = await file.text();
      // Use a leading "# Heading" as the title and drop it from the body.
      const m = text.match(/^\s*#\s+(.+)\n/);
      const title = m ? m[1]!.trim() : file.name.replace(/\.(md|markdown|txt)$/i, "");
      if (m) text = text.slice(m[0].length);
      const { id } = await unwrap(
        api.POST("/api/pages", { body: { workspaceId, title, isPrivate: privateOnly } }),
      );
      usePendingImport.getState().add(id, text);
      toast.success(`Imported “${title}”`);
      go(id);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const importCsv = async (file: File) => {
    if (file.size > 20_000_000) return toast.error("That file is over 20 MB.");
    setBusy(true);
    try {
      const csv = await file.text();
      const title = file.name.replace(/\.csv$/i, "");
      const r = await unwrap(
        api.POST("/api/workspaces/{workspaceId}/import/csv", {
          params: { path: { workspaceId } },
          body: { title, csv, isPrivate: privateOnly },
        }),
      );
      toast.success(`Imported ${r.rows} rows into “${title}”`);
      go(r.id);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {trigger ? (
        trigger(() => setOpen(true))
      ) : (
        <SidebarItem icon={Upload} label="Import" onClick={() => setOpen(true)} />
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>Import</DialogTitle>
          <DialogDescription>
            Bring in notes or spreadsheets. Images in imported files are kept as links.
          </DialogDescription>
          <div className="grid gap-2">
            <Button
              variant="outline"
              className="h-auto justify-start gap-3 py-3"
              disabled={busy}
              onClick={() => mdRef.current?.click()}
            >
              <FileText className="size-5" />
              <span className="text-left">
                <span className="block font-medium">Markdown or text</span>
                <span className="block text-xs text-muted-foreground">A .md or .txt file becomes a page</span>
              </span>
            </Button>
            <Button
              variant="outline"
              className="h-auto justify-start gap-3 py-3"
              disabled={busy}
              onClick={() => csvRef.current?.click()}
            >
              <Sheet className="size-5" />
              <span className="text-left">
                <span className="block font-medium">CSV</span>
                <span className="block text-xs text-muted-foreground">
                  A spreadsheet becomes a database; column types are detected
                </span>
              </span>
            </Button>
          </div>
          <input
            ref={mdRef}
            type="file"
            accept=".md,.markdown,.txt,text/markdown,text/plain"
            hidden
            onChange={(e) => e.target.files?.[0] && importMarkdown(e.target.files[0])}
          />
          <input
            ref={csvRef}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => e.target.files?.[0] && importCsv(e.target.files[0])}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Pages marked as templates; picking one creates a fresh copy. */
export function TemplatesItem({ workspaceId, privateOnly, trigger }: ItemProps) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const qc = useQueryClient();
  const templates = useQuery({
    queryKey: ["templates", workspaceId],
    queryFn: () =>
      unwrap(api.GET("/api/workspaces/{workspaceId}/templates", { params: { path: { workspaceId } } })),
    enabled: open,
  });
  const use = useMutation({
    mutationFn: (pageId: string) =>
      unwrap(
        api.POST("/api/pages/{pageId}/use-template", {
          params: { path: { pageId } },
          body: { isPrivate: privateOnly },
        }),
      ),
    onSuccess: ({ id }) => {
      qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) });
      setOpen(false);
      navigate({ to: "/w/$workspaceId/p/$pageId", params: { workspaceId, pageId: id } });
    },
    onError: (e) => toast.error(e.message),
  });
  return (
    <>
      {trigger ? (
        trigger(() => setOpen(true))
      ) : (
        <SidebarItem icon={LayoutTemplate} label="Templates" onClick={() => setOpen(true)} />
      )}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogTitle>New page from a template</DialogTitle>
          <DialogDescription>Make any page a template from its ••• menu.</DialogDescription>
          <div className="grid max-h-80 gap-1 overflow-y-auto">
            {templates.data?.length === 0 && (
              <p className="py-6 text-center text-sm text-muted-foreground">No templates yet.</p>
            )}
            {templates.data?.map((t) => (
              <button
                type="button"
                key={t.id}
                disabled={use.isPending}
                onClick={() => use.mutate(t.id)}
                className="flex items-center gap-2 rounded-md px-2 py-2 text-left text-sm hover:bg-accent"
              >
                <PageIcon page={t} />
                <span className="flex-1 truncate">{t.title || "Untitled"}</span>
                <span className="text-xs text-muted-foreground">Use</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
