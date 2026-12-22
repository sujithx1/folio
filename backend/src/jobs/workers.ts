// Background workers. Importing this file registers them with the job queue.
import { embedPage, pagesMissingEmbeddings, warmEmbeddings } from "../services/embeddings";
import { onSave } from "../services/indexing";
import { defineWorker, enqueue } from "./index";

export const EMBED_PAGE = "embed-page";

/** Re-embed a page a little after its last edit, once per burst of typing. */
export function scheduleEmbedding(pageId: string) {
  return enqueue(EMBED_PAGE, { pageId }, { singletonKey: pageId, startAfter: 15 });
}

onSave(async (pageId) => {
  await scheduleEmbedding(pageId);
});

defineWorker(EMBED_PAGE, async (boss) => {
  warmEmbeddings();
  await boss.work<{ pageId: string }>(EMBED_PAGE, { batchSize: 4 }, async (jobs) => {
    for (const job of jobs) await embedPage(job.data.pageId);
  });
  // Catch up on pages saved before embeddings were available.
  setTimeout(async () => {
    for (const id of await pagesMissingEmbeddings()) await scheduleEmbedding(id);
  }, 3000);
});
