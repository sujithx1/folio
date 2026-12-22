import { eq, sql } from "drizzle-orm";
import { db } from "../db/client";
import { pageChunks, pageSearch, pages } from "../db/schema";
import { env } from "../env";

/**
 * Meaning-based search runs a small open model (all-MiniLM-L6-v2, 384 dimensions) on this
 * server. It's free and needs no API key; the model (~25 MB) downloads on first use and is
 * cached. Set EMBEDDINGS=false to turn it off; keyword search keeps working without it.
 */
const MODEL = "Xenova/all-MiniLM-L6-v2";
const CHUNK_CHARS = 600;

type Embedder = (texts: string[]) => Promise<number[][]>;
let embedder: Promise<Embedder | null> | null = null;
let ready = false;

function load(): Promise<Embedder | null> {
  if (env.EMBEDDINGS === "false") return Promise.resolve(null);
  embedder ??= (async () => {
    try {
      const { pipeline } = await import("@huggingface/transformers");
      const extractor = await pipeline("feature-extraction", MODEL, { dtype: "q8" });
      ready = true;
      console.log("Embedding model loaded");
      return async (texts: string[]) => {
        const out = await extractor(texts, { pooling: "mean", normalize: true });
        return out.tolist() as number[][];
      };
    } catch (e) {
      console.error("Embedding model unavailable; meaning-based search is off.", e);
      return null;
    }
  })();
  return embedder;
}

export const embeddingsReady = () => ready;

/** Starts loading the model in the background so the first search isn't slow. */
export function warmEmbeddings() {
  void load();
}

export async function embedQuery(q: string) {
  const fn = await load();
  if (!fn) return null;
  const [v] = await fn([q]);
  return v ?? null;
}

/** Splits text into chunks of whole lines, about CHUNK_CHARS long. */
export function chunkText(title: string, text: string) {
  const chunks: string[] = [];
  let current = title ? `${title}\n` : "";
  for (const line of text.split("\n")) {
    if (current.length + line.length > CHUNK_CHARS && current.trim()) {
      chunks.push(current.trim());
      current = "";
    }
    current += `${line.slice(0, CHUNK_CHARS * 2)}\n`;
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.slice(0, 200);
}

/** Recomputes the stored embeddings for one page. */
export async function embedPage(pageId: string) {
  const fn = await load();
  if (!fn) return;
  const [row] = await db
    .select({ title: pages.title, text: pageSearch.plainText, deletedAt: pages.deletedAt })
    .from(pages)
    .leftJoin(pageSearch, eq(pageSearch.pageId, pages.id))
    .where(eq(pages.id, pageId));
  if (!row) return;
  const chunks = chunkText(row.title, row.text ?? "");
  const vectors = chunks.length ? await fn(chunks) : [];
  await db.transaction(async (tx) => {
    await tx.delete(pageChunks).where(eq(pageChunks.pageId, pageId));
    if (vectors.length) {
      await tx
        .insert(pageChunks)
        .values(chunks.map((text, i) => ({ pageId, chunkIndex: i, text, embedding: vectors[i]! })));
    }
  });
}

/** Pages that have content but no embeddings yet (e.g. created before the model was turned on). */
export async function pagesMissingEmbeddings(limit = 200) {
  const rows = (await db.execute(sql`
    select p.id as page_id from pages p
    left join page_search s on s.page_id = p.id
    where p.deleted_at is null
      and (p.title <> '' or length(coalesce(s.plain_text, '')) > 0)
      and not exists (select 1 from page_chunks c where c.page_id = p.id)
    limit ${limit}
  `)) as unknown as { page_id: string }[];
  return rows.map((r) => r.page_id);
}
