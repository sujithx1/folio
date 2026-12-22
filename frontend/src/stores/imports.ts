import { create } from "zustand";

/** Markdown waiting to be loaded into a newly created page once its editor is ready. */
export const usePendingImport = create<{
  byPage: Record<string, string>;
  add: (pageId: string, md: string) => void;
  take: (pageId: string) => string | null;
}>((set, get) => ({
  byPage: {},
  add: (pageId, md) => set((s) => ({ byPage: { ...s.byPage, [pageId]: md } })),
  take: (pageId) => {
    const md = get().byPage[pageId] ?? null;
    if (md !== null)
      set((s) => {
        const next = { ...s.byPage };
        delete next[pageId];
        return { byPage: next };
      });
    return md;
  },
}));
