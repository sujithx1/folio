import { eq } from "drizzle-orm";
import * as Y from "yjs";
import { db } from "../db/client";
import { pageSearch, pages } from "../db/schema";

/** BlockNote stores the document in this fragment of the Y.Doc. */
export const FRAGMENT = "document-store";

const BLOCK_NODES = new Set([
  "blockContainer",
  "blockGroup",
  "tableRow",
  "tableCell",
  "column",
  "columnList",
]);

/** Plain text of a BlockNote document, one line per block. */
export function extractText(doc: Y.Doc): string {
  const walk = (node: Y.XmlElement | Y.XmlFragment | Y.XmlText | Y.XmlHook): string => {
    if (node instanceof Y.XmlText) {
      return (node.toDelta() as { insert: unknown }[])
        .map((d) => (typeof d.insert === "string" ? d.insert : ""))
        .join("");
    }
    if (node instanceof Y.XmlElement || node instanceof Y.XmlFragment) {
      const children = node.toArray().map((c) => walk(c as Y.XmlElement));
      const name = node instanceof Y.XmlElement ? node.nodeName : "";
      // Inline mentions keep their label in an attribute.
      if (node instanceof Y.XmlElement && name === "mention") return `@${node.getAttribute("label") ?? ""}`;
      return children.join(BLOCK_NODES.has(name) || node instanceof Y.XmlFragment ? "\n" : "");
    }
    return "";
  };
  return walk(doc.getXmlFragment(FRAGMENT))
    .replace(/\n{2,}/g, "\n")
    .trim();
}

type Hook = (pageId: string, text: string, doc: Y.Doc, editorId: string | null) => Promise<void>;
const hooks: Hook[] = [];

/** Lets later features (embeddings, version history) react to saves without circular imports. */
export function onSave(hook: Hook) {
  hooks.push(hook);
}

export async function upsertSearch(pageId: string, plainText?: string) {
  const [page] = await db
    .select({ title: pages.title, workspaceId: pages.workspaceId })
    .from(pages)
    .where(eq(pages.id, pageId));
  if (!page) return;
  await db
    .insert(pageSearch)
    .values({ pageId, workspaceId: page.workspaceId, title: page.title, plainText: plainText ?? "" })
    .onConflictDoUpdate({
      target: pageSearch.pageId,
      set: {
        title: page.title,
        ...(plainText !== undefined ? { plainText } : {}),
        updatedAt: new Date(),
      },
    });
}

export async function onContentSaved(pageId: string, doc: Y.Doc, editorId: string | null) {
  const text = extractText(doc);
  await upsertSearch(pageId, text);
  for (const hook of hooks) {
    try {
      await hook(pageId, text, doc, editorId);
    } catch (e) {
      console.error("save hook failed", e);
    }
  }
}
