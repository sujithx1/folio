import { create } from "zustand";
import type { FolioEditor } from "@/features/editor/blocks";

/** The editor of the page on screen, so the page menu and comments can read its content and selection. */
export const useActiveEditor = create<{
  byPage: Record<string, FolioEditor>;
  set: (pageId: string, e: FolioEditor | null) => void;
}>((set) => ({
  byPage: {},
  set: (pageId, e) =>
    set((s) => {
      const next = { ...s.byPage };
      if (e) next[pageId] = e;
      else delete next[pageId];
      return { byPage: next };
    }),
}));
