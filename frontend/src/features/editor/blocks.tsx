import {
  BlockNoteSchema,
  createCodeBlockSpec,
  defaultBlockSpecs,
  defaultInlineContentSpecs,
} from "@blocknote/core";
import { createReactBlockSpec, createReactInlineContentSpec } from "@blocknote/react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Calendar, FileText, Table2 } from "lucide-react";
import { EmojiPicker } from "@/components/pickers/emoji-picker";
import { DatabaseView } from "@/features/database/database-view";
import { pageQuery } from "@/features/pages/queries";
import { usePublicShare } from "@/features/sharing/public-context";
import { PublicDatabase, publicPageQuery } from "@/features/sharing/public-database";
import { CODE_LANGUAGES, DEFAULT_CODE_LANGUAGE } from "./code-languages";

const CALLOUT_COLORS: Record<string, string> = {
  gray: "bg-muted",
  blue: "bg-sky-500/10",
  green: "bg-emerald-500/10",
  yellow: "bg-amber-500/10",
  red: "bg-rose-500/10",
  purple: "bg-violet-500/10",
};

/** A highlighted box with an emoji, for tips and notes. */
export const Callout = createReactBlockSpec(
  {
    type: "callout",
    propSchema: {
      emoji: { default: "💡" },
      tone: { default: "gray", values: Object.keys(CALLOUT_COLORS) },
    },
    content: "inline",
  },
  {
    render: ({ block, editor, contentRef }) => (
      <div
        className={`my-1 flex w-full gap-2 rounded-md px-3 py-2.5 ${CALLOUT_COLORS[block.props.tone] ?? CALLOUT_COLORS.gray}`}
      >
        <EmojiPicker
          value={block.props.emoji}
          allowRemove={false}
          onChange={(emoji) => emoji && editor.isEditable && editor.updateBlock(block, { props: { emoji } })}
        >
          <button
            type="button"
            contentEditable={false}
            className="h-6 shrink-0 select-none text-lg leading-6"
          >
            {block.props.emoji}
          </button>
        </EmojiPicker>
        <div ref={contentRef} className="min-w-0 flex-1" />
      </div>
    ),
  },
);

/** A link to a sub-page, shown like a page in the sidebar. */
export const SubPage = createReactBlockSpec(
  {
    type: "subpage",
    propSchema: { pageId: { default: "" }, workspaceId: { default: "" } },
    content: "none",
  },
  {
    render: ({ block }) => <SubPageLink pageId={block.props.pageId} workspaceId={block.props.workspaceId} />,
  },
);

function SubPageLink({ pageId, workspaceId }: { pageId: string; workspaceId: string }) {
  const pub = usePublicShare();
  if (pub) return <PublicSubPageLink token={pub.token} pageId={pageId} />;
  return <PrivateSubPageLink pageId={pageId} workspaceId={workspaceId} />;
}

function PublicSubPageLink({ token, pageId }: { token: string; pageId: string }) {
  const { data, isError } = useQuery(publicPageQuery(token, pageId));
  if (isError) return null;
  return (
    <Link
      to="/s/$token"
      params={{ token }}
      search={{ page: pageId }}
      contentEditable={false}
      className="-mx-1 flex w-full items-center gap-1.5 rounded px-1 py-1 font-medium underline decoration-border underline-offset-4 hover:bg-accent"
    >
      {data?.icon ? (
        <span className="text-lg leading-none">{data.icon}</span>
      ) : (
        <FileText className="size-4.5 text-muted-foreground" />
      )}
      {data ? data.title || "Untitled" : "…"}
    </Link>
  );
}

