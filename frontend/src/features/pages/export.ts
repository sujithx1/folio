import { api, unwrap } from "@/api/client";
import { cellText, formatDate } from "@/features/database/meta";
import type { Database, Property, Row } from "@/features/database/queries";
import type { FolioEditor } from "@/features/editor/blocks";

function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const safeName = (title: string) => (title || "Untitled").replace(/[\\/:*?"<>|]+/g, "-").slice(0, 100);

export function exportMarkdown(editor: FolioEditor, title: string) {
  const md = `# ${title || "Untitled"}\n\n${editor.blocksToMarkdownLossy(editor.document)}`;
  download(`${safeName(title)}.md`, md, "text/markdown;charset=utf-8");
}

export function exportHtml(editor: FolioEditor, title: string) {
  const body = editor.blocksToFullHTML(editor.document);
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${title.replace(/</g, "&lt;")}</title>
<style>body{font-family:system-ui,sans-serif;max-width:720px;margin:48px auto;padding:0 24px;line-height:1.6;color:#191919}img{max-width:100%}table{border-collapse:collapse}td,th{border:1px solid #ddd;padding:4px 8px}</style>
</head><body><h1>${title.replace(/</g, "&lt;") || "Untitled"}</h1>${body}</body></html>`;
  download(`${safeName(title)}.html`, html, "text/html;charset=utf-8");
}

/** Prints just the page; the browser's print dialog can save it as PDF. */
export function printPage() {
  document.documentElement.classList.add("folio-printing");
  window.print();
  setTimeout(() => document.documentElement.classList.remove("folio-printing"), 500);
}

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Exports every row of a database as CSV, with readable values. */
export async function exportCsv(databaseId: string) {
  const db = (await unwrap(
    api.GET("/api/databases/{databaseId}", { params: { path: { databaseId } } }),
  )) as unknown as Database;
  const { rows, linked } = (await unwrap(
    api.POST("/api/databases/{databaseId}/query", {
      params: { path: { databaseId } },
      body: { limit: 1000, offset: 0 },
    }),
  )) as { rows: Row[]; linked: Record<string, { title: string }> };
  const members = await unwrap(
    api.GET("/api/workspaces/{workspaceId}/members", { params: { path: { workspaceId: db.workspaceId } } }),
  );
  const name = (id: string) => members.find((m) => m.userId === id)?.name ?? "";

  const value = (p: Property, r: Row): string => {
    const v = r.properties[p.id];
    const opts = (p.config.options as { id: string; name: string }[] | undefined) ?? [];
    switch (p.type) {
      case "select":
      case "status":
        return opts.find((o) => o.id === v)?.name ?? "";
      case "multi_select":
        return ((v as string[]) ?? []).map((id) => opts.find((o) => o.id === id)?.name ?? "").join(", ");
      case "person":
        return ((v as string[]) ?? []).map(name).join(", ");
      case "relation":
        return ((v as string[]) ?? []).map((id) => linked[id]?.title ?? "").join(", ");
      case "checkbox":
        return v === true ? "Yes" : "No";
      case "created_by":
        return name(r.createdBy);
      case "last_edited_by":
        return r.updatedBy ? name(r.updatedBy) : "";
      case "created_time":
        return formatDate({ start: r.createdAt, time: true });
      case "last_edited_time":
        return formatDate({ start: r.updatedAt, time: true });
      case "rollup":
        return v === null || v === undefined ? "" : String(v);
      default:
        return cellText(p, r);
    }
  };
  const lines = [
    db.properties.map((p) => csvCell(p.name)).join(","),
    ...rows.map((r) => db.properties.map((p) => csvCell(value(p, r))).join(",")),
  ];
  download(`${safeName(db.title)}.csv`, `\uFEFF${lines.join("\n")}`, "text/csv;charset=utf-8");
}
