import { create } from "zustand";
import { persist } from "zustand/middleware";

export type RecentPage = {
  id: string;
  workspaceId: string;
  title: string;
  icon: string | null;
  type: "page" | "database" | "row";
};

type RecentState = { items: RecentPage[]; visit: (p: RecentPage) => void; remove: (id: string) => void };

/** Recently opened pages, kept on this device for the search palette. */
export const useRecent = create<RecentState>()(
  persist(
    (set) => ({
      items: [],
      visit: (p) => set((s) => ({ items: [p, ...s.items.filter((i) => i.id !== p.id)].slice(0, 30) })),
      remove: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
    }),
    { name: "folio-recent" },
  ),
);
