import { CollaborationExtension } from "@blocknote/core/yjs";
import { useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/shadcn";
import "@blocknote/core/fonts/inter.css";
import "@blocknote/shadcn/style.css";
import { useQuery } from "@tanstack/react-query";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Fragment, useMemo } from "react";
import * as Y from "yjs";
import { Logo } from "@/components/logo";
import { coverStyle } from "@/components/pickers/cover-picker";
import { useTheme } from "@/components/theme";
import { schema } from "@/features/editor/blocks";
import { syntaxHighlighting } from "@/features/editor/highlighter";
import { FRAGMENT } from "@/features/editor/use-collab-doc";
import { PageIcon } from "@/features/pages/page-tree";
import { PublicShare } from "@/features/sharing/public-context";
import { PublicDatabase, publicPageQuery } from "@/features/sharing/public-database";
import { optionalUuid } from "@/lib/search-params";
import { cn } from "@/lib/utils";

/** A page published to the web: read-only, no sign-in needed. */
export const Route = createFileRoute("/s/$token")({
  validateSearch: (search: Record<string, unknown>): { page?: string } => ({
    page: optionalUuid(search.page),
  }),
  component: PublicPage,
});

function ReadOnlyDoc({ content }: { content: string }) {
  const { resolvedTheme } = useTheme();
  const doc = useMemo(() => {
    const d = new Y.Doc();
    Y.applyUpdate(
      d,
      Uint8Array.from(atob(content), (c) => c.charCodeAt(0)),
    );
    return d;
  }, [content]);
  const editor = useCreateBlockNote(
    {
      schema,
      extensions: [
        CollaborationExtension({
          fragment: doc.getXmlFragment(FRAGMENT),
          user: { name: "Reader", color: "#999999" },
        }),
        syntaxHighlighting(),
      ],
    },
    [doc],
  );
  return <BlockNoteView editor={editor} editable={false} theme={resolvedTheme} className="folio-editor" />;
}

function PublicPage() {
  const { token } = Route.useParams();
  const { page: pageId } = Route.useSearch();
  const { data: page, isError, error } = useQuery(publicPageQuery(token, pageId));

  if (isError) {
    return (
      <main className="grid min-h-svh place-items-center p-6 text-center">
        <div>
          <Logo className="text-xl" />
          <h1 className="mt-6 text-lg font-semibold">Page not available</h1>
          <p className="mt-1 text-sm text-muted-foreground">{(error as Error).message}</p>
        </div>
      </main>
    );
  }
  if (!page) return <main className="min-h-svh" />;
  const style = coverStyle(page.cover);
  const wide = page.fullWidth || page.type === "database";

  return (
    <PublicShare.Provider value={{ token }}>
      <title>{`${page.title || "Untitled"} · Folio`}</title>
      <header className="sticky top-0 z-10 flex h-11 items-center gap-2 border-b bg-background/90 px-4 backdrop-blur">
        <nav className="flex min-w-0 flex-1 items-center text-sm">
          {page.breadcrumbs.map((c, i) => (
            <Fragment key={c.id}>
              {i > 0 && <span className="px-1 text-muted-foreground/60">/</span>}
              <Link
                to="/s/$token"
                params={{ token }}
                search={c.id === page.rootId ? {} : { page: c.id }}
                className="flex min-w-0 items-center gap-1 rounded px-1 py-0.5 hover:bg-accent"
              >
                <PageIcon page={{ icon: c.icon, type: "page" }} className="size-4 text-sm" />
                <span className="max-w-40 truncate">{c.title || "Untitled"}</span>
              </Link>
            </Fragment>
          ))}
        </nav>
        <a href="/" className="text-xs text-muted-foreground hover:text-foreground">
          <Logo className="text-sm" />
        </a>
      </header>
      {style && <div className="folio-cover relative h-[30vh] max-h-72 min-h-36" style={style} />}
      <main
        className={cn(
          // --editor-gutter matches the side padding wherever it is under the editor's 54px.
          "mx-auto w-full px-6 pb-32 [--editor-gutter:24px]",
          wide
            ? "max-w-none sm:px-12 sm:[--editor-gutter:48px]"
            : "max-w-[52rem] sm:px-24 sm:[--editor-gutter:54px]",
        )}
      >
        {page.icon && (
          <div className={cn("text-7xl leading-none", style ? "-mt-10" : "mt-16")}>{page.icon}</div>
        )}
        <h1 className={cn("mt-4 mb-4 text-4xl font-bold", !page.icon && !style && "mt-16")}>
          {page.title || "Untitled"}
        </h1>
        {page.type === "database" ? (
          <PublicDatabase token={token} databaseId={page.id} />
        ) : page.content ? (
          <ReadOnlyDoc key={page.id} content={page.content} />
        ) : (
          <p className="text-muted-foreground">This page is empty.</p>
        )}
        {page.children.length > 0 && page.type !== "database" && (
          <section className="mt-12 border-t pt-4">
            <h2 className="text-xs font-medium text-muted-foreground">Pages inside</h2>
            <ul className="mt-2 grid gap-0.5">
              {page.children.map((c) => (
                <li key={c.id}>
                  <Link
                    to="/s/$token"
                    params={{ token }}
                    search={{ page: c.id }}
                    className="flex items-center gap-2 rounded-md px-2 py-1 text-sm hover:bg-accent"
                  >
                    <PageIcon page={c} /> {c.title || "Untitled"}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </PublicShare.Provider>
  );
}
