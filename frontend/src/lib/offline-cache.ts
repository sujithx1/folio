import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import type { EnsureQueryDataOptions, QueryClient, QueryKey } from "@tanstack/react-query";
import { persistQueryClient } from "@tanstack/react-query-persist-client";
import { del, get, set } from "idb-keyval";

/*
 * Offline mode, part 1: the data the app fetches (session, workspaces, page list, page details)
 * is kept in IndexedDB so the app opens without a connection. Page bodies are kept separately by
 * y-indexeddb (see use-collab-doc.ts), under databases named "folio:<pageId>".
 */

/** How long saved data is kept. Queries stay in memory this long too, so they get saved. */
export const OFFLINE_MAX_AGE = 1000 * 60 * 60 * 24 * 7;
/** Bump when the shape of saved data changes, to drop old copies after a deploy. */
const CACHE_VERSION = "1";
const PAGE_DOC_PREFIX = "folio:";

const persister = createAsyncStoragePersister({
  storage: { getItem: get, setItem: set, removeItem: del },
  key: "folio-query-cache",
  throttleTime: 1000,
});

/** Loads the saved data into the client, then keeps saving it. Resolves once loaded. */
export function startOfflineCache(queryClient: QueryClient): Promise<void> {
  const [, restored] = persistQueryClient({
    queryClient,
    persister,
    maxAge: OFFLINE_MAX_AGE,
    buster: CACHE_VERSION,
    dehydrateOptions: {
      // Keep anything that has data, even if its last refresh failed (server unreachable):
      // by default only successful queries are saved, so the offline copy would vanish.
      shouldDehydrateQuery: (query) => query.state.data !== undefined,
    },
  });
  // A broken or blocked IndexedDB (private windows in some browsers) just means no offline data.
  return restored.catch(() => undefined);
}

/** The message for something that hasn't been opened on this device while online. */
export const notSavedOffline = (what: string) =>
  `You're offline, and this ${what} isn't saved on this device yet. Open it once while online to use it offline.`;

/**
 * Like ensureQueryData, but fails right away when offline with nothing saved, instead of
 * waiting for a connection that may not come.
 */
export function ensureCached<T, K extends QueryKey>(
  queryClient: QueryClient,
  options: EnsureQueryDataOptions<T, Error, T, K>,
  offlineMessage: string,
): Promise<T> {
  if (!navigator.onLine && queryClient.getQueryData(options.queryKey) === undefined) {
    return Promise.reject(new Error(offlineMessage));
  }
  return queryClient.ensureQueryData(options);
}

/** Removes everything Folio saved on this device: cached data and offline page copies. */
export async function clearOfflineData(queryClient: QueryClient) {
  queryClient.clear();
  try {
    await persister.removeClient();
  } catch {
    // Nothing saved, or storage unavailable.
  }
  const dbs = await indexedDB.databases?.().catch(() => []);
  for (const db of dbs ?? []) {
    // Not awaited: a page still open in another tab keeps its database until that tab closes.
    if (db.name?.startsWith(PAGE_DOC_PREFIX)) indexedDB.deleteDatabase(db.name);
  }
}
