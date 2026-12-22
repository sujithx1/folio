import { create } from "zustand";
import { persist } from "zustand/middleware";

type TreeState = {
  expanded: Record<string, true>;
  toggle: (id: string) => void;
  expand: (ids: string[]) => void;
};

export const useTree = create<TreeState>()(
  persist(
    (set) => ({
      expanded: {},
      toggle: (id) =>
        set((s) => {
          const next = { ...s.expanded };
          if (next[id]) delete next[id];
          else next[id] = true;
          return { expanded: next };
        }),
      expand: (ids) =>
        set((s) => ({
          expanded: { ...s.expanded, ...Object.fromEntries(ids.map((i) => [i, true as const])) },
        })),
    }),
    { name: "folio-tree" },
  ),
);