function PrivateSubPageLink({ pageId, workspaceId }: { pageId: string; workspaceId: string }) {
  const { data, isError } = useQuery({ ...pageQuery(pageId), enabled: Boolean(pageId), retry: false });
  if (!pageId) return null;
  if (isError || data?.inTrash) {
    return <span className="py-1 text-sm text-muted-foreground line-through">Deleted or private page</span>;
  }
  const Icon = data?.type === "database" ? Table2 : FileText;
  return (
    <Link
      to="/w/$workspaceId/p/$pageId"
      params={{ workspaceId, pageId }}
      contentEditable={false}
      className="-mx-1 flex w-full items-center gap-1.5 rounded px-1 py-1 font-medium underline decoration-border underline-offset-4 hover:bg-accent"
    >
      {data?.icon ? (
        <span className="text-lg leading-none">{data.icon}</span>
      ) : (
        <Icon className="size-4.5 text-muted-foreground" />
      )}
      {data ? data.title || "Untitled" : "…"}
    </Link>
  );
}

/** A database shown inside a page. The database itself is a child page. */
export const InlineDatabase = createReactBlockSpec(
  {
    type: "database",
    propSchema: { databaseId: { default: "" } },
    content: "none",
  },
  {
    render: ({ block }) =>
      block.props.databaseId ? (
        // Keep the editor from treating typing and clicks inside the database as document edits.
        // biome-ignore lint/a11y/noStaticElementInteractions: this wrapper only stops events reaching the editor.
        <div
          contentEditable={false}
          className="w-full cursor-auto"
          onKeyDown={(e) => e.stopPropagation()}
          onPaste={(e) => e.stopPropagation()}
          onCopy={(e) => e.stopPropagation()}
        >
          <InlineDatabaseBody databaseId={block.props.databaseId} />
        </div>
      ) : null,
  },
);

function InlineDatabaseBody({ databaseId }: { databaseId: string }) {
  const pub = usePublicShare();
  return pub ? (
    <PublicDatabase token={pub.token} databaseId={databaseId} />
  ) : (
    <DatabaseView databaseId={databaseId} inline />
  );
}

/** An @mention of a person, a page or a date. The label is stored so it reads well everywhere. */
export const Mention = createReactInlineContentSpec(
  {
    type: "mention",
    propSchema: {
      kind: { default: "user", values: ["user", "page", "date"] },
      id: { default: "" },
      label: { default: "" },
      workspaceId: { default: "" },
    },
    content: "none",
  },
  {
    render: ({ inlineContent }) => {
      const { kind, id, label, workspaceId } = inlineContent.props;
      if (kind === "page") return <PageMention id={id} label={label} workspaceId={workspaceId} />;
      if (kind === "date") {
        return (
          <span className="inline-flex items-center gap-0.5 rounded bg-muted px-1 text-[0.95em] text-muted-foreground">
            <Calendar className="size-3.5" />
            {new Date(`${id}T00:00:00`).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
          </span>
        );
      }
      return (
        <span className="rounded bg-sky-500/10 px-0.5 font-medium text-sky-700 dark:text-sky-400">
          @{label}
        </span>
      );
    },
  },
);

function PageMention({ id, label, workspaceId }: { id: string; label: string; workspaceId: string }) {
  const pub = usePublicShare();
  const { data } = useQuery({ ...pageQuery(id), enabled: !pub && Boolean(id), retry: false });
  const title = data?.title ?? label;
  if (pub)
    return (
      <span className="font-medium underline decoration-border underline-offset-2">
        {title || "Untitled"}
      </span>
    );
  return (
    <Link
      to="/w/$workspaceId/p/$pageId"
      params={{ workspaceId, pageId: id }}
      className="font-medium underline decoration-border underline-offset-2"
    >
      {data?.icon && <span className="mr-0.5">{data.icon}</span>}
      {title || "Untitled"}
    </Link>
  );
}

export const schema = BlockNoteSchema.create({
  inlineContentSpecs: { ...defaultInlineContentSpecs, mention: Mention },
  blockSpecs: {
    ...defaultBlockSpecs,
    codeBlock: createCodeBlockSpec({
      defaultLanguage: DEFAULT_CODE_LANGUAGE,
      supportedLanguages: CODE_LANGUAGES,
      indentLineWithTab: true,
    }),
    callout: Callout(),
    subpage: SubPage(),
    database: InlineDatabase(),
  },
});

export type FolioEditor = typeof schema.BlockNoteEditor;
