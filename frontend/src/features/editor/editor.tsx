import "@blocknote/core/fonts/inter.css";
import "@blocknote/shadcn/style.css";
import { filterSuggestionItems, insertOrUpdateBlockForSlashMenu } from "@blocknote/core";
import { CollaborationExtension } from "@blocknote/core/yjs";
import {
  FormattingToolbarController,
  getDefaultReactSlashMenuItems,
  SuggestionMenuController,
  useCreateBlockNote,
} from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import { useQueryClient } from "@tanstack/react-query";
import { Calendar, FileText, Lightbulb, Table2 } from "lucide-react";
import { forwardRef, useEffect, useImperativeHandle } from "react";
import { toast } from "sonner";
import { api, unwrap } from "@/api/client";
import { useTheme } from "@/components/theme";
import { UserAvatar } from "@/components/user-avatar";
import { PageIcon } from "@/features/pages/page-tree";
import { pageKeys } from "@/features/pages/queries";
import { membersQuery } from "@/features/workspace/queries";
import { useIsPhone } from "@/lib/platform";
import { useActiveEditor } from "@/stores/editor";
import { usePendingImport } from "@/stores/imports";
import { type FolioEditor, schema } from "./blocks";
import { syntaxHighlighting } from "./highlighter";
import { pasteHandler } from "./paste";
import { EditorToolbar } from "./toolbar";
import { type CollabState, FRAGMENT } from "./use-collab-doc";

export type EditorHandle = { focusStart: () => void };

type Props = {
  collab: CollabState;
  user: { name: string; color: string };
  editable: boolean;
  pageId: string;
  workspaceId: string;
};

/** The block editor for a page, bound to its live Yjs document. */
export const PageEditor = forwardRef<EditorHandle, Props>(function PageEditor(
  { collab, user, editable, pageId, workspaceId },
  ref,
) {
  const { resolvedTheme } = useTheme();
  const qc = useQueryClient();
  const phone = useIsPhone();

  const editor = useCreateBlockNote(
    {
      schema,
      extensions: [
        CollaborationExtension({
          fragment: collab.doc.getXmlFragment(FRAGMENT),
          user,
          provider: collab.provider,
          showCursorLabels: "activity",
        }),
        syntaxHighlighting(),
      ],
      tables: { headers: true, cellBackgroundColor: true, cellTextColor: true },
      pasteHandler,
      // File uploads are on hold: images, video and files are added by link only.
      uploadFile: undefined,
    },
    [collab.doc],
  );

  // Let the page menu and comments panel reach this editor, and load a pending Markdown import.
  useEffect(() => {
    useActiveEditor.getState().set(pageId, editor);
    const md = usePendingImport.getState().take(pageId);
    if (md !== null) {
      const blocks = editor.tryParseMarkdownToBlocks(md);
      if (blocks.length) editor.replaceBlocks(editor.document, blocks);
    }
    return () => useActiveEditor.getState().set(pageId, null);
  }, [editor, pageId]);

  const mentionItems = async (query: string) => {
    const q = query.toLowerCase();
    const members = await qc.ensureQueryData(membersQuery(workspaceId)).catch(() => []);
    const pagesFound = q
      ? await unwrap(
          api.GET("/api/workspaces/{workspaceId}/search", {
            params: { path: { workspaceId }, query: { q, limit: 6 } },
          }),
        ).catch(() => [])
      : [];
    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const day = (n: number) => {
      const d = new Date();
      d.setDate(d.getDate() + n);
      return iso(d);
    };
    const dates = [
      { label: "Today", id: day(0) },
      { label: "Tomorrow", id: day(1) },
      { label: "Next week", id: day(7) },
    ].filter((d) => !q || d.label.toLowerCase().includes(q) || d.id.includes(q));
    const insert = (props: { kind: "user" | "page" | "date"; id: string; label: string }) =>
      editor.insertInlineContent([{ type: "mention", props: { ...props, workspaceId } }, " "]);
    return [
      ...members
        .filter((m) => !q || m.name.toLowerCase().includes(q) || m.email.toLowerCase().includes(q))
        .slice(0, 6)
        .map((m) => ({
          title: m.name,
          subtext: m.email,
          group: "People",
          icon: <UserAvatar user={m} className="size-5" />,
          onItemClick: () => insert({ kind: "user", id: m.userId, label: m.name }),
        })),
      ...pagesFound
        .filter((p) => p.id !== pageId)
        .map((p) => ({
          title: p.title || "Untitled",
          subtext: p.parentTitle ? `in ${p.parentTitle}` : undefined,
          group: "Link to page",
          icon: <PageIcon page={p} />,
          onItemClick: () => insert({ kind: "page", id: p.id, label: p.title }),
        })),
      ...dates.map((d) => ({
        title: d.label,
        subtext: d.id,
        group: "Date",
        icon: <Calendar size={16} />,
        onItemClick: () => insert({ kind: "date", id: d.id, label: d.label }),
      })),
    ];
  };

  useImperativeHandle(ref, () => ({
    focusStart: () => {
      const first = editor.document[0];
      if (first) editor.setTextCursorPosition(first, "start");
      editor.focus();
    },
  }));

  const createSubPage = async (ed: FolioEditor) => {
    try {
      const { id } = await unwrap(api.POST("/api/pages", { body: { workspaceId, parentId: pageId } }));
      insertOrUpdateBlockForSlashMenu(ed, { type: "subpage", props: { pageId: id, workspaceId } });
      qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const createDatabase = async (ed: FolioEditor) => {
    try {
      const { id } = await unwrap(
        api.POST("/api/pages", { body: { workspaceId, parentId: pageId, type: "database" } }),
      );
      insertOrUpdateBlockForSlashMenu(ed, { type: "database", props: { databaseId: id } });
      qc.invalidateQueries({ queryKey: pageKeys.all(workspaceId) });
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const slashItems = (ed: FolioEditor) => [
    ...getDefaultReactSlashMenuItems(ed),
    {
      title: "Page",
      subtext: "Add a sub-page inside this page",
      aliases: ["page", "subpage", "new page"],
      group: "Basic blocks",
      icon: <FileText size={18} />,
      onItemClick: () => void createSubPage(ed),
    },
    {
      title: "Database",
      subtext: "A table, board, calendar or gallery inside this page",
      aliases: ["database", "db", "table view", "board", "kanban", "calendar", "gallery"],
      group: "Basic blocks",
      icon: <Table2 size={18} />,
      onItemClick: () => void createDatabase(ed),
    },
    {
      title: "Callout",
      subtext: "Make writing stand out",
      aliases: ["callout", "note", "tip", "info"],
      group: "Basic blocks",
      icon: <Lightbulb size={18} />,
      onItemClick: () => insertOrUpdateBlockForSlashMenu(ed, { type: "callout" }),
    },
  ];

  return (
    <BlockNoteView
      editor={editor}
      editable={editable}
      theme={resolvedTheme}
      slashMenu={false}
      formattingToolbar={false}
      // The block handle appears on hover, which a touch screen doesn't have.
      sideMenu={!phone}
      className="folio-editor"
    >
      <FormattingToolbarController formattingToolbar={EditorToolbar} />
      <SuggestionMenuController
        triggerCharacter="/"
        getItems={async (query) => filterSuggestionItems(slashItems(editor), query)}
      />
      <SuggestionMenuController triggerCharacter="@" getItems={mentionItems} />
    </BlockNoteView>
  );
});
