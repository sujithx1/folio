import { create } from "zustand";

type Peek = { rowId: string; workspaceId: string } | null;

/** The database row open in the side panel, if any. */
export const useRowPeek = create<{ peek: Peek; open: (p: NonNullable<Peek>) => void; close: () => void }>(
  (set) => ({
    peek: null,
    open: (peek) => set({ peek }),
    close: () => set({ peek: null }),
  }),
);
