import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SettingsTab = "account" | "workspace" | "members";

type UiState = {
  sidebarOpen: boolean;
  sidebarWidth: number;
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  searchOpen: boolean;
  toggleSidebar: () => void;
  setSidebarWidth: (w: number) => void;
  openSettings: (tab?: SettingsTab) => void;
  setSettingsOpen: (open: boolean) => void;
  setSettingsTab: (tab: SettingsTab) => void;
  setSearchOpen: (open: boolean) => void;
};

export const useUi = create<UiState>()(
  persist(
    (set) => ({
      sidebarOpen: true,
      sidebarWidth: 260,
      settingsOpen: false,
      settingsTab: "account",
      searchOpen: false,
      toggleSidebar: () => set((s) => ({ sidebarOpen: !s.sidebarOpen })),
      setSidebarWidth: (w) => set({ sidebarWidth: Math.min(420, Math.max(200, w)) }),
      openSettings: (tab) => set((s) => ({ settingsOpen: true, settingsTab: tab ?? s.settingsTab })),
      setSettingsOpen: (open) => set({ settingsOpen: open }),
      setSettingsTab: (tab) => set({ settingsTab: tab }),
      setSearchOpen: (open) => set({ searchOpen: open }),
    }),
    { name: "folio-ui", partialize: (s) => ({ sidebarOpen: s.sidebarOpen, sidebarWidth: s.sidebarWidth }) },
  ),
);
